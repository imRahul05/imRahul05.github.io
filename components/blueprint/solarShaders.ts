/**
 * Procedural GLSL shaders for the realistic 3D WebGL solar system, parameterized
 * by device quality tier ("low" | "medium" | "high") so small Android phones
 * and older laptops stay fluid while high-end desktops get full detail.
 */

import { createDebrisShaders, INFALL_GLSL } from "./planetInfall";

export type QualityTier = "low" | "medium" | "high";

export interface SolarShaderSources {
  sunVert: string;
  sunFrag: string;
  coronaVert: string;
  coronaFrag: string;
  planetVert: string;
  planetFrag: string;
  ringVert: string;
  ringFrag: string;
  pointsVert: string;
  pointsFrag: string;
  nebulaVert: string;
  nebulaFrag: string;
  asteroidVert: string;
  asteroidFrag: string;
  blackHoleVert: string;
  blackHoleFrag: string;
  /** Planet body while it is being pulled apart (stretched, cracked, eroded) */
  infallVert: string;
  infallFrag: string;
  debrisVert: string;
  debrisFrag: string;
}

const SIMPLEX_NOISE_3D = /* glsl */ `
vec4 permute(vec4 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);

  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);

  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;

  i = mod(i, 289.0);
  vec4 p = permute(permute(permute(
    i.z + vec4(0.0, i1.z, i2.z, 1.0))
    + i.y + vec4(0.0, i1.y, i2.y, 1.0))
    + i.x + vec4(0.0, i1.x, i2.x, 1.0));

  float n_ = 1.0 / 7.0;
  vec3 ns = n_ * D.wyz - D.xzx;

  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);

  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);

  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);

  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);

  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));

  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);

  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;

  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

float fbm2(vec3 p) {
  float v = 0.5 * snoise(p);
  p = p * 2.05 + vec3(11.3, 6.7, 4.9);
  v += 0.25 * snoise(p);
  return v * 1.333;
}

float fbm3(vec3 p) {
  float v = 0.5 * snoise(p);
  p = p * 2.05 + vec3(11.3, 6.7, 4.9);
  v += 0.25 * snoise(p);
  p = p * 2.06 + vec3(7.1, 3.9, 9.4);
  v += 0.125 * snoise(p);
  return v * 1.143;
}
`;

// Shared camera projection function matching OrreryCanvas 2D project()
const CAMERA_PROJECTION_GLSL = /* glsl */ `
uniform vec4 uCamTrig;   // (cosY, sinY, cosP, sinP)
uniform vec4 uProjInfo;  // (camDist, F, width, height)
uniform float uCy;

vec3 worldToCamera(vec3 wp) {
  float cosY = uCamTrig.x;
  float sinY = uCamTrig.y;
  float cosP = uCamTrig.z;
  float sinP = uCamTrig.w;

  float x1 = wp.x * cosY - wp.z * sinY;
  float z1 = wp.x * sinY + wp.z * cosY;
  float y2 = wp.y * cosP + z1 * sinP;
  float z2 = -wp.y * sinP + z1 * cosP;
  return vec3(x1, y2, z2 + uProjInfo.x);
}

vec4 cameraToClip(vec3 cp) {
  float F = uProjInfo.y;
  float w = uProjInfo.z;
  float h = uProjInfo.w;
  float zc = cp.z;
  float nearP = 0.15;
  float farP = 30.0;

  float xClip = cp.x * (2.0 * F / w);
  float yClip = cp.y * (2.0 * F / h) + zc * ((h - 2.0 * uCy) / h);
  float zClip = (zc * (farP + nearP) - 2.0 * farP * nearP) / (farP - nearP);
  return vec4(xClip, yClip, zClip, zc);
}

vec3 worldToCamDir(vec3 d) {
  float cosY = uCamTrig.x;
  float sinY = uCamTrig.y;
  float cosP = uCamTrig.z;
  float sinP = uCamTrig.w;
  float x1 = d.x * cosY - d.z * sinY;
  float z1 = d.x * sinY + d.z * cosY;
  float y2 = d.y * cosP + z1 * sinP;
  float z2 = -d.y * sinP + z1 * cosP;
  return vec3(x1, y2, z2);
}
`;

