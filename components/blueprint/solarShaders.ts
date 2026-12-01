/**
 * Procedural GLSL shaders for the realistic 3D WebGL solar system:
 * - Sun photosphere (3D simplex fBM granulation, sunspots, faculae, limb darkening)
 * - Solar volumetric corona & animated coronal streamers
 * - Physically-inspired 3D planets (rocky, Venusian, terrestrial w/ oceans & clouds,
 *   Martian, banded gas giants, ice giants) with real Sun directional lighting,
 *   twilight terminator scattering, specular ocean glint, and Fresnel atmosphere
 * - Tilted planetary rings with Cassini-like gaps and real planetary shadow casting
 * - Spectral starfield + Milky Way galactic dust band + asteroid belt
 */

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

float fbm4(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * snoise(p);
    p = p * 2.04 + vec3(13.1, 7.7, 5.3);
    a *= 0.5;
  }
  return v;
}

float fbm5(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * snoise(p);
    p = p * 2.06 + vec3(9.2, 4.1, 11.7);
    a *= 0.5;
  }
  return v;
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

// =========================================================================
// 1. SUN PHOTOSPHERE SHADER
// =========================================================================
export const SUN_VERT = /* glsl */ `
precision highp float;
attribute vec3 aPos;
${CAMERA_PROJECTION_GLSL}
uniform float uRadius;
uniform float uTime;
varying vec3 vLocalPos;
varying vec3 vCamNormal;
varying vec3 vCamPos;

void main() {
  // Slow solar differential-like rotation around Y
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

export const SUN_FRAG = /* glsl */ `
precision highp float;
${SIMPLEX_NOISE_3D}
uniform float uTime;
uniform float uDark;
varying vec3 vLocalPos;
varying vec3 vCamNormal;
varying vec3 vCamPos;

void main() {
  vec3 N = normalize(vCamNormal);
  // Camera sits at (0, 0, 0) in camera space looking toward +z
  vec3 V = normalize(-vCamPos);
  float mu = clamp(dot(N, V), 0.0, 1.0);

  // Domain-warped 3D plasma granulation
  vec3 p = normalize(vLocalPos);
  float t = uTime * 0.18;
  vec3 warp = vec3(
    fbm4(p * 3.1 + vec3(t, -t * 0.6, 0.0)),
    fbm4(p * 3.1 + vec3(0.0, t * 0.8, -t * 0.5) + 4.3),
    fbm4(p * 3.1 + vec3(-t * 0.7, 0.0, t * 0.9) + 8.7)
  );

  // Convection cells & fine solar granules
  float superGranules = fbm5(p * 4.5 + warp * 0.65 + vec3(0.0, t * 0.25, 0.0));
  float fineGranules = fbm4(p * 13.0 + warp * 1.1 - vec3(t * 0.4, 0.0, t * 0.3));
  float plasma = clamp(0.54 + superGranules * 0.45 + fineGranules * 0.22, 0.0, 1.25);

  // Sunspots (localized cool dark umbrae) and bright faculae around them
  float spotField = snoise(p * 2.6 + vec3(t * 0.08, 0.0, -t * 0.06));
  float spotMask = smoothstep(0.56, 0.76, spotField);
  float faculae = smoothstep(0.42, 0.58, spotField) * (1.0 - spotMask);
  plasma = plasma * (1.0 - spotMask * 0.62) + faculae * 0.26;

  // Eddington solar limb darkening
  float limb = pow(mu, 0.48);
  float temp = clamp(plasma * (0.42 + 0.68 * limb), 0.0, 1.35);

  // Physically-inspired blackbody solar palette
  vec3 deepRed    = vec3(0.72, 0.11, 0.01);
  vec3 fieryOrange = vec3(0.98, 0.38, 0.03);
  vec3 goldenAmber = vec3(1.00, 0.74, 0.18);
  vec3 whiteHot   = vec3(1.00, 0.98, 0.88);

  vec3 col = mix(deepRed, fieryOrange, smoothstep(0.08, 0.42, temp));
  col = mix(col, goldenAmber, smoothstep(0.38, 0.76, temp));
  col = mix(col, whiteHot, smoothstep(0.74, 1.15, temp));

  // Hot chromospheric rim glow right at the limb
  float rim = pow(1.0 - mu, 3.2);
  col += vec3(1.0, 0.48, 0.10) * rim * (0.7 + 0.3 * fineGranules);

  // Slight tonal balance in light mode so the sun reads crisply
  col = mix(col * 0.96, col, uDark);

  gl_FragColor = vec4(col, 1.0);
}
`;

// =========================================================================
// 2. SOLAR CORONA & VOLUMETRIC HALO SHADER (Camera-facing billboard)
// =========================================================================
export const CORONA_VERT = /* glsl */ `
precision highp float;
attribute vec2 aQuad; // [-1, 1]
${CAMERA_PROJECTION_GLSL}
uniform float uSize;
varying vec2 vUv;

