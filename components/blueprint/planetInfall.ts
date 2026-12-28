/**
 * Tidal destruction of the planets once Gargantua is born.
 *
 * Every planet follows one closed-form decaying orbit. The same curve is
 * evaluated in JS (HUD labels) and in GLSL (planet body + debris), so nothing
 * is simulated or uploaded per frame: the GPU derives each fragment's position
 * from "seconds since this planet started falling".
 *
 *  1. The orbit decays: slow at first, then faster and faster as it tightens
 *     (angular speed rises as the radius drops, as in a real Kepler orbit).
 *  2. Tidal forces draw the planet out along its own path; crust chars, cracks
 *     and glows from the inside.
 *  3. It breaks up, shedding rock and molten debris from both ends into a
 *     leading and a trailing stream that wrap around the hole and settle into
 *     the plane of the accretion disk. A few pieces escape outward.
 */
import type { SolarBody, SolarCamera, Vec3 } from "./solarScene";

/** Seconds from the start of a planet's decay until its core crosses the horizon. */
export const FALL_SECONDS = 2.55;
/** Debris outlives the planet's core by this factor while the tail drains in. */
const DEBRIS_TAIL = 1.42;
/** Extra seconds an outer planet holds its orbit, per world unit of radius. */
const DELAY_PER_RADIUS = 1.18;
const INNER_EDGE = 0.62;

/** Shape of the decaying spiral (shared by the JS and GLSL versions). */
const RADIAL_LOSS = 0.985;
const RADIAL_POWER = 0.62;
const SWING = 2.75; // radians of extra winding
const SWING_LOSS = 0.93;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const infallDelay = (body: SolarBody) =>
  Math.max(0, (body.orbit - INNER_EDGE) * DELAY_PER_RADIUS);

/** Seconds after the hole's birth when the last debris has gone. */
export const infallDuration = (bodies: SolarBody[]) =>
  Math.max(...bodies.map(infallDelay)) + FALL_SECONDS * DEBRIS_TAIL;

/**
 * Normal of the rendered accretion disk in world space. The disk is a
 * camera-facing billboard tilted by `elev` and rolled by about 18 degrees in
 * its shader, so its plane follows the camera.
 */
export const diskNormal = (cam: SolarCamera, elev = 0.1): Vec3 => {
  const roll = -0.31;
  const nx = Math.sin(roll) * Math.cos(elev);
  const ny = Math.cos(roll) * Math.cos(elev);
  const nz = -Math.sin(elev);
  // Inverse of worldToCamDir
  const y = ny * cam.cosP - nz * cam.sinP;
  const z1 = ny * cam.sinP + nz * cam.cosP;
  return [nx * cam.cosY + z1 * cam.sinY, y, -nx * cam.sinY + z1 * cam.cosY];
};

/** World position `age` seconds into the fall (JS twin of `infallPos`). */
export const infallPosition = (
  body: SolarBody,
  startAngle: number,
  age: number,
  n: Vec3,
): Vec3 => {
  const u = Math.min(1, Math.max(0, age / FALL_SECONDS));
  const g = u * u;
  const r = body.orbit * Math.pow(1 - RADIAL_LOSS * g, RADIAL_POWER);
  const a =
    startAngle +
    body.speed * age +
    SWING * (1 / Math.sqrt(1 - SWING_LOSS * g) - 1);
  const lx = Math.cos(a);
  const lz = Math.sin(a);
  const y = -lz * Math.sin(body.inclination);
  const z1 = lz * Math.cos(body.inclination);
  const cosO = Math.cos(body.ascendingNode);
  const sinO = Math.sin(body.ascendingNode);
  const x = lx * cosO - z1 * sinO;
  const z = lx * sinO + z1 * cosO;
  const d = x * n[0] + y * n[1] + z * n[2];
  const w = smoothstep(1.15, 0.42, r) * 0.9;
  const px = x - n[0] * d * w;
  const py = y - n[1] * d * w;
  const pz = z - n[2] * d * w;
  const k = r / Math.max(1e-4, Math.hypot(px, py, pz));
  return [px * k, py * k, pz * k];
};

const f = (n: number) => n.toFixed(5);