export const createSolarShaders = (tier: QualityTier): SolarShaderSources => {
  // Always highp. Vertex shaders default to highp, and a uniform shared by both
  // stages (uTime, uCamTrig, uPlanetCenter...) must have one precision or the
  // program fails to link, which silently dropped every "low" and "medium"
  // device to the flat 2D fallback. The simplex noise also overflows 16-bit
  // mediump floats. Those tiers save their GPU time through fewer noise
  // octaves, fewer particles, a lower DPR and an fps cap instead.
  const fragPrec = "highp";
  const isHigh = tier === "high";
  const isLow = tier === "low";

  const sunVert = /* glsl */ `
precision highp float;
attribute vec3 aPos;
${CAMERA_PROJECTION_GLSL}
uniform float uRadius;
uniform float uTime;
varying vec3 vLocalPos;
varying vec3 vCamNormal;
varying vec3 vCamPos;

void main() {
  float rot = uTime * 0.12;
  float c = cos(rot);
  float s = sin(rot);
  vec3 rotated = vec3(aPos.x * c - aPos.z * s, aPos.y, aPos.x * s + aPos.z * c);

  vLocalPos = aPos;
  vec3 worldPos = rotated * uRadius;
  vec3 cp = worldToCamera(worldPos);
  vCamPos = cp;
  vCamNormal = normalize(worldToCamDir(rotated));
  gl_Position = cameraToClip(cp);
}
`;

  // Optimized Sun photosphere with stellar decay (red giant -> core collapse)
  const sunFrag = /* glsl */ `
precision ${fragPrec} float;
${SIMPLEX_NOISE_3D}
uniform float uTime;
uniform float uDark;
uniform float uDecay; // 0 = healthy Sun, 0..0.75 = dying Red Giant, 0.75..1 = core implosion flash
varying vec3 vLocalPos;
varying vec3 vCamNormal;
varying vec3 vCamPos;

void main() {
  vec3 N = normalize(vCamNormal);
  vec3 V = normalize(-vCamPos);
  float mu = clamp(dot(N, V), 0.0, 1.0);

  vec3 p = normalize(vLocalPos);
  float t = uTime * (0.18 + uDecay * 0.45);

  ${
    isHigh
      ? /* glsl */ `
  float w = fbm2(p * 3.1 + vec3(t, -t * 0.6, t * 0.4));
  vec3 warp = vec3(w, -w * 0.7, w * 0.5);
  float superGranules = fbm3(p * 4.5 + warp * 0.65 + vec3(0.0, t * 0.25, 0.0));
  float fineGranules = snoise(p * 12.5 + warp - vec3(t * 0.4, 0.0, t * 0.3));
  float spotField = snoise(p * 2.6 + vec3(t * 0.08, 0.0, -t * 0.06));
  `
      : /* glsl */ `
  float superGranules = fbm2(p * 4.2 + vec3(t * 0.45, -t * 0.3, t * 0.25));
  float fineGranules = snoise(p * 9.5 - vec3(t * 0.35, 0.0, t * 0.25));
  float spotField = superGranules * 0.85 + 0.18;
  `
  }

  float plasma = clamp(0.55 + superGranules * 0.44 + fineGranules * 0.2, 0.0, 1.25);

  float spotMask = smoothstep(0.56 - uDecay * 0.25, 0.76 - uDecay * 0.15, spotField);
  float faculae = smoothstep(0.42, 0.58, spotField) * (1.0 - spotMask);
  plasma = plasma * (1.0 - spotMask * (0.58 + uDecay * 0.32)) + faculae * 0.24;

  float limb = pow(mu, 0.48 + uDecay * 0.22);
  float temp = clamp(plasma * (0.42 + 0.68 * limb), 0.0, 1.35);

  vec3 deepRed     = vec3(0.72, 0.11, 0.01);
  vec3 fieryOrange = vec3(0.98, 0.38, 0.03);
  vec3 goldenAmber = vec3(1.00, 0.74, 0.18);
  vec3 whiteHot    = vec3(1.00, 0.98, 0.88);

  vec3 col = mix(deepRed, fieryOrange, smoothstep(0.08, 0.42, temp));
  col = mix(col, goldenAmber, smoothstep(0.38, 0.76, temp));
  col = mix(col, whiteHot, smoothstep(0.74, 1.15, temp));

  // Red giant cooling & violent crimson fracture darkening as uDecay rises
  float redGiant = smoothstep(0.0, 0.72, uDecay) * (1.0 - smoothstep(0.75, 0.98, uDecay));
  vec3 dyingCrimson = mix(vec3(0.24, 0.02, 0.01), vec3(0.95, 0.18, 0.02), smoothstep(0.1, 0.85, temp));
  col = mix(col, dyingCrimson, redGiant * 0.85);

  // Violent blue-white core implosion flash right before black hole birth
  float implosion = smoothstep(0.74, 1.0, uDecay);
  col = mix(col, vec3(0.92, 0.96, 1.0) * 1.45, implosion);

  float rim = pow(1.0 - mu, 3.2);
  vec3 rimCol = mix(vec3(1.0, 0.48, 0.10), vec3(1.0, 0.14, 0.04), redGiant);
  col += rimCol * rim * (0.7 + 0.25 * fineGranules);
  col = mix(col * 0.96, col, uDark);

  gl_FragColor = vec4(col, 1.0);
}
`;

  const coronaVert = /* glsl */ `
precision highp float;
attribute vec2 aQuad;
${CAMERA_PROJECTION_GLSL}
uniform float uSize;
varying vec2 vUv;

void main() {
  vUv = aQuad;
  vec3 centerCam = worldToCamera(vec3(0.0, 0.0, 0.0));
  vec3 cp = centerCam + vec3(aQuad.x * uSize, aQuad.y * uSize, 0.02);
  gl_Position = cameraToClip(cp);
}
`;

  // Fast analytic polar streamers + optional single noise (0 snoise on low/medium!)
  const coronaFrag = /* glsl */ `
precision ${fragPrec} float;
${isHigh ? SIMPLEX_NOISE_3D : ""}
uniform float uTime;
uniform float uDark;
uniform float uSunRatio;
varying vec2 vUv;

void main() {
  float r = length(vUv);
  if (r > 1.0) discard;

  float angle = atan(vUv.y, vUv.x);
  float d = max(0.0, (r - uSunRatio * 0.88) / max(0.001, 1.0 - uSunRatio * 0.88));

  float rayA = sin(angle * 7.0 + uTime * 0.22) * 0.5 + 0.5;
  float rayB = cos(angle * 13.0 - uTime * 0.31) * 0.5 + 0.5;
  float rays = 0.66 + 0.28 * rayA + 0.18 * rayB;

  ${
    isHigh
      ? /* glsl */ `
  vec2 dir = vUv / max(r, 0.0001);
  float n1 = snoise(vec3(dir * 3.2, uTime * 0.16));
  rays = rays * 0.7 + (0.75 + 0.35 * n1) * 0.35;
  `
      : ""
  }

  float innerCorona = exp(-d * 5.2);
  float midCorona   = exp(-d * 2.45) * rays * 0.62;
  float outerBloom  = pow(max(0.0, 1.0 - r), 2.8) * 0.42;

  float edgeFade = smoothstep(1.0, 0.72, r);
  float intensity = (innerCorona + midCorona + outerBloom) * edgeFade;

  vec3 innerCol = vec3(1.00, 0.92, 0.68);
  vec3 midCol   = vec3(1.00, 0.56, 0.14);
  vec3 outerCol = vec3(0.95, 0.32, 0.04);

  vec3 col = mix(innerCol, midCol, smoothstep(0.0, 0.35, d));
  col = mix(col, outerCol, smoothstep(0.25, 0.82, d));

  float alpha = clamp(intensity * (uDark > 0.5 ? 0.94 : 0.72), 0.0, 1.0);
  gl_FragColor = vec4(col * (uDark > 0.5 ? 1.15 : 0.95), alpha);
}
`;

  const planetVert = /* glsl */ `
precision highp float;
attribute vec3 aPos;
${CAMERA_PROJECTION_GLSL}
uniform vec3 uPlanetCenter;
uniform float uRadius;
uniform float uSpin;
uniform float uTilt;

varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vCamPos;

void main() {
  float cs = cos(uSpin);
  float sn = sin(uSpin);
  vec3 spun = vec3(aPos.x * cs - aPos.z * sn, aPos.y, aPos.x * sn + aPos.z * cs);

  float ct = cos(uTilt);
  float st = sin(uTilt);
  vec3 tilted = vec3(spun.x * ct - spun.y * st, spun.x * st + spun.y * ct, spun.z);

  vLocalPos = aPos;
  vWorldNormal = normalize(tilted);
  vWorldPos = uPlanetCenter + tilted * uRadius;
  vCamPos = worldToCamera(vWorldPos);
  gl_Position = cameraToClip(vCamPos);
}
`;

  const fbmMain = isHigh ? "fbm3" : "fbm2";
  const fbmSub = isLow ? "snoise" : "fbm2";

  const createPlanetFrag = (infall: boolean) => /* glsl */ `
precision ${fragPrec} float;
${SIMPLEX_NOISE_3D}
${CAMERA_PROJECTION_GLSL}

uniform float uTime;
uniform float uDark;
uniform float uSeed;
uniform float uPlanetType;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uColorC;
uniform vec3 uAtmoColor;
uniform float uAtmoStrength;
uniform float uFocused;
${
  infall
    ? /* glsl */ `
uniform float uHeat;    // 0..1 tidal heating: crust chars, cracks and glows
uniform float uBroken;  // 0 = whole crust, 1 = nothing left
uniform float uShock;   // supernova light washing over the day side
varying float vAxial;   // -1..1 along the direction of travel

vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

// Crust plates: x = distance to the nearest plate boundary, y = plate id
vec2 crustPlates(vec3 x) {
  vec3 ip = floor(x);
  vec3 fp = x - ip;
  float f1 = 9.0;
  float f2 = 9.0;
  float id = 0.0;
  for (int k = -1; k <= 1; k++) {
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec3 cell = vec3(float(i), float(j), float(k));
        vec3 h = hash33(ip + cell + 40.0);
        float d = length(cell + h * 0.86 + 0.07 - fp);
        if (d < f1) {
          f2 = f1;
          f1 = d;
          id = fract(h.x * 7.31 + h.y * 3.17);
        } else {
          f2 = min(f2, d);
        }
      }
    }
  }
  return vec2(f2 - f1, id);
}
`
    : ""
}
varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vCamPos;

void main() {
  vec3 p = normalize(vLocalPos);
${
  infall
    ? /* glsl */ `
  // The crust splits into plates; the ones at the two stretched ends let go first
  vec3 rough = p * 2.15 + uSeed * 1.9;
  rough += 0.10 * sin(rough.yzx * 7.0) + 0.05 * sin(rough.zxy * 15.0);
  vec2 plate = crustPlates(rough);
  float seam = plate.x;
  float hold = 0.18 + 0.72 * plate.y - 0.30 * vAxial * vAxial;
  float gap = clamp((uBroken * 1.25 - hold) / 0.34, 0.0, 1.0) * 0.95;
  if (seam < gap) discard;