void main() {
  vUv = aQuad;
  vec3 centerCam = worldToCamera(vec3(0.0, 0.0, 0.0));
  // Expand directly in camera X/Y plane so it always faces the viewer
  vec3 cp = centerCam + vec3(aQuad.x * uSize, aQuad.y * uSize, 0.02);
  gl_Position = cameraToClip(cp);
}
`;

export const CORONA_FRAG = /* glsl */ `
precision highp float;
${SIMPLEX_NOISE_3D}
uniform float uTime;
uniform float uDark;
uniform float uSunRatio; // sunRadius / billboardSize
varying vec2 vUv;

void main() {
  float r = length(vUv);
  if (r > 1.0) discard;

  float angle = atan(vUv.y, vUv.x);
  vec2 dir = vUv / max(r, 0.0001);

  // Distance outside solar surface
  float d = max(0.0, (r - uSunRatio * 0.88) / max(0.001, 1.0 - uSunRatio * 0.88));

  // Animated radial coronal streamers
  float n1 = snoise(vec3(dir * 2.8, uTime * 0.16));
  float n2 = snoise(vec3(dir * 6.5 + 3.1, -uTime * 0.24));
  float rays = 0.72 + 0.32 * n1 + 0.16 * n2;

  // Fine solar prominence wisps close to the limb
  float wisp = snoise(vec3(cos(angle * 3.0 + uTime * 0.12), sin(angle * 3.0 - uTime * 0.1), r * 5.0));
  float innerCorona = exp(-d * 5.2) * (0.95 + 0.25 * wisp);
  float midCorona   = exp(-d * 2.4) * rays * 0.62;
  float outerBloom  = pow(max(0.0, 1.0 - r), 2.8) * 0.42;

  // Smooth fade to zero at quad boundary
  float edgeFade = smoothstep(1.0, 0.72, r);
  float intensity = (innerCorona + midCorona + outerBloom) * edgeFade;

  vec3 innerCol = vec3(1.00, 0.92, 0.68);
  vec3 midCol   = vec3(1.00, 0.56, 0.14);
  vec3 outerCol = vec3(0.95, 0.32, 0.04);

  vec3 col = mix(innerCol, midCol, smoothstep(0.0, 0.35, d));
  col = mix(col, outerCol, smoothstep(0.25, 0.82, d));

  // In light mode, keep the corona warm and luminous without washing out text
  float alpha = clamp(intensity * (uDark > 0.5 ? 0.95 : 0.72), 0.0, 1.0);
  gl_FragColor = vec4(col * (uDark > 0.5 ? 1.15 : 0.95), alpha);
}
`;

// =========================================================================
// 3. REALISTIC 3D PLANET SHADER
// =========================================================================
export const PLANET_VERT = /* glsl */ `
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
  // Axial spin around local Y
  float cs = cos(uSpin);
  float sn = sin(uSpin);
  vec3 spun = vec3(aPos.x * cs - aPos.z * sn, aPos.y, aPos.x * sn + aPos.z * cs);

  // Axial tilt around local Z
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