/** Trajectory shared by the planet body and its debris. */
export const INFALL_GLSL = /* glsl */ `
uniform vec4 uOrbit;    // (orbit radius, angle when the fall starts, angular speed, seconds since then)
uniform vec4 uPlane;    // cos/sin of inclination, cos/sin of ascending node
uniform vec3 uDiskN;    // accretion disk normal (world)

vec3 infallPos(float age) {
  float u = clamp(age / ${f(FALL_SECONDS)}, 0.0, 1.0);
  float g = u * u;
  float r = uOrbit.x * pow(1.0 - ${f(RADIAL_LOSS)} * g, ${f(RADIAL_POWER)});
  float a = uOrbit.y + uOrbit.z * age
          + ${f(SWING)} * (inversesqrt(1.0 - ${f(SWING_LOSS)} * g) - 1.0);
  float lx = cos(a);
  float lz = sin(a);
  float z1 = lz * uPlane.x;
  vec3 p = vec3(lx * uPlane.z - z1 * uPlane.w, -lz * uPlane.y, lx * uPlane.w + z1 * uPlane.z);
  // Orbits are dragged into the plane of the disk as they tighten
  float w = smoothstep(1.15, 0.42, r) * 0.9;
  p -= uDiskN * dot(p, uDiskN) * w;
  return normalize(p) * r;
}
`;

/** Per-planet progress values derived from its age. */
export const infallStages = (age: number) => {
  const u = age / FALL_SECONDS;
  return {
    u,
    /** Elongation along the path (1 = still a sphere) */
    stretch:
      1 + 2.1 * smoothstep(0.22, 0.6, u) + 4.6 * smoothstep(0.52, 0.96, u),
    /** Cross-section multiplier */
    thin:
      1 - 0.3 * smoothstep(0.24, 0.62, u) - 0.42 * smoothstep(0.58, 0.96, u),
    heat: smoothstep(0.12, 0.62, u),
    /** 0 = whole crust, 1 = nothing left */
    broken: smoothstep(0.46, 0.97, u),
    /** Rings and moons are the most loosely bound, so they go first */
    loose: smoothstep(0.08, 0.42, u),
  };
};

// ---------------------------------------------------------------------------
// Debris: one static quad buffer, reused by every planet
// ---------------------------------------------------------------------------

export interface DebrisGeometry {
  data: Float32Array; // corner.xy, rndA.xyzw, rndB.xyzw
  indices: Uint16Array;
}

export const DEBRIS_STRIDE = 10;

export const buildDebris = (
  count: number,
  rand: () => number,
): DebrisGeometry => {
  const data = new Float32Array(count * 4 * DEBRIS_STRIDE);
  const indices = new Uint16Array(count * 6);
  const corners = [-1, -1, 1, -1, -1, 1, 1, 1];
  for (let i = 0; i < count; i++) {
    // The first quad is the soft glow around the breaking core
    const kind = i === 0 ? 2 : rand();
    const rnd = [rand(), rand(), rand(), kind, rand(), rand(), rand(), rand()];
    for (let c = 0; c < 4; c++) {
      const o = (i * 4 + c) * DEBRIS_STRIDE;
      data[o] = corners[c * 2];
      data[o + 1] = corners[c * 2 + 1];
      data.set(rnd, o + 2);
    }
    const v = i * 4;
    indices.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], i * 6);
  }
  return { data, indices };
};