`
    : ""
}
  vec3 seedOffset = vec3(uSeed * 13.7, uSeed * 7.3, uSeed * 19.1);
  vec3 N = normalize(vWorldNormal);

  vec3 L = normalize(-vWorldPos);
  vec3 Ncam = normalize(worldToCamDir(N));
  vec3 Vcam = normalize(-vCamPos);
  vec3 Lcam = normalize(worldToCamDir(L));

  float ndotl = dot(N, L);
  float ndotv = clamp(dot(Ncam, Vcam), 0.0, 1.0);

  vec3 albedo = uColorA;
  float specMask = 0.0;
  float bump = 0.0;
  float nightLights = 0.0;

  if (uPlanetType < 0.5) {
    float base = ${fbmMain}(p * 3.8 + seedOffset);
    float craters = abs(snoise(p * 9.0 + seedOffset * 1.4));
    float rim = smoothstep(0.14, 0.24, craters) - smoothstep(0.24, 0.34, craters);
    float h = clamp(0.5 + base * 0.45 + rim * 0.25 - (1.0 - smoothstep(0.0, 0.16, craters)) * 0.22, 0.0, 1.0);
    albedo = mix(uColorA, uColorB, h);
    albedo = mix(albedo, uColorC, smoothstep(0.68, 0.95, h));
    bump = h;
  } else if (uPlanetType < 1.5) {
    float lat = p.y * 5.0;
    float swirl = ${fbmSub}(p * 3.2 + seedOffset + vec3(uTime * 0.04, 0.0, 0.0));
    float bands = sin(lat + swirl * 3.4) * 0.5 + 0.5;
    albedo = mix(uColorA, uColorB, clamp(bands * 0.72 + swirl * 0.32, 0.0, 1.0));
    albedo = mix(albedo, uColorC, smoothstep(0.45, 0.9, swirl + 0.5));
  } else if (uPlanetType < 2.5) {
    float continent = ${fbmMain}(p * 2.7 + seedOffset);
    float detail = snoise(p * 7.8 + seedOffset * 0.7);
    float oceanMask = 1.0 - smoothstep(-0.02, 0.05, continent);
    float mountain = smoothstep(0.28, 0.62, continent + detail * 0.22);

    vec3 oceanCol = mix(uColorA * 0.72, uColorA * 1.15, smoothstep(-0.45, 0.0, continent));
    vec3 landCol = mix(uColorB, uColorC, clamp(detail * 0.6 + 0.45, 0.0, 1.0));
    landCol = mix(landCol, vec3(0.74, 0.72, 0.68), mountain * 0.65);

    albedo = mix(landCol, oceanCol, oceanMask);
    float polar = smoothstep(0.76, 0.90, abs(p.y) + detail * 0.08);
    albedo = mix(albedo, vec3(0.94, 0.96, 0.99), polar);

    float cloudNoise = ${fbmSub}(p * 4.4 + seedOffset + vec3(uTime * 0.055, 0.0, -uTime * 0.03));
    float clouds = smoothstep(0.14, 0.54, cloudNoise);
    albedo = mix(albedo, vec3(0.97, 0.98, 1.0), clouds * 0.78);

    specMask = oceanMask * (1.0 - clouds * 0.85) * (1.0 - polar);
    bump = (1.0 - oceanMask) * (continent + detail * 0.5);

    ${
      isLow
        ? ""
        : /* glsl */ `
    float cityNoise = snoise(p * 20.0 + seedOffset);
    nightLights = (1.0 - oceanMask) * (1.0 - polar) * (1.0 - clouds) * smoothstep(0.55, 0.82, cityNoise);
    `
    }
  } else if (uPlanetType < 3.5) {
    float terrain = ${fbmMain}(p * 3.3 + seedOffset);
    float dust = snoise(p * 8.5 + seedOffset * 1.2);
    albedo = mix(uColorA, uColorB, smoothstep(-0.35, 0.45, terrain));
    albedo = mix(albedo, uColorC, smoothstep(0.15, 0.65, dust));
    float polarCap = smoothstep(0.84, 0.94, abs(p.y) + terrain * 0.06);
    albedo = mix(albedo, vec3(0.93, 0.91, 0.88), polarCap);
    bump = terrain * 0.6 + dust * 0.4;
  } else if (uPlanetType < 4.5) {
    float turb = ${fbmSub}(p * 3.5 + seedOffset + vec3(uTime * 0.025, 0.0, 0.0));
    float bandCoord = p.y * 11.0 + turb * 1.45;
    float b1 = sin(bandCoord) * 0.5 + 0.5;
    float b2 = sin(bandCoord * 2.3 + 1.4 + turb * 1.1) * 0.5 + 0.5;
    vec3 col = mix(uColorA, uColorB, b1);
    col = mix(col, uColorC, b2 * 0.48);

    vec3 spotCenter = normalize(vec3(0.85, -0.28, 0.42));
    float spotDist = length((p - spotCenter) * vec3(1.0, 2.1, 1.0));
    float storm = smoothstep(0.26, 0.06, spotDist);
    col = mix(col, vec3(0.82, 0.34, 0.18), storm * 0.72);
    albedo = col;
  } else {
    float turb = ${fbmSub}(p * 3.2 + seedOffset + vec3(uTime * 0.03, 0.0, 0.0));
    float latBand = sin(p.y * 7.5 + turb * 1.2) * 0.5 + 0.5;
    albedo = mix(uColorA, uColorB, latBand * 0.65 + 0.2);
    float cirrus = smoothstep(0.45, 0.78, sin(p.y * 16.0 + turb * 2.8) * 0.5 + 0.5);
    albedo = mix(albedo, uColorC, cirrus * 0.42);
  }

  float reliefNdotL = clamp(ndotl + (bump - 0.5) * 0.14, -1.0, 1.0);
  float diffuse = smoothstep(-0.08, 0.92, reliefNdotL);
  diffuse = pow(diffuse, 0.85);

  float terminator = exp(-pow((ndotl - 0.02) * 5.5, 2.0)) * uAtmoStrength;
  vec3 twilightTint = vec3(1.0, 0.48, 0.22) * terminator * 0.22;

  vec3 Hcam = normalize(Lcam + Vcam);
  float spec = pow(max(dot(Ncam, Hcam), 0.0), 42.0) * specMask * smoothstep(0.0, 0.25, ndotl);

  float ambientLevel = uDark > 0.5 ? 0.075 : 0.24;
  vec3 sunColor = vec3(1.0, 0.96, 0.89);

  vec3 lit = albedo * (ambientLevel + sunColor * diffuse * 1.18) + twilightTint + sunColor * spec * 0.58;

  float nightMask = smoothstep(0.04, -0.22, ndotl);
  lit += vec3(1.0, 0.78, 0.42) * nightLights * nightMask * (uDark > 0.5 ? 0.85 : 0.35);

  float fresnel = pow(1.0 - ndotv, 3.0);
  float sunFacing = smoothstep(-0.25, 0.55, ndotl);
  lit += uAtmoColor * fresnel * uAtmoStrength * (0.22 + 0.95 * sunFacing);
  lit += uAtmoColor * fresnel * uFocused * 0.55;
${
  infall
    ? /* glsl */ `
  lit += vec3(0.85, 0.93, 1.0) * uShock * (0.25 + 0.75 * smoothstep(-0.1, 0.7, ndotl)) * (0.35 + 0.65 * fresnel + 0.4 * smoothstep(0.2, 1.0, ndotl));

  vec3 ember = vec3(0.86, 0.17, 0.02);
  vec3 magma = vec3(1.00, 0.52, 0.12);
  vec3 white = vec3(1.00, 0.90, 0.66);

  // Crust darkens as it bakes while molten rock shows through a crack network
  float open = 0.05 + 0.17 * uHeat;
  float crack = (1.0 - smoothstep(0.0, open, seam - gap)) * smoothstep(0.08, 0.45, uHeat);
  lit *= mix(vec3(1.0), vec3(0.62, 0.45, 0.38), uHeat * 0.8);
  lit += albedo * vec3(1.0, 0.72, 0.50) * 0.16 * uHeat;
  lit += ember * uHeat * (0.14 + 0.34 * smoothstep(-0.2, 0.9, ndotl));
  lit = mix(lit, mix(ember, magma, uHeat), crack);
  lit = mix(lit, white, crack * smoothstep(0.55, 1.0, uHeat) * (1.0 - smoothstep(0.0, open * 0.45, seam - gap)));

  // Freshly torn edges and the exposed interior are the hottest parts
  float torn = (1.0 - smoothstep(0.0, 0.16, seam - gap)) * step(0.001, gap);
  lit = mix(lit, mix(magma, white, torn), torn);
  if (dot(Ncam, Vcam) < -0.22) {
    lit = mix(ember, magma, smoothstep(0.0, 0.5, seam)) * 0.95;
  }