export const PLANET_FRAG = /* glsl */ `
precision highp float;
${SIMPLEX_NOISE_3D}
${CAMERA_PROJECTION_GLSL}

uniform float uTime;
uniform float uDark;
uniform float uSeed;
uniform float uPlanetType; // 0=rocky, 1=venus, 2=earth, 3=mars, 4=gas, 5=ice
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uColorC;
uniform vec3 uAtmoColor;
uniform float uAtmoStrength;
uniform float uFocused;

varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vCamPos;

void main() {
  vec3 p = normalize(vLocalPos);
  vec3 seedOffset = vec3(uSeed * 13.7, uSeed * 7.3, uSeed * 19.1);
  vec3 N = normalize(vWorldNormal);

  // Direction to the Sun at world origin (0, 0, 0)
  vec3 L = normalize(-vWorldPos);
  // View direction in world space (derived via camera space)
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
    // 0: ROCKY / MERCURY / MOON — craters & basalt regolith
    float base = fbm5(p * 3.8 + seedOffset);
    float craters = abs(snoise(p * 9.5 + seedOffset * 1.4));
    float rim = smoothstep(0.14, 0.24, craters) - smoothstep(0.24, 0.34, craters);
    float h = clamp(0.5 + base * 0.45 + rim * 0.25 - (1.0 - smoothstep(0.0, 0.16, craters)) * 0.22, 0.0, 1.0);
    albedo = mix(uColorA, uColorB, h);
    albedo = mix(albedo, uColorC, smoothstep(0.68, 0.95, h));
    bump = h;
  } else if (uPlanetType < 1.5) {
    // 1: VENUSIAN — thick swirling golden sulfuric cloud bands
    float lat = p.y * 5.0;
    float swirl = fbm4(p * 3.2 + seedOffset + vec3(uTime * 0.04, 0.0, 0.0));
    float bands = sin(lat + swirl * 3.4) * 0.5 + 0.5;
    float wisps = fbm4(vec3(p.x * 4.0, p.y * 9.0, p.z * 4.0) + swirl + seedOffset);
    albedo = mix(uColorA, uColorB, clamp(bands * 0.7 + wisps * 0.35, 0.0, 1.0));
    albedo = mix(albedo, uColorC, smoothstep(0.55, 0.92, wisps + 0.5));
  } else if (uPlanetType < 2.5) {
    // 2: TERRESTRIAL / EARTH-LIKE — oceans, continents, ice caps, drifting clouds
    float continent = fbm5(p * 2.7 + seedOffset);
    float detail = fbm4(p * 8.5 + seedOffset * 0.7);
    float oceanMask = 1.0 - smoothstep(-0.02, 0.05, continent);
    float mountain = smoothstep(0.28, 0.62, continent + detail * 0.22);

    vec3 oceanCol = mix(uColorA * 0.72, uColorA * 1.15, smoothstep(-0.45, 0.0, continent));
    vec3 landCol = mix(uColorB, uColorC, clamp(detail * 0.6 + 0.45, 0.0, 1.0));
    landCol = mix(landCol, vec3(0.74, 0.72, 0.68), mountain * 0.65);

    albedo = mix(landCol, oceanCol, oceanMask);
    // Polar ice caps
    float polar = smoothstep(0.76, 0.90, abs(p.y) + detail * 0.08);
    albedo = mix(albedo, vec3(0.94, 0.96, 0.99), polar);

    // Drifting white cloud layer
    float cloudNoise = fbm4(p * 4.4 + seedOffset + vec3(uTime * 0.055, 0.0, -uTime * 0.03));
    float clouds = smoothstep(0.14, 0.54, cloudNoise);
    albedo = mix(albedo, vec3(0.97, 0.98, 1.0), clouds * 0.78);

    specMask = oceanMask * (1.0 - clouds * 0.85) * (1.0 - polar);
    bump = (1.0 - oceanMask) * (continent + detail * 0.5);

    // Subtle golden city lights on dark-side continents
    float cityNoise = snoise(p * 22.0 + seedOffset);
    nightLights = (1.0 - oceanMask) * (1.0 - polar) * (1.0 - clouds) * smoothstep(0.55, 0.82, cityNoise);
  } else if (uPlanetType < 3.5) {
    // 3: MARTIAN — dusty iron-oxide terrain, dark basaltic basins, polar frost
    float terrain = fbm5(p * 3.3 + seedOffset);
    float dust = fbm4(p * 9.0 + seedOffset * 1.2);
    albedo = mix(uColorA, uColorB, smoothstep(-0.35, 0.45, terrain));
    albedo = mix(albedo, uColorC, smoothstep(0.15, 0.65, dust));
    float polarCap = smoothstep(0.84, 0.94, abs(p.y) + terrain * 0.06);
    albedo = mix(albedo, vec3(0.93, 0.91, 0.88), polarCap);
    bump = terrain * 0.6 + dust * 0.4;
  } else if (uPlanetType < 4.5) {
    // 4: GAS GIANT (JUPITER / SATURN) — turbulent zonal jet bands & storm ovals
    float turb = fbm4(p * 3.6 + seedOffset + vec3(uTime * 0.025, 0.0, 0.0));
    float bandCoord = p.y * 11.0 + turb * 1.45;
    float b1 = sin(bandCoord) * 0.5 + 0.5;
    float b2 = sin(bandCoord * 2.3 + 1.4 + turb * 1.1) * 0.5 + 0.5;
    vec3 col = mix(uColorA, uColorB, b1);
    col = mix(col, uColorC, b2 * 0.48);

    // Subtle anticyclonic storm oval (Great Red Spot style)
    vec3 spotCenter = normalize(vec3(0.85, -0.28, 0.42));
    float spotDist = length((p - spotCenter) * vec3(1.0, 2.1, 1.0));
    float storm = smoothstep(0.26, 0.06, spotDist);
    col = mix(col, vec3(0.82, 0.34, 0.18), storm * 0.72);
    albedo = col;
  } else {
    // 5: ICE GIANT (URANUS / NEPTUNE) — deep methane cyan/azure with cirrus bands
    float turb = fbm4(p * 3.2 + seedOffset + vec3(uTime * 0.03, 0.0, 0.0));
    float latBand = sin(p.y * 7.5 + turb * 1.2) * 0.5 + 0.5;
    albedo = mix(uColorA, uColorB, latBand * 0.65 + 0.2);
    float cirrus = smoothstep(0.45, 0.78, fbm4(vec3(p.x * 3.0, p.y * 12.0, p.z * 3.0) + seedOffset));
    albedo = mix(albedo, uColorC, cirrus * 0.5);
  }

  // Subtle surface relief shading along terminator
  float reliefNdotL = clamp(ndotl + (bump - 0.5) * 0.14, -1.0, 1.0);

  // Smooth physically-inspired diffuse + soft twilight wrap
  float diffuse = smoothstep(-0.08, 0.92, reliefNdotL);
  diffuse = pow(diffuse, 0.85);

  // Warm sunset / twilight scattering right along the day-night terminator
  float terminator = exp(-pow((ndotl - 0.02) * 5.5, 2.0)) * uAtmoStrength;
  vec3 twilightTint = vec3(1.0, 0.48, 0.22) * terminator * 0.22;

  // Sunlit specular glint (oceans / ice)
  vec3 Hcam = normalize(Lcam + Vcam);
  float spec = pow(max(dot(Ncam, Hcam), 0.0), 42.0) * specMask * smoothstep(0.0, 0.25, ndotl);

  // Subtle ambient fill (slightly brighter in light mode so dark sides remain readable)
  float ambientLevel = uDark > 0.5 ? 0.075 : 0.24;
  vec3 sunColor = vec3(1.0, 0.96, 0.89);

  vec3 lit = albedo * (ambientLevel + sunColor * diffuse * 1.18) + twilightTint + sunColor * spec * 0.58;

  // Night-side city lights (Earth-like)
  float nightMask = smoothstep(0.04, -0.22, ndotl);
  lit += vec3(1.0, 0.78, 0.42) * nightLights * nightMask * (uDark > 0.5 ? 0.85 : 0.35);

  // Fresnel atmospheric Rayleigh scattering rim (strongest on sun-facing side)
  float fresnel = pow(1.0 - ndotv, 3.0);
  float sunFacing = smoothstep(-0.25, 0.55, ndotl);
  lit += uAtmoColor * fresnel * uAtmoStrength * (0.22 + 0.95 * sunFacing);

  // Subtle highlight boost when this planet's skill chip is hovered
  lit += uAtmoColor * fresnel * uFocused * 0.55;

  gl_FragColor = vec4(lit, 1.0);
}
`;