export const createDebrisShaders = (cameraGlsl: string) => ({
  vert: /* glsl */ `
precision highp float;
attribute vec2 aCorner;
attribute vec4 aRndA;   // shed time, side + drift, size, kind
attribute vec4 aRndB;   // sideways, height, fate, tint
${cameraGlsl}
${INFALL_GLSL}
uniform float uRadius;
uniform float uSide;    // +1 draws what is behind the hole, -1 what is in front
uniform float uRinged;

varying vec2 vUv;
varying vec4 vLook;     // heat, rockiness, seed, elongation
varying float vAlpha;
varying float vTint;
varying vec3 vLight;

void hide() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}

void main() {
  vUv = aCorner;
  vTint = aRndB.w;
  float T = ${f(FALL_SECONDS)};
  float age = uOrbit.w;
  bool glow = aRndA.w > 1.5;

  bool fromRing = uRinged > 0.5 && aRndB.w > 0.62;
  float shedU = fromRing ? mix(0.06, 0.40, aRndA.x) : mix(0.30, 0.93, pow(aRndA.x, 0.72));
  float since = age - shedU * T;
  if (glow) since = age;
  if (since <= 0.0) { hide(); return; }

  // Leading pieces run ahead of the core, trailing pieces hang back
  float side = aRndA.y < 0.46 ? 1.0 : -1.0;
  float drift = abs(aRndA.y - 0.46) / 0.54;
  float along = side * (0.02 + drift * (side > 0.0 ? 0.20 : 0.34) * since + 0.035 * drift);
  bool escapes = !glow && aRndB.z > 0.86;

  float p = glow ? age : age + along;
  vec3 c = infallPos(p);
  vec3 q = infallPos(p - 0.03);
  float r = length(c);
  vec3 vel = (c - q) / 0.03;
  vec3 dir = normalize(vel + vec3(1e-5));
  vec3 nrm = normalize(cross(c, dir));
  vec3 out3 = cross(dir, nrm);

  float open = fromRing ? 2.1 : 0.75;
  float puff = uRadius * (open + 1.5 * min(since, 1.1));
  vec3 offs = out3 * (aRndB.x - 0.5) * 2.0 * puff + nrm * (aRndB.y - 0.5) * 1.3 * puff;
  if (!glow) { c += offs; q += offs; }

  float fade = 1.0;
  if (escapes) {
    // Unbound ejecta: leaves on a tangent, coasts and cools
    float shedAge = shedU * T;
    vec3 s0 = infallPos(shedAge);
    vec3 s1 = infallPos(shedAge - 0.03);
    vec3 v0 = (s0 - s1) / 0.03;
    float sp = length(v0);
    vec3 e = normalize(v0 / max(sp, 1e-4) + normalize(s0) * (0.35 + aRndB.x) + (vec3(aRndB.y, aRndA.z, aRndB.x) - 0.5) * 0.7);
    float speed = min(sp, 1.5) * (0.35 + 0.5 * aRndB.y);
    float d = speed * (1.0 - exp(-1.5 * since)) / 1.5;
    c = s0 + e * d;
    vel = e * speed * exp(-1.5 * since);
    q = c - vel * 0.03;
    r = length(c);
    fade = 1.0 - smoothstep(0.35, 1.35 + aRndB.w * 0.5, since);
  } else {
    // Swallowed: dims as it drops through the inner edge of the disk
    fade = smoothstep(0.13, 0.36, r) * (1.0 - smoothstep(0.93, 1.0, p / T));
  }
  fade *= smoothstep(0.0, 0.10, since);
  if (fade <= 0.004) { hide(); return; }

  vec3 cp = worldToCamera(c);
  if ((cp.z - uProjInfo.x) * uSide < 0.0) { hide(); return; }
  vec3 cq = worldToCamera(q);

  float rock = (!glow && aRndA.w > 0.86) ? 1.0 : 0.0;
  bool gas = aRndA.w < 0.30;
  float size = uRadius * (rock > 0.5 ? 0.07 + 0.17 * aRndA.z * aRndA.z : 0.022 + 0.062 * aRndA.z * aRndA.z);
  if (gas) size = uRadius * (0.22 + 0.40 * aRndA.z) * (1.0 + 0.7 * min(since, 1.0));
  float heat = clamp(0.42 + 0.75 * (1.0 - r / max(uOrbit.x, 0.9)) + 0.25 * aRndB.x, 0.0, 1.0);
  if (escapes) heat = clamp(0.95 - since * 0.75, 0.0, 1.0);
  if (fromRing) heat *= smoothstep(0.15, 0.9, since) * 0.8;

  vec2 mv = (cp.xy / cp.z - cq.xy / cq.z) * cp.z;
  float ml = length(mv);
  vec2 ax = ml > 1e-5 ? mv / ml : vec2(1.0, 0.0);
  float streak = rock > 0.5 ? 0.0 : min(ml * (gas ? 1.5 : 0.7), uRadius * 2.4);
  vec2 half2 = vec2(size + streak, size);
  float alpha = rock > 0.5 ? 1.0 : gas ? 0.15 : 0.9;
  if (gas) heat *= 0.72;

  if (glow) {
    float u = age / T;
    float flare = smoothstep(0.30, 0.66, u) * (1.0 - smoothstep(0.80, 1.0, u));
    if (flare <= 0.004) { hide(); return; }
    ax = vec2(1.0, 0.0);
    half2 = vec2(uRadius * (3.2 + 2.2 * u));
    alpha = flare * 0.62;
    heat = u;
    rock = 2.0;
  }

  // Never thinner than about a pixel, but dimmer instead (keeps dust from flickering)
  float px = cp.z / uProjInfo.y;
  float thinness = clamp(half2.y / (px * 0.9), 0.0, 1.0);
  half2 = max(half2, vec2(px * 0.9));
  alpha *= mix(0.45, 1.0, thinness);

  vLook = vec4(heat, rock, aRndA.z * 6.2831 + aRndB.w * 11.0, half2.x / half2.y);
  vAlpha = alpha * fade;
  vLight = normalize(worldToCamDir(-c));
  vLight.xy = vec2(dot(vLight.xy, ax), dot(vLight.xy, vec2(-ax.y, ax.x)));
  cp.xy += ax * aCorner.x * half2.x + vec2(-ax.y, ax.x) * aCorner.y * half2.y;
  gl_Position = cameraToClip(cp);
}
`,
  frag: /* glsl */ `
precision highp float;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uColorC;
varying vec2 vUv;
varying vec4 vLook;
varying float vAlpha;
varying float vTint;
varying vec3 vLight;

vec3 blackbody(float h) {
  vec3 c = mix(vec3(0.40, 0.05, 0.01), vec3(0.93, 0.25, 0.03), smoothstep(0.0, 0.42, h));
  c = mix(c, vec3(1.0, 0.56, 0.14), smoothstep(0.38, 0.80, h));
  return mix(c, vec3(1.0, 0.86, 0.58), smoothstep(0.80, 1.0, h));
}

void main() {
  float heat = vLook.x;
  vec3 crust = mix(uColorA, mix(uColorB, uColorC, vTint), 0.35 + 0.5 * vTint);

  if (vLook.y > 1.5) {
    float d = length(vUv);
    float a = exp(-d * d * 4.6) * (1.0 - smoothstep(0.75, 1.0, d));
    gl_FragColor = vec4(mix(vec3(1.0, 0.36, 0.07), vec3(1.0, 0.80, 0.46), a), a * vAlpha);
    return;
  }

  if (vLook.y > 0.5) {
    // Tumbling rock: lumpy silhouette, lit from the disk, molten in its cracks
    float ang = atan(vUv.y, vUv.x);
    float s = vLook.z;
    float edge = 0.80 + 0.11 * sin(ang * 2.0 + s) + 0.07 * sin(ang * 3.0 - s * 1.7);
    float d = length(vUv) / edge;
    if (d > 1.0) discard;
    vec3 n = vec3(vUv / edge, -sqrt(max(0.0, 1.0 - d * d)));
    float lump = sin(vUv.x * 3.4 + s) * sin(vUv.y * 3.1 - s * 0.6);
    float lit = clamp(dot(normalize(n + lump * 0.3), vLight) + 0.15, 0.0, 1.0);
    vec3 col = crust * (0.22 + 0.95 * lit) * mix(vec3(1.0), vec3(0.80, 0.52, 0.40), heat);
    col = mix(col, blackbody(heat), smoothstep(0.25, 0.9, heat) * (0.25 + 0.6 * smoothstep(0.35, 0.0, abs(lump))));
    gl_FragColor = vec4(col, vAlpha * (1.0 - smoothstep(0.70, 1.0, d)));
    return;
  }

  // Molten droplet or dust, smeared along its motion like a camera would
  float x = vUv.x * vLook.w;
  float over = max(0.0, abs(x) - (vLook.w - 1.0));
  float d = length(vec2(over, vUv.y));
  float body = 1.0 - smoothstep(0.0, 1.0, d);
  body *= body * (3.0 - 2.0 * body);
  float ends = 1.0 - vUv.x * vUv.x;
  float tail = mix(1.0, ends * (0.45 + 0.55 * smoothstep(-0.8, 0.6, vUv.x)), smoothstep(1.0, 2.0, vLook.w));
  vec3 col = mix(crust * 0.8, blackbody(heat), smoothstep(0.08, 0.45, heat));
  col += vec3(0.35, 0.26, 0.14) * heat * (1.0 - smoothstep(0.0, 0.5, d));
  gl_FragColor = vec4(col, body * tail * vAlpha);
}
`,
});