`
    : ""
}
  gl_FragColor = vec4(lit, 1.0);
}
`;
  const planetFrag = createPlanetFrag(false);

  // Same planet, but every vertex is placed along the decaying orbit itself, so
  // the body bends around the hole as it is drawn out instead of just scaling.
  const infallVert = /* glsl */ `
precision highp float;
attribute vec3 aPos;
${CAMERA_PROJECTION_GLSL}
${INFALL_GLSL}
uniform float uRadius;
uniform float uSpin;
uniform float uTilt;
uniform vec2 uShape;    // (stretch along the path, thickness across it)

varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vCamPos;
varying float vAxial;

void main() {
  float cs = cos(uSpin);
  float sn = sin(uSpin);
  vec3 spun = vec3(aPos.x * cs - aPos.z * sn, aPos.y, aPos.x * sn + aPos.z * cs);
  float ct = cos(uTilt);
  float st = sin(uTilt);
  vec3 tilted = vec3(spun.x * ct - spun.y * st, spun.x * st + spun.y * ct, spun.z);

  float age = uOrbit.w;
  vec3 c0 = infallPos(age);
  vec3 v0 = (infallPos(age + 0.01) - infallPos(age - 0.01)) / 0.02;
  float speed = max(length(v0), 1e-4);
  vec3 fwd = v0 / speed;
  vec3 up = normalize(cross(c0, fwd));
  vec3 side = cross(fwd, up);

  float ax = dot(tilted, fwd);
  float sd = dot(tilted, side);
  float hh = dot(tilted, up);

  // Slide the slice along the path, then rebuild the cross-section there
  float reach = ax * uRadius * uShape.x;
  float shift = clamp(reach / speed, -0.42, 0.42);
  vec3 c = infallPos(age + shift);
  vec3 dir = normalize(infallPos(age + shift + 0.01) - infallPos(age + shift - 0.01));
  vec3 across = normalize(cross(dir, up));
  float elongated = clamp((uShape.x - 1.0) / 3.0, 0.0, 1.0);
  float girth = uShape.y * (1.0 - 0.45 * elongated * ax * ax);

  vLocalPos = aPos;
  vAxial = ax;
  vWorldNormal = normalize(dir * ax / uShape.x + (across * sd + up * hh) / uShape.y);
  // Any reach the time shift could not cover (slow, distant orbits) stays linear
  vec3 rest = dir * (reach - shift * speed);
  vWorldPos = c + rest + (across * sd + up * hh) * uRadius * girth;
  vCamPos = worldToCamera(vWorldPos);
  gl_Position = cameraToClip(vCamPos);
}
`;
  const infallFrag = createPlanetFrag(true);
  const debris = createDebrisShaders(CAMERA_PROJECTION_GLSL);

  const ringVert = /* glsl */ `
precision highp float;
attribute vec3 aPos;
attribute float aRingT;
${CAMERA_PROJECTION_GLSL}
uniform vec3 uPlanetCenter;
uniform float uPlanetRadius;
uniform float uTilt;

varying float vRingT;
varying vec3 vWorldPos;

void main() {
  float ct = cos(uTilt);
  float st = sin(uTilt);
  vec3 tilted = vec3(aPos.x * ct - aPos.y * st, aPos.x * st + aPos.y * ct, aPos.z);

  vRingT = aRingT;
  vWorldPos = uPlanetCenter + tilted * uPlanetRadius;
  vec3 cp = worldToCamera(vWorldPos);
  gl_Position = cameraToClip(cp);
}
`;

  const ringFrag = /* glsl */ `
precision ${fragPrec} float;
uniform vec3 uPlanetCenter;
uniform float uPlanetRadius;
uniform vec3 uRingColorA;
uniform vec3 uRingColorB;
uniform float uDark;
uniform float uFocused;
uniform float uFade;    // 1 normally, falls to 0 as tides strip the ring

varying float vRingT;
varying vec3 vWorldPos;

void main() {
  float fineBands = 0.5 + 0.5 * sin(vRingT * 62.0) * 0.5 + 0.5 * sin(vRingT * 23.0 + 1.2) * 0.5;
  float gapMask = smoothstep(0.02, 0.06, abs(vRingT - 0.62));
  float enckeGap = smoothstep(0.008, 0.025, abs(vRingT - 0.86));
  float innerFade = smoothstep(0.0, 0.14, vRingT);
  float outerFade = smoothstep(1.0, 0.88, vRingT);

  float density = innerFade * outerFade * (0.28 + 0.72 * fineBands) * (0.15 + 0.85 * gapMask) * (0.35 + 0.65 * enckeGap);

  vec3 toSun = normalize(-vWorldPos);
  vec3 oc = vWorldPos - uPlanetCenter;
  float proj = dot(oc, toSun);
  float shadow = 1.0;
  if (proj < 0.0) {
    vec3 closest = oc - toSun * proj;
    float dist = length(closest);
    shadow = smoothstep(uPlanetRadius * 0.94, uPlanetRadius * 1.06, dist);
  }

  vec3 col = mix(uRingColorA, uRingColorB, smoothstep(0.1, 0.85, vRingT));
  col *= (0.18 + 0.88 * shadow);
  col += vec3(0.35, 0.55, 0.95) * uFocused * 0.25;

  float alpha = clamp(density * (uDark > 0.5 ? 0.76 : 0.62), 0.0, 0.9) * uFade;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

  const pointsVert = /* glsl */ `