// =========================================================================
// 4. PLANETARY RING SHADER (with real planet shadow cast across rings!)
// =========================================================================
export const RING_VERT = /* glsl */ `
precision highp float;
attribute vec3 aPos; // unit ring in XZ plane (r in [1.35, 2.35])
attribute float aRingT; // 0 at inner edge, 1 at outer edge
${CAMERA_PROJECTION_GLSL}
uniform vec3 uPlanetCenter;
uniform float uPlanetRadius;
uniform float uTilt;

varying float vRingT;
varying vec3 vWorldPos;

void main() {
  // Tilt ring plane to match planet's axial tilt
  float ct = cos(uTilt);
  float st = sin(uTilt);
  vec3 tilted = vec3(aPos.x * ct - aPos.y * st, aPos.x * st + aPos.y * ct, aPos.z);

  vRingT = aRingT;
  vWorldPos = uPlanetCenter + tilted * uPlanetRadius;
  vec3 cp = worldToCamera(vWorldPos);
  gl_Position = cameraToClip(cp);
}
`;

export const RING_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uPlanetCenter;
uniform float uPlanetRadius;
uniform vec3 uRingColorA;
uniform vec3 uRingColorB;
uniform float uDark;
uniform float uFocused;

varying float vRingT;
varying vec3 vWorldPos;