precision highp float;
attribute vec3 aPos;
attribute vec3 aColor;
attribute float aSize;
attribute float aPhase;

${CAMERA_PROJECTION_GLSL}
uniform float uTime;
uniform float uDpr;
uniform float uSpinRate;

varying vec3 vColor;
varying float vAlpha;

void main() {
  vec3 pos = aPos;
  if (uSpinRate > 0.0001) {
    float ang = uTime * uSpinRate;
    float c = cos(ang);
    float s = sin(ang);
    pos = vec3(pos.x * c - pos.z * s, pos.y, pos.x * s + pos.z * c);
  }

  vec3 cp = worldToCamera(pos);
  gl_Position = cameraToClip(cp);

  float twinkle = 0.68 + 0.32 * sin(uTime * (1.2 + fract(aPhase) * 1.8) + aPhase * 6.2831);
  float atten = clamp(3.2 / max(0.8, cp.z), 0.45, 2.1);
  gl_PointSize = max(1.0, aSize * uDpr * atten);

  vColor = aColor;
  vAlpha = twinkle;
}
`;

  const pointsFrag = /* glsl */ `
precision ${fragPrec} float;
uniform float uGlobalAlpha;
varying vec3 vColor;
varying float vAlpha;

void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d);
  if (r > 0.5) discard;
  float core = smoothstep(0.5, 0.08, r);
  float glow = exp(-r * 5.2);
  float a = clamp((core * 0.85 + glow * 0.35) * vAlpha * uGlobalAlpha, 0.0, 1.0);
  gl_FragColor = vec4(vColor, a);
}
`;

  const nebulaVert = /* glsl */ `
precision highp float;
attribute vec2 aQuad;
varying vec2 vUv;
void main() {
  vUv = aQuad;
  gl_Position = vec4(aQuad, 0.9999, 1.0);
}
`;

  // Ultra-fast analytic Milky Way galactic band (0 snoise on medium, 1 snoise on high — was 8 full-screen snoise calls!)
  const nebulaFrag = /* glsl */ `
precision ${fragPrec} float;
${isHigh ? SIMPLEX_NOISE_3D : ""}
uniform vec4 uCamTrig;
uniform float uDark;
uniform float uAspect;
varying vec2 vUv;

void main() {
  if (uDark < 0.5) discard;

  vec3 ray = normalize(vec3(vUv.x * uAspect * 0.65, vUv.y * 0.65, 1.0));
  float cosY = uCamTrig.x;
  float sinY = uCamTrig.y;
  float cosP = uCamTrig.z;
  float sinP = uCamTrig.w;

  float y1 = ray.y * cosP - ray.z * sinP;
  float z1 = ray.y * sinP + ray.z * cosP;
  vec3 dir = normalize(vec3(ray.x * cosY + z1 * sinY, y1, -ray.x * sinY + z1 * cosY));

  float galLat = dot(dir, normalize(vec3(0.32, 0.84, -0.44)));
  float band = exp(-galLat * galLat * 11.0);
  if (band < 0.02) discard;

  ${
    isHigh
      ? /* glsl */ `
  float dust1 = snoise(dir * 3.4 + vec3(2.1, -1.3, 4.7));
  float rift = smoothstep(-0.2, 0.5, sin(dir.x * 9.0 + dir.z * 7.0 + dust1 * 2.2));
  `
      : /* glsl */ `
  float dust1 = sin(dir.x * 5.2 + dir.y * 3.7) * cos(dir.z * 4.8 - dir.x * 2.1);
  float rift = 0.65 + 0.35 * sin(dir.x * 8.0 - dir.z * 6.0);
  `
  }

  float intensity = band * (0.48 + 0.52 * clamp(dust1 * 0.75 + 0.5, 0.0, 1.0)) * (0.6 + 0.4 * rift);

  vec3 coolNebula = vec3(0.11, 0.18, 0.34);
  vec3 warmCore   = vec3(0.30, 0.21, 0.15);
  vec3 col = mix(coolNebula, warmCore, smoothstep(-0.2, 0.5, dust1));

  float alpha = clamp(intensity * 0.22, 0.0, 0.25);
  gl_FragColor = vec4(col, alpha);
}
`;

  const asteroidVert = /* glsl */ `
precision highp float;
attribute vec3 aLocalPos;
attribute vec3 aNormal;
attribute vec4 aOrbitParams;
attribute vec3 aSpinParams;
attribute vec3 aColor;

${CAMERA_PROJECTION_GLSL}
uniform float uTime;
uniform vec4 uBeltPlane;
uniform float uPull; // 0 = normal belt, 0..1 = spiraling into Gargantua

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vCamPos;
varying vec3 vColor;

void main() {
  float ax = uTime * aSpinParams.x + aSpinParams.z;
  float ay = uTime * aSpinParams.y + aSpinParams.z * 1.7;
  float cx = cos(ax);
  float sx = sin(ax);
  float cy = cos(ay);
  float sy = sin(ay);

  // Each rock lets go at its own moment, so the belt shears into streams
  // instead of turning like a rigid wheel
  float late = fract(aSpinParams.z * 1.37 + aOrbitParams.y * 0.61);
  float pull = clamp(uPull * 1.5 - 0.5 * late, 0.0, 1.0);

  float rockScale = clamp(1.0 - pull * 0.88, 0.0, 1.0);
  vec3 lp = aLocalPos * rockScale;
  vec3 p1 = vec3(lp.x * cy - lp.z * sy, lp.y, lp.x * sy + lp.z * cy);
  vec3 p2 = vec3(p1.x, p1.y * cx - p1.z * sx, p1.y * sx + p1.z * cx);

  vec3 n1 = vec3(aNormal.x * cy - aNormal.z * sy, aNormal.y, aNormal.x * sy + aNormal.z * cy);
  vec3 n2 = vec3(n1.x, n1.y * cx - n1.z * sx, n1.y * sx + n1.z * cx);

  // Angular momentum conservation: asteroids whip faster as they spiral inward
  float spiralSpin = 2.9 * (inversesqrt(1.0 - 0.94 * pull * pull) - 1.0);
  float angle = aOrbitParams.y + uTime * aOrbitParams.w + spiralSpin;
  float r = max(0.06, aOrbitParams.x * pow(1.0 - 0.985 * pull * pull, 0.62));
  float lx = cos(angle) * r;
  float ly = aOrbitParams.z * (1.0 - pull * 0.85);
  float lz = sin(angle) * r;

  float cosI = uBeltPlane.x;
  float sinI = uBeltPlane.y;
  float cosO = uBeltPlane.z;
  float sinO = uBeltPlane.w;

  float by = ly * cosI - lz * sinI;
  float bz1 = ly * sinI + lz * cosI;
  float bx = lx * cosO - bz1 * sinO;
  float bz = lx * sinO + bz1 * cosO;

  vec3 center = vec3(bx, by, bz);
  vWorldPos = center + p2;
  vWorldNormal = normalize(n2);
  vCamPos = worldToCamera(vWorldPos);
  vColor = aColor;

  gl_Position = cameraToClip(vCamPos);
}
`;

  const asteroidFrag = /* glsl */ `