void main() {
  // Multi-band concentric structure + Cassini division gap
  float fineBands = 0.5 + 0.5 * sin(vRingT * 62.0) * 0.5 + 0.5 * sin(vRingT * 23.0 + 1.2) * 0.5;
  float cassiniGap = 1.0 - smoothstep(0.0, 0.045, abs(vRingT - 0.62)) * 0.0;
  float gapMask = smoothstep(0.02, 0.06, abs(vRingT - 0.62));
  float enckeGap = smoothstep(0.008, 0.025, abs(vRingT - 0.86));
  float innerFade = smoothstep(0.0, 0.14, vRingT);
  float outerFade = smoothstep(1.0, 0.88, vRingT);

  float density = innerFade * outerFade * (0.28 + 0.72 * fineBands) * (0.15 + 0.85 * gapMask) * (0.35 + 0.65 * enckeGap);

  // Real geometric shadow cast by the planet sphere onto its rings!
  // Ray from vWorldPos toward Sun at origin (0,0,0)
  vec3 toSun = normalize(-vWorldPos);
  vec3 oc = vWorldPos - uPlanetCenter;
  float proj = dot(oc, toSun);
  float shadow = 1.0;
  if (proj < 0.0) {
    // Point is on the far side of planet relative to Sun
    vec3 closest = oc - toSun * proj;
    float dist = length(closest);
    shadow = smoothstep(uPlanetRadius * 0.94, uPlanetRadius * 1.06, dist);
  }

  vec3 col = mix(uRingColorA, uRingColorB, smoothstep(0.1, 0.85, vRingT));
  col *= (0.18 + 0.88 * shadow);
  col += vec3(0.35, 0.55, 0.95) * uFocused * 0.25;

  float alpha = clamp(density * (uDark > 0.5 ? 0.76 : 0.62), 0.0, 0.9);
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

// =========================================================================
// 5. SPECTRAL STARFIELD & ASTEROID BELT SHADER
// =========================================================================
export const POINTS_VERT = /* glsl */ `
precision highp float;
attribute vec3 aPos;
attribute vec3 aColor;
attribute float aSize;
attribute float aPhase;

${CAMERA_PROJECTION_GLSL}
uniform float uTime;
uniform float uDpr;
uniform float uSpinRate; // 0 for stars, >0 for asteroid belt rotation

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
  // Perspective size attenuation
  float atten = clamp(3.2 / max(0.8, cp.z), 0.45, 2.1);
  gl_PointSize = max(1.0, aSize * uDpr * atten);

  vColor = aColor;
  vAlpha = twinkle;
}
`;

export const POINTS_FRAG = /* glsl */ `
precision highp float;
uniform float uGlobalAlpha;
varying vec3 vColor;
varying float vAlpha;

void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d);
  if (r > 0.5) discard;
  // Soft circular star core + gentle halo
  float core = smoothstep(0.5, 0.08, r);
  float glow = exp(-r * 5.2);
  float a = clamp((core * 0.85 + glow * 0.35) * vAlpha * uGlobalAlpha, 0.0, 1.0);
  gl_FragColor = vec4(vColor, a);
}
`;

// =========================================================================
// 6. MILKY WAY / DEEP SPACE NEBULA BACKDROP SHADER
// =========================================================================
export const NEBULA_VERT = /* glsl */ `
precision highp float;
attribute vec2 aQuad;
varying vec2 vUv;
void main() {
  vUv = aQuad;
  gl_Position = vec4(aQuad, 0.9999, 1.0);
}
`;

export const NEBULA_FRAG = /* glsl */ `
precision highp float;
${SIMPLEX_NOISE_3D}
uniform vec4 uCamTrig;
uniform float uDark;
uniform float uAspect;
varying vec2 vUv;

void main() {
  // Only render cosmic nebula veil in dark mode (keep light mode crisp)
  if (uDark < 0.5) discard;

  // Approximate view ray from screen UV
  vec3 ray = normalize(vec3(vUv.x * uAspect * 0.65, vUv.y * 0.65, 1.0));
  // Inverse camera pitch + yaw so Milky Way rotates with the camera!
  float cosY = uCamTrig.x;
  float sinY = uCamTrig.y;
  float cosP = uCamTrig.z;
  float sinP = uCamTrig.w;

  // Undo pitch
  float y1 = ray.y * cosP - ray.z * sinP;
  float z1 = ray.y * sinP + ray.z * cosP;
  // Undo yaw
  vec3 dir = normalize(vec3(ray.x * cosY + z1 * sinY, y1, -ray.x * sinY + z1 * cosY));

  // Tilted galactic plane
  float galLat = dot(dir, normalize(vec3(0.32, 0.84, -0.44)));
  float band = exp(-galLat * galLat * 11.0);

  float dust1 = fbm4(dir * 3.4 + vec3(2.1, -1.3, 4.7));
  float dust2 = fbm4(dir * 7.2 - vec3(5.4, 3.2, 1.9));
  float rift = smoothstep(-0.15, 0.45, dust2);

  float intensity = band * (0.45 + 0.55 * clamp(dust1 * 0.8 + 0.5, 0.0, 1.0)) * (0.55 + 0.45 * rift);

  vec3 coolNebula = vec3(0.11, 0.18, 0.34);
  vec3 warmCore   = vec3(0.30, 0.21, 0.15);
  vec3 col = mix(coolNebula, warmCore, smoothstep(-0.2, 0.5, dust1));

  float alpha = clamp(intensity * 0.24, 0.0, 0.28);
  gl_FragColor = vec4(col, alpha);
}
`;

// =========================================================================
// 7. 3D TUMBLING ROCKY ASTEROID BELT SHADER (Batched 3D Faceted Boulders)
// =========================================================================
export const ASTEROID_VERT = /* glsl */ `
precision highp float;
attribute vec3 aLocalPos;
attribute vec3 aNormal;
attribute vec4 aOrbitParams; // (radius, initialAngle, yOffset, orbitSpeed)
attribute vec3 aSpinParams;  // (spinX, spinY, phase)
attribute vec3 aColor;

${CAMERA_PROJECTION_GLSL}
uniform float uTime;
uniform vec4 uBeltPlane; // (cosInc, sinInc, cosNode, sinNode)

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vCamPos;
varying vec3 vColor;

void main() {
  // 1. Live 3D tumbling rotation of the asteroid rock around its own center
  float ax = uTime * aSpinParams.x + aSpinParams.z;
  float ay = uTime * aSpinParams.y + aSpinParams.z * 1.7;
  float cx = cos(ax);
  float sx = sin(ax);
  float cy = cos(ay);
  float sy = sin(ay);

  // Rotate around Y then X
  vec3 p1 = vec3(aLocalPos.x * cy - aLocalPos.z * sy, aLocalPos.y, aLocalPos.x * sy + aLocalPos.z * cy);
  vec3 p2 = vec3(p1.x, p1.y * cx - p1.z * sx, p1.y * sx + p1.z * cx);

  vec3 n1 = vec3(aNormal.x * cy - aNormal.z * sy, aNormal.y, aNormal.x * sy + aNormal.z * cy);
  vec3 n2 = vec3(n1.x, n1.y * cx - n1.z * sx, n1.y * sx + n1.z * cx);

  // 2. Live orbital position along the inclined 3D asteroid belt axis
  float angle = aOrbitParams.y + uTime * aOrbitParams.w;
  float r = aOrbitParams.x;
  float lx = cos(angle) * r;
  float ly = aOrbitParams.z;
  float lz = sin(angle) * r;

  float cosI = uBeltPlane.x;
  float sinI = uBeltPlane.y;
  float cosO = uBeltPlane.z;
  float sinO = uBeltPlane.w;

  // Apply belt inclination around X, then ascending node around Y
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

export const ASTEROID_FRAG = /* glsl */ `
precision highp float;
${SIMPLEX_NOISE_3D}
${CAMERA_PROJECTION_GLSL}

uniform float uDark;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vCamPos;
varying vec3 vColor;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 L = normalize(-vWorldPos); // Sun at world origin

  vec3 Ncam = normalize(worldToCamDir(N));
  vec3 Vcam = normalize(-vCamPos);
  vec3 Lcam = normalize(worldToCamDir(L));

  // Procedural rocky crater & regolith micro-relief
  float regolith = snoise(vWorldNormal * 5.5 + vColor * 17.0);
  float craters = abs(snoise(vWorldNormal * 11.0 + vColor * 31.0));
  float pit = 1.0 - smoothstep(0.0, 0.22, craters);
  float surfaceMod = clamp(0.84 + regolith * 0.22 - pit * 0.28, 0.45, 1.15);

  float ndotl = dot(N, L) + regolith * 0.12 - pit * 0.14;
  float diffuse = smoothstep(-0.08, 0.92, ndotl);
  diffuse = pow(diffuse, 1.1);

  // Subtle mineral glint on sunlit edges
  vec3 Hcam = normalize(Lcam + Vcam);
  float spec = pow(max(dot(Ncam, Hcam), 0.0), 28.0) * smoothstep(0.05, 0.35, ndotl);

  // Faint warm dust scatter on grazing sunward limb
  float rim = pow(1.0 - clamp(dot(Ncam, Vcam), 0.0, 1.0), 3.4) * smoothstep(-0.15, 0.55, ndotl);

  float ambient = uDark > 0.5 ? 0.045 : 0.22;
  vec3 sunCol = vec3(1.0, 0.94, 0.84);

  vec3 col = vColor * surfaceMod * (ambient + sunCol * diffuse * 0.95)
           + vec3(0.9, 0.84, 0.76) * spec * 0.14
           + vec3(1.0, 0.68, 0.38) * rim * 0.12;

  gl_FragColor = vec4(col, 1.0);
}
`;