precision ${fragPrec} float;
${isHigh ? SIMPLEX_NOISE_3D : ""}
${CAMERA_PROJECTION_GLSL}

uniform float uDark;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vCamPos;
varying vec3 vColor;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 L = normalize(-vWorldPos);

  vec3 Ncam = normalize(worldToCamDir(N));
  vec3 Vcam = normalize(-vCamPos);
  vec3 Lcam = normalize(worldToCamDir(L));

  ${
    isHigh
      ? /* glsl */ `
  float regolith = snoise(vWorldNormal * 6.0 + vColor * 17.0);
  float surfaceMod = clamp(0.84 + regolith * 0.24, 0.5, 1.15);
  float ndotl = dot(N, L) + regolith * 0.12;
  `
      : /* glsl */ `
  float surfaceMod = 1.0;
  float ndotl = dot(N, L);
  `
  }

  float diffuse = smoothstep(-0.08, 0.92, ndotl);
  diffuse = pow(diffuse, 1.1);

  vec3 Hcam = normalize(Lcam + Vcam);
  float spec = pow(max(dot(Ncam, Hcam), 0.0), 28.0) * smoothstep(0.05, 0.35, ndotl);
  float rim = pow(1.0 - clamp(dot(Ncam, Vcam), 0.0, 1.0), 3.4) * smoothstep(-0.15, 0.55, ndotl);

  float ambient = uDark > 0.5 ? 0.045 : 0.22;
  vec3 sunCol = vec3(1.0, 0.94, 0.84);

  vec3 col = vColor * surfaceMod * (ambient + sunCol * diffuse * 0.95)
           + vec3(0.9, 0.84, 0.76) * spec * 0.14
           + vec3(1.0, 0.68, 0.38) * rim * 0.12;

  gl_FragColor = vec4(col, 1.0);
}
`;

  // =========================================================================
  // 8. GARGANTUA — CINEMATIC HIGH-DETAIL SCHWARZSCHILD GEODESIC RAY-MARCHER
  //    Matched to the reference depiction:
  //    - Sweeping diagonal tilt (~17 deg) & close-up perspective so the upper
  //      lensed arch towers high & wide while the lower arch tucks tightly beneath
  //    - Hundreds of hair-thin silky luminous peach-gold / rose-amber streamlines
  //    - Luminous pale blue-white electromagnetic plasma flares erupting along
  //      the front equatorial disk crossing
  //    - Razor-thin pure white photon ring & warm atmospheric cosmic scatter
  // =========================================================================
  const blackHoleVert = /* glsl */ `
precision highp float;
attribute vec2 aQuad;
${CAMERA_PROJECTION_GLSL}
uniform float uSize;
varying vec2 vUv;

void main() {
  // Wide cinematic billboard so sweeping diagonal disk wings fill the viewport
  vUv = vec2(aQuad.x * 2.2, aQuad.y * 1.35);
  vec3 centerCam = worldToCamera(vec3(0.0, 0.0, 0.0));
  vec3 cp = centerCam + vec3(aQuad.x * uSize * 2.2, aQuad.y * uSize * 1.35, -0.01);
  gl_Position = cameraToClip(cp);
}
`;

  // Fewer steps cut the lensed arches off short, so only the low tier trims a little
  const bhSteps = isLow ? 72 : 80;
  const blackHoleFrag = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uIntensity; // 0..1 emergence scale
uniform float uTiltAngle; // subtle elevation coupling
varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm4Disk(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.12 + vec2(13.7, 7.9);
    a *= 0.5;
  }
  return v;
}

// Hair-thin silky luminous gas streamlines sheared along Keplerian orbits
vec2 sampleSilkyDisk(float r, float phi, float t) {
  float omega = 2.6 / pow(max(r, 1.4), 1.32);
  float swirl = phi + t * omega + 3.2 / max(r, 1.4);
  vec2 sp = vec2(cos(swirl), sin(swirl));

  // Fine high-frequency radial streamlines stretched smoothly along angular flow
  float warp = fbm4Disk(sp * (1.2 + r * 0.14) + vec2(r * 0.85, -t * 0.06));
  float fineStreaks = vnoise(vec2(r * 8.5 + warp * 2.6, sp.x * 2.2 + sp.y * 2.2 - t * 0.2));
  float ultraFine   = vnoise(vec2(r * 18.0 - warp * 2.0, sp.x * 3.8 - sp.y * 3.8 + t * 0.3));
  float broadCloud  = fbm4Disk(sp * (1.6 + r * 0.22) + vec2(r * 0.45, -t * 0.04));

  float threads = pow(clamp(fineStreaks * 0.62 + ultraFine * 0.48, 0.0, 1.0), 1.25);
  float density = clamp(0.32 + 0.44 * broadCloud + 0.65 * threads, 0.0, 1.5);
  float heatMod = clamp(0.54 + 0.50 * threads + 0.24 * broadCloud, 0.18, 1.48);
  return vec2(density, heatMod);
}

void main() {
  vec2 ell = vec2(vUv.x / 2.2, vUv.y / 1.35);
  float ellR = length(ell);
  if (ellR > 1.0 || uIntensity <= 0.005) discard;

  // Iconic diagonal cinematic roll: bottom-left to upper-right (~18 deg) matching reference!
  float roll = -0.31;
  float cr = cos(roll);
  float sr = sin(roll);
  vec2 uv = vec2(vUv.x * cr - vUv.y * sr, vUv.x * sr + vUv.y * cr);

  // Camera slightly ABOVE the equatorial plane (elev < 0 so pos.y = -ro.z * sin(elev) > 0):
  // -> Front equatorial disk cuts cleanly across the LOWER-MIDDLE of the black sphere,
  //    exposing the iconic large dark sphere above it!
  // -> Giant towering upper gravitationally-lensed arch sweeps high over the top!
  // -> Tighter luminous lower lensed crescent tucks cleanly underneath!
  float camDist = 14.2;
  float halfHeight = 6.5;
  vec3 ro = vec3(0.0, 0.0, camDist);
  vec3 target = vec3(uv.x * halfHeight, uv.y * halfHeight, 0.0);
  vec3 rd = normalize(target - ro);

  float elev = -clamp(uTiltAngle, 0.075, 0.135);
  float ct = cos(elev);
  float st = sin(elev);
  vec3 pos = vec3(ro.x, ro.y * ct - ro.z * st, ro.y * st + ro.z * ct);
  vec3 dir = normalize(vec3(rd.x, rd.y * ct - rd.z * st, rd.y * st + rd.z * ct));

  // Conserved specific angular momentum squared h^2 = |p x v|^2
  vec3 hVec = cross(pos, dir);
  float h2 = dot(hVec, hVec);

  vec3 accumCol = vec3(0.0);
  float transmittance = 1.0;
  bool captured = false;
  float minR = 100.0;

  // Exact Schwarzschild null geodesic ray-march: a = -1.5 * h^2 * p / r^5
  for (int i = 0; i < ${bhSteps}; i++) {
    float r2 = dot(pos, pos);
    float r = sqrt(r2);
    minR = min(minR, r);

    if (r < 1.03) {
      captured = true;
      break;
    }
    if (r > 34.0 && dot(pos, dir) > 0.0) {
      break;
    }

    float stepSize = clamp(0.085 * r, 0.022, 0.45);
    vec3 prevPos = pos;

    vec3 accel = (-1.5 * h2 / (r2 * r2 * r)) * pos;
    dir = normalize(dir + accel * stepSize);
    pos += dir * stepSize;

    // Exact analytical equatorial plane crossing (zero discrete slab stepping artifacts!)
    if (prevPos.y * pos.y <= 0.0 && i > 0) {
      float frac = abs(prevPos.y) / (abs(prevPos.y) + abs(pos.y) + 1e-5);
      vec3 hit = mix(prevPos, pos, frac);
      float sr = length(hit.xz);

      if (sr > 2.25 && sr < 17.5) {
        float phi = atan(hit.z, hit.x);
        float rn = clamp((sr - 2.25) / (17.5 - 2.25), 0.0, 1.0);

        float innerFade = smoothstep(2.25, 2.85, sr);
        float outerFade = pow(1.0 - smoothstep(0.04, 1.0, rn), 1.65);

        vec2 gas = sampleSilkyDisk(sr, phi, uTime);
        float density = gas.x;
        float heatMod = gas.y;

        // Subtle left-side Doppler brightening (matches reference where left wing glows brighter!)
        vec3 diskVel = normalize(vec3(-hit.z, 0.0, hit.x));
        float doppler = clamp(1.0 + 0.24 * dot(diskVel, -dir), 0.76, 1.34);

        // Exact reference palette: warm dusty bronze -> rose-amber -> peach-gold -> warm ivory-white
        vec3 dustyBronze = vec3(0.38, 0.16, 0.07);
        vec3 roseAmber   = vec3(0.86, 0.45, 0.22);
        vec3 peachGold   = vec3(0.99, 0.78, 0.56);
        vec3 ivoryCream  = vec3(1.00, 0.97, 0.92);

        float heat = clamp(pow(1.0 - rn, 0.62) * heatMod * doppler, 0.0, 1.45);
        vec3 emit = mix(dustyBronze, roseAmber, smoothstep(0.04, 0.34, heat));
        emit = mix(emit, peachGold, smoothstep(0.30, 0.72, heat));
        emit = mix(emit, ivoryCream, smoothstep(0.68, 1.12, heat));

        float iscoBoost = exp(-max(0.0, sr - 2.45) * 1.15) * (0.65 + 0.45 * density);
        emit += vec3(1.0, 0.95, 0.88) * iscoBoost;

        float diskAlpha = clamp(innerFade * outerFade * (0.58 + 0.45 * density), 0.0, 0.94);
        accumCol += transmittance * emit * diskAlpha * 1.48;
        transmittance *= (1.0 - diskAlpha * 0.82);
        if (transmittance < 0.02) {
          break;
        }
      }
    }
  }

  // Delicate razor-thin pure-white Einstein Photon Ring hugging the exact black sphere
  float photonRing = exp(-abs(minR - 1.503) * 34.0) * (captured ? 0.35 : 1.0);
  float softRim    = exp(-abs(minR - 1.52) * 7.0) * (captured ? 0.0 : 0.34);
  accumCol += transmittance * vec3(1.0, 0.98, 0.94) * photonRing * 1.65;
  accumCol += transmittance * vec3(0.96, 0.72, 0.48) * softRim;

  // Soft warm sepia-amber atmospheric haze enveloping the black hole
  float radialDist = length(vec2(uv.x * 0.62, uv.y));
  float warmHaze = exp(-radialDist * 2.1) * 0.22;
  float diskGlow = exp(-abs(uv.y + 0.06) * 4.8) * exp(-abs(uv.x) * 0.52) * 0.26;
  vec3 hazeCol = vec3(0.56, 0.32, 0.18) * warmHaze + vec3(0.95, 0.68, 0.45) * diskGlow;
  accumCol += (captured ? 0.24 : transmittance) * hazeCol;

  // Soft filmic tone-mapping preserving creamy highlights and dreamy sepia warmth
  accumCol = (accumCol * (2.25 * accumCol + 0.04)) / (accumCol * (2.18 * accumCol + 0.65) + 0.16);

  float edgeFade = smoothstep(1.0, 0.68, ellR);
  float lum = max(accumCol.r, max(accumCol.g, accumCol.b));
  float coverage = clamp(1.0 - transmittance + lum * 0.95, 0.0, 1.0);

  float finalAlpha = captured ? 1.0 : coverage * edgeFade;
  vec3 finalCol = captured ? accumCol : accumCol * edgeFade;

  gl_FragColor = vec4(finalCol, finalAlpha * uIntensity);
}
`;

  return {
    sunVert,
    sunFrag,
    coronaVert,
    coronaFrag,
    planetVert,
    planetFrag,
    ringVert,
    ringFrag,
    pointsVert,
    pointsFrag,
    nebulaVert,
    nebulaFrag,
    asteroidVert,
    asteroidFrag,
    blackHoleVert,
    blackHoleFrag,
    infallVert,
    infallFrag,
    debrisVert: debris.vert,
    debrisFrag: debris.frag,
  };
};
