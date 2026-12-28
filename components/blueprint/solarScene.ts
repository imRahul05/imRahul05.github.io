import {
  buildDebris,
  DEBRIS_STRIDE,
  diskNormal,
  infallDelay,
  infallStages,
} from "./planetInfall";
import { createSolarShaders } from "./solarShaders";
import type { QualityTier } from "./solarShaders";

export type { QualityTier };

export interface QualityProfile {
  tier: QualityTier;
  maxDpr: number;
  targetFps: number; // 0 = uncapped
  sphereLat: number;
  sphereLon: number;
  ringSegments: number;
  starCount: number;
  dustCount: number;
  asteroidCount: number;
  debrisPerPlanet: number;
  subdivideAsteroids: boolean;
  enableNebula: boolean;
  antialias: boolean;
}

const QUALITY_PROFILES: Record<QualityTier, QualityProfile> = {
  low: {
    tier: "low",
    maxDpr: 0.85,
    targetFps: 30,
    sphereLat: 14,
    sphereLon: 18,
    ringSegments: 32,
    starCount: 220,
    dustCount: 120,
    asteroidCount: 44,
    debrisPerPlanet: 170,
    subdivideAsteroids: false,
    enableNebula: false,
    antialias: false,
  },
  medium: {
    tier: "medium",
    maxDpr: 1.15,
    targetFps: 45,
    sphereLat: 20,
    sphereLon: 26,
    ringSegments: 48,
    starCount: 420,
    dustCount: 260,
    asteroidCount: 92,
    debrisPerPlanet: 440,
    subdivideAsteroids: false,
    enableNebula: true,
    antialias: true,
  },
  high: {
    tier: "high",
    maxDpr: 1.5,
    targetFps: 0,
    sphereLat: 28,
    sphereLon: 36,
    ringSegments: 64,
    starCount: 720,
    dustCount: 480,
    asteroidCount: 160,
    debrisPerPlanet: 900,
    subdivideAsteroids: true,
    enableNebula: true,
    antialias: true,
  },
};

interface NavigatorWithDeviceMemory extends Navigator {
  deviceMemory?: number;
}

const detectQualityTier = (
  gl: WebGLRenderingContext,
  isMobile: boolean,
): QualityTier | null => {
  const nav = navigator as NavigatorWithDeviceMemory;
  const cores = nav.hardwareConcurrency ?? 4;
  const memoryGb = nav.deviceMemory ?? 8;
  const coarsePointer = window.matchMedia("(pointer: coarse)").matches;

  let gpuRenderer = "";
  const debugExt = gl.getExtension("WEBGL_debug_renderer_info");
  if (debugExt) {
    const raw = gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL);
    if (typeof raw === "string") {
      gpuRenderer = raw.toLowerCase();
    }
  }

  const isSoftwareGpu =
    /swiftshader|llvmpipe|software|mesa offscreen|microsoft basic/.test(
      gpuRenderer,
    );
  // Ray-marching on the CPU would freeze the page: use the 2D drawing instead
  if (isSoftwareGpu) {
    return null;
  }

  const isLowEndMobileGpu =
    /mali-4|mali-t|mali-g3|mali-g5|adreno \(tm\) [345]|adreno \(tm\) 6[012]|powervr|imgtec/.test(
      gpuRenderer,
    );
  const isOlderIntegratedGpu =
    /intel.*(hd graphics|uhd graphics [56]|iris 5|iris 6)/.test(gpuRenderer);

  if (
    isLowEndMobileGpu ||
    (isMobile && (cores <= 4 || memoryGb <= 4 || window.innerWidth <= 430)) ||
    (coarsePointer && memoryGb <= 4)
  ) {
    return "low";
  }

  if (
    isMobile ||
    coarsePointer ||
    isOlderIntegratedGpu ||
    cores <= 4 ||
    memoryGb <= 4
  ) {
    return "medium";
  }

  return "high";
};

export const ASTEROID_BELT_RADIUS = 1.12;
export const ASTEROID_BELT_INCLINATION = (4.2 * Math.PI) / 180;
export const ASTEROID_BELT_NODE = 0.65;

export type RGBFloat = [number, number, number];
export type Vec3 = [number, number, number];

export type PlanetKind = 0 | 1 | 2 | 3 | 4 | 5;

export interface MoonSpec {
  orbitRadius: number; // multiplier of planet radius
  radius: number; // multiplier of planet radius
  speed: number;
  phase: number;
  inclination: number;
}

export interface SolarBody {
  name: string;
  orbit: number; // world orbital radius
  phase: number;
  speed: number;
  size: number; // world radius
  inclination: number; // subtle orbital inclination (radians)
  ascendingNode: number; // longitude of ascending node
  spinSpeed: number;
  tilt: number; // axial tilt (radians)
  kind: PlanetKind;
  seed: number;
  colorA: RGBFloat;
  colorB: RGBFloat;
  colorC: RGBFloat;
  atmoColor: RGBFloat;
  atmoStrength: number;
  ringed: boolean;
  ringColorA: RGBFloat;
  ringColorB: RGBFloat;
  moon: MoonSpec | null;
}

export interface SolarCamera {
  cosY: number;
  sinY: number;
  cosP: number;
  sinP: number;
  camDist: number;
  F: number;
  width: number;
  height: number;
  cy: number;
  dpr: number;
}

export interface BodyOverride {
  pos: Vec3;
  scale: number; // 0 when destroyed, 0..1 while reforming, 1 normal
}

export interface InfallState {
  /** Seconds since the black hole was born (negative while it is forming) */
  age: number;
  /** Absolute time of the birth, so each orbit continues from where it was */
  bornAt: number;
  /** Radius the supernova's light front has reached, in world units */
  shockRadius: number;
}

export interface SolarRenderState {
  time: number;
  isDark: boolean;
  focusedName: string | null;
  focusGlow: number;
  sunRadius: number;
  sunDecay?: number; // 0 = healthy Sun, 0..1 = decaying red giant -> core implosion
  blackHoleIntensity?: number; // 0 = no black hole, 0..1 = Gargantua active
  blackHoleSize?: number; // world-space half-size of Gargantua billboard
  asteroidPull?: number; // 0 = normal belt, 0..1 = spiraling into Gargantua
  bodyOverrides?: Map<string, BodyOverride>;
  infall?: InfallState; // set while Gargantua is tearing the planets apart
}

interface PlanetArchetype {
  kind: PlanetKind;
  sizeMul: number;
  colorA: RGBFloat;
  colorB: RGBFloat;
  colorC: RGBFloat;
  atmoColor: RGBFloat;
  atmoStrength: number;
  ringed: boolean;
  ringColorA: RGBFloat;
  ringColorB: RGBFloat;
  spinSpeed: number;
  tilt: number;
  hasMoon: boolean;
}

// Astronomically inspired planetary catalog ordered outward from the Sun:
// inner rocky -> Venusian -> terrestrial -> Martian -> gas giants -> ringed Saturnians -> ice giants
const PLANET_ARCHETYPES: PlanetArchetype[] = [
  // 0: Mercury-like (cratered slate & warm basalt)
  {
    kind: 0,
    sizeMul: 0.9,
    colorA: [0.36, 0.34, 0.33],
    colorB: [0.58, 0.55, 0.52],
    colorC: [0.76, 0.72, 0.67],
    atmoColor: [0.85, 0.8, 0.72],
    atmoStrength: 0.14,
    ringed: false,
    ringColorA: [0.7, 0.65, 0.55],
    ringColorB: [0.5, 0.45, 0.4],
    spinSpeed: 0.25,
    tilt: 0.04,
    hasMoon: false,
  },
  // 1: Venus-like (thick golden sulfuric clouds)
  {
    kind: 1,
    sizeMul: 1.12,
    colorA: [0.72, 0.53, 0.28],
    colorB: [0.92, 0.78, 0.48],
    colorC: [0.98, 0.9, 0.72],
    atmoColor: [1.0, 0.82, 0.46],
    atmoStrength: 0.75,
    ringed: false,
    ringColorA: [0.8, 0.72, 0.55],
    ringColorB: [0.6, 0.52, 0.38],
    spinSpeed: -0.18,
    tilt: 0.08,
    hasMoon: false,
  },
  // 2: Earth-like (sapphire oceans, lush continents, drifting clouds, Moon)
  {
    kind: 2,
    sizeMul: 1.24,
    colorA: [0.07, 0.25, 0.56],
    colorB: [0.16, 0.42, 0.22],
    colorC: [0.66, 0.58, 0.38],
    atmoColor: [0.36, 0.68, 1.0],
    atmoStrength: 0.88,
    ringed: false,
    ringColorA: [0.7, 0.78, 0.88],
    ringColorB: [0.5, 0.58, 0.72],
    spinSpeed: 0.42,
    tilt: 0.41,
    hasMoon: true,
  },
  // 3: Mars-like (rusty iron-oxide desert & polar frost)
  {
    kind: 3,
    sizeMul: 0.98,
    colorA: [0.48, 0.2, 0.12],
    colorB: [0.78, 0.38, 0.22],
    colorC: [0.9, 0.58, 0.38],
    atmoColor: [0.95, 0.54, 0.36],
    atmoStrength: 0.42,
    ringed: false,
    ringColorA: [0.7, 0.5, 0.4],
    ringColorB: [0.5, 0.35, 0.3],
    spinSpeed: 0.38,
    tilt: 0.44,
    hasMoon: false,
  },
  // 4: Super-Earth / Ocean World (deep teal seas & emerald archipelagos)
  {
    kind: 2,
    sizeMul: 1.18,
    colorA: [0.05, 0.32, 0.48],
    colorB: [0.18, 0.46, 0.34],
    colorC: [0.72, 0.66, 0.46],
    atmoColor: [0.42, 0.82, 0.98],
    atmoStrength: 0.82,
    ringed: false,
    ringColorA: [0.75, 0.82, 0.9],
    ringColorB: [0.5, 0.6, 0.7],
    spinSpeed: 0.35,
    tilt: 0.28,
    hasMoon: false,
  },
  // 5: Red Dwarf Rocky / Io-like volcanic ochre
  {
    kind: 3,
    sizeMul: 0.95,
    colorA: [0.42, 0.28, 0.14],
    colorB: [0.76, 0.56, 0.24],
    colorC: [0.92, 0.78, 0.42],
    atmoColor: [0.95, 0.74, 0.38],
    atmoStrength: 0.35,
    ringed: false,
    ringColorA: [0.7, 0.6, 0.45],
    ringColorB: [0.5, 0.4, 0.3],
    spinSpeed: 0.32,
    tilt: 0.19,
    hasMoon: false,
  },
  // 6: Jupiter-like Gas Giant (turbulent cream, ochre & terracotta bands + Great Storm + Moon)
  {
    kind: 4,
    sizeMul: 1.72,
    colorA: [0.85, 0.75, 0.62],
    colorB: [0.68, 0.42, 0.26],
    colorC: [0.94, 0.88, 0.78],
    atmoColor: [0.95, 0.78, 0.58],
    atmoStrength: 0.52,
    ringed: false,
    ringColorA: [0.82, 0.72, 0.58],
    ringColorB: [0.58, 0.48, 0.38],
    spinSpeed: 0.58,
    tilt: 0.06,
    hasMoon: true,
  },
  // 7: Saturn-like Ringed Gas Giant (pale butterscotch gold + iconic Cassini rings + Moon)
  {
    kind: 4,
    sizeMul: 1.56,
    colorA: [0.88, 0.8, 0.6],
    colorB: [0.74, 0.62, 0.42],
    colorC: [0.95, 0.9, 0.76],
    atmoColor: [0.96, 0.86, 0.64],
    atmoStrength: 0.54,
    ringed: true,
    ringColorA: [0.92, 0.85, 0.7],
    ringColorB: [0.66, 0.58, 0.46],
    spinSpeed: 0.52,
    tilt: 0.46,
    hasMoon: true,
  },
  // 8: Bronze Exo-Giant (warm amber & deep umber bands)
  {
    kind: 4,
    sizeMul: 1.38,
    colorA: [0.62, 0.46, 0.34],
    colorB: [0.86, 0.68, 0.48],
    colorC: [0.42, 0.28, 0.22],
    atmoColor: [0.9, 0.66, 0.44],
    atmoStrength: 0.48,
    ringed: false,
    ringColorA: [0.8, 0.7, 0.58],
    ringColorB: [0.58, 0.5, 0.42],
    spinSpeed: 0.48,
    tilt: 0.22,
    hasMoon: false,
  },
  // 9: Uranus-like Ringed Ice Giant (pale aquamarine & delicate icy rings)
  {
    kind: 5,
    sizeMul: 1.34,
    colorA: [0.46, 0.78, 0.84],
    colorB: [0.64, 0.88, 0.92],
    colorC: [0.86, 0.96, 0.98],
    atmoColor: [0.58, 0.92, 0.98],
    atmoStrength: 0.72,
    ringed: true,
    ringColorA: [0.72, 0.88, 0.94],
    ringColorB: [0.48, 0.64, 0.74],
    spinSpeed: -0.44,
    tilt: 0.62,
    hasMoon: false,
  },
  // 10: Neptune-like Ice Giant (deep cobalt & sapphire methane storms + Moon)
  {
    kind: 5,
    sizeMul: 1.36,
    colorA: [0.14, 0.32, 0.78],
    colorB: [0.24, 0.5, 0.9],
    colorC: [0.72, 0.86, 1.0],
    atmoColor: [0.35, 0.65, 1.0],
    atmoStrength: 0.85,
    ringed: false,
    ringColorA: [0.55, 0.72, 0.92],
    ringColorB: [0.35, 0.5, 0.72],
    spinSpeed: 0.46,
    tilt: 0.49,
    hasMoon: true,
  },
  // 11: Titan-like Hazy Amber World (ringed outer satellite world)
  {
    kind: 1,
    sizeMul: 1.12,
    colorA: [0.68, 0.48, 0.22],
    colorB: [0.84, 0.64, 0.34],
    colorC: [0.94, 0.8, 0.52],
    atmoColor: [0.98, 0.74, 0.38],
    atmoStrength: 0.78,
    ringed: false,
    ringColorA: [0.85, 0.75, 0.58],
    ringColorB: [0.6, 0.52, 0.42],
    spinSpeed: 0.28,
    tilt: 0.31,
    hasMoon: false,
  },
  // 12: Ringed Cryo-Giant (icy indigo & pale silver rings)
  {
    kind: 5,
    sizeMul: 1.28,
    colorA: [0.22, 0.42, 0.72],
    colorB: [0.44, 0.66, 0.88],
    colorC: [0.84, 0.92, 0.98],
    atmoColor: [0.52, 0.78, 1.0],
    atmoStrength: 0.74,
    ringed: true,
    ringColorA: [0.8, 0.86, 0.94],
    ringColorB: [0.52, 0.6, 0.72],
    spinSpeed: 0.38,
    tilt: 0.38,
    hasMoon: false,
  },
  // 13: Pluto / Kuiper Frozen World (icy nitrogen plains & reddish tholin crust)
  {
    kind: 0,
    sizeMul: 0.96,
    colorA: [0.46, 0.36, 0.34],
    colorB: [0.76, 0.7, 0.64],
    colorC: [0.92, 0.9, 0.88],
    atmoColor: [0.68, 0.82, 0.96],
    atmoStrength: 0.38,
    ringed: false,
    ringColorA: [0.75, 0.75, 0.8],
    ringColorB: [0.55, 0.55, 0.62],
    spinSpeed: 0.22,
    tilt: 0.52,
    hasMoon: false,
  },
];

const TAU = Math.PI * 2;

const mulberry32 = (seed: number) => () => {
  let t = (seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Compute 3D world position of an orbiting body at time t (with realistic orbital inclination). */
export const getBodyPosition = (body: SolarBody, t: number): Vec3 => {
  const a = body.phase + t * body.speed;
  const localX = Math.cos(a) * body.orbit;
  const localZ = Math.sin(a) * body.orbit;
  const cosI = Math.cos(body.inclination);
  const sinI = Math.sin(body.inclination);
  const cosO = Math.cos(body.ascendingNode);
  const sinO = Math.sin(body.ascendingNode);

  // Tilt orbital plane by inclination around X, then rotate by ascending node around Y
  const y1 = -localZ * sinI;
  const z1 = localZ * cosI;
  const x2 = localX * cosO - z1 * sinO;
  const z2 = localX * sinO + z1 * cosO;
  return [x2, y1, z2];
};

/** Build the SolarBody list from skill names. */
export const buildSolarBodies = (skills: string[]): SolarBody[] => {
  const orbitCount = Math.ceil(skills.length / 2);
  return skills.map((name, i) => {
    const ring = Math.floor(i / 2);
    const orbit = 0.66 + (ring / Math.max(1, orbitCount - 1)) * 0.98;
    const arch = PLANET_ARCHETYPES[i % PLANET_ARCHETYPES.length];
    const baseSize = 0.024 + ((i * 7) % 5) * 0.0028;

    return {
      name,
      orbit,
      phase: (i % 2) * Math.PI + ring * 1.17,
      // Kepler's third law feel: outer planets orbit slower
      speed: 0.11 / Math.pow(orbit + 0.25, 1.5),
      size: baseSize * arch.sizeMul,
      inclination:
        ((i % 2 === 0 ? 1 : -1) * (2.2 + (i % 4) * 1.1) * Math.PI) / 180,
      ascendingNode: i * 0.85,
      spinSpeed: arch.spinSpeed,
      tilt: arch.tilt,
      kind: arch.kind,
      seed: i + 1.37,
      colorA: arch.colorA,
      colorB: arch.colorB,
      colorC: arch.colorC,
      atmoColor: arch.atmoColor,
      atmoStrength: arch.atmoStrength,
      ringed: arch.ringed,
      ringColorA: arch.ringColorA,
      ringColorB: arch.ringColorB,
      moon: arch.hasMoon
        ? {
            orbitRadius: arch.ringed ? 2.85 : 2.15,
            radius: 0.24,
            speed: 0.95 + (i % 3) * 0.35,
            phase: i * 1.9,
            inclination: 0.22,
          }
        : null,
    };
  });
};

// =========================================================================
// GEOMETRY BUILDERS
// =========================================================================

interface SphereGeometry {
  positions: Float32Array;
  indices: Uint16Array;
}

const buildSphere = (latBands: number, lonBands: number): SphereGeometry => {
  const verts: number[] = [];
  const indices: number[] = [];

  for (let lat = 0; lat <= latBands; lat++) {
    const theta = (lat * Math.PI) / latBands;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    for (let lon = 0; lon <= lonBands; lon++) {
      const phi = (lon * TAU) / lonBands;
      const x = Math.cos(phi) * sinT;
      const y = cosT;
      const z = Math.sin(phi) * sinT;
      verts.push(x, y, z);
    }
  }

  for (let lat = 0; lat < latBands; lat++) {
    for (let lon = 0; lon < lonBands; lon++) {
      const first = lat * (lonBands + 1) + lon;
      const second = first + lonBands + 1;
      indices.push(first, second, first + 1);
      indices.push(second, second + 1, first + 1);
    }
  }

  return {
    positions: new Float32Array(verts),
    indices: new Uint16Array(indices),
  };
};

interface RingGeometry {
  positions: Float32Array;
  ringT: Float32Array;
  indices: Uint16Array;
}

const buildAnnulus = (
  innerR: number,
  outerR: number,
  segments: number,
): RingGeometry => {
  const positions: number[] = [];
  const ringT: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * TAU;
    const c = Math.cos(a);
    const s = Math.sin(a);
    // Inner vertex
    positions.push(c * innerR, 0, s * innerR);
    ringT.push(0);
    // Outer vertex
    positions.push(c * outerR, 0, s * outerR);
    ringT.push(1);
  }

  for (let i = 0; i < segments; i++) {
    const i0 = i * 2;
    indices.push(i0, i0 + 1, i0 + 2);
    indices.push(i0 + 1, i0 + 3, i0 + 2);
  }

  return {
    positions: new Float32Array(positions),
    ringT: new Float32Array(ringT),
    indices: new Uint16Array(indices),
  };
};

interface PointCloudData {
  positions: Float32Array;
  colors: Float32Array;
  sizes: Float32Array;
  phases: Float32Array;
  count: number;
}

const buildStarfield = (count: number): PointCloudData => {
  const rand = mulberry32(4207);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);

  // Realistic stellar spectral classes (O/B, A, F, G, K, M)
  const spectral: RGBFloat[] = [
    [0.72, 0.84, 1.0], // B blue-white
    [0.88, 0.93, 1.0], // A white
    [1.0, 0.99, 0.94], // F warm white
    [1.0, 0.94, 0.82], // G yellow-white
    [1.0, 0.82, 0.64], // K pale orange
    [1.0, 0.68, 0.52], // M soft red-orange
  ];

  for (let i = 0; i < count; i++) {
    const u = rand() * 2 - 1;
    const th = rand() * TAU;
    const r = 3.6 + rand() * 4.2;
    const s = Math.sqrt(1 - u * u);

    positions[i * 3] = r * s * Math.cos(th);
    positions[i * 3 + 1] = r * u;
    positions[i * 3 + 2] = r * s * Math.sin(th);

    const col = spectral[Math.floor(rand() * spectral.length)];
    const brightness = 0.55 + Math.pow(rand(), 2.2) * 0.45;
    colors[i * 3] = col[0] * brightness;
    colors[i * 3 + 1] = col[1] * brightness;
    colors[i * 3 + 2] = col[2] * brightness;

    // Power-law magnitude distribution: many tiny stars, a few bright navigational stars
    const mag = rand();
    sizes[i] =
      mag > 0.96 ? 3.8 + rand() * 1.6 : mag > 0.82 ? 2.4 : 1.3 + rand() * 0.8;
    phases[i] = rand();
  }

  return { positions, colors, sizes, phases, count };
};

const buildAsteroidBelt = (count: number): PointCloudData => {
  const rand = mulberry32(9001);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);

  const cosI = Math.cos(ASTEROID_BELT_INCLINATION);
  const sinI = Math.sin(ASTEROID_BELT_INCLINATION);
  const cosO = Math.cos(ASTEROID_BELT_NODE);
  const sinO = Math.sin(ASTEROID_BELT_NODE);

  for (let i = 0; i < count; i++) {
    const angle = rand() * TAU;
    // Wide, organic Gaussian radial spread for a natural dusty asteroid belt
    const gauss = (rand() + rand() + rand() - 1.5) / 1.5;
    const beltR = ASTEROID_BELT_RADIUS + gauss * 0.24;
    const ySpread = (rand() + rand() - 1) * 0.068;

    const lx = Math.cos(angle) * beltR;
    const lz = Math.sin(angle) * beltR;
    const by = ySpread * cosI - lz * sinI;
    const bz1 = ySpread * sinI + lz * cosI;
    const bx = lx * cosO - bz1 * sinO;
    const bz = lx * sinO + bz1 * cosO;

    positions[i * 3] = bx;
    positions[i * 3 + 1] = by;
    positions[i * 3 + 2] = bz;

    const shade = 0.34 + rand() * 0.32;
    colors[i * 3] = shade * 1.0;
    colors[i * 3 + 1] = shade * 0.9;
    colors[i * 3 + 2] = shade * 0.78;

    sizes[i] = 0.8 + Math.pow(rand(), 2.0) * 1.6;
    phases[i] = rand();
  }

  return { positions, colors, sizes, phases, count };
};

interface AsteroidMeshData {
  localPos: Float32Array;
  normals: Float32Array;
  orbitParams: Float32Array;
  spinParams: Float32Array;
  colors: Float32Array;
  vertexCount: number;
}

/**
 * Generates a single batched 3D mesh of `count` refined, organically sculpted
 * smooth-shaded rocky asteroids (subdivided 80-face icosphere per boulder)
 * orbiting and tumbling across a natural, wide 3D asteroid belt.
 */
const buildAsteroidBeltMesh = (
  count: number,
  subdivide: boolean,
): AsteroidMeshData => {
  const rand = mulberry32(314159);

  // Build 1x-subdivided unit icosphere (42 vertices, 80 faces) for organic rocky shapes
  const phi = (1 + Math.sqrt(5)) / 2;
  const icoVerts: Vec3[] = [
    [-1, phi, 0],
    [1, phi, 0],
    [-1, -phi, 0],
    [1, -phi, 0],
    [0, -1, phi],
    [0, 1, phi],
    [0, -1, -phi],
    [0, 1, -phi],
    [phi, 0, -1],
    [phi, 0, 1],
    [-phi, 0, -1],
    [-phi, 0, 1],
  ].map(([x, y, z]) => {
    const l = Math.hypot(x, y, z);
    return [x / l, y / l, z / l] as Vec3;
  });

  const icoFaces: Array<[number, number, number]> = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ];

  const baseVerts: Vec3[] = [...icoVerts];
  const midpointCache = new Map<string, number>();
  const getMidpoint = (a: number, b: number): number => {
    const key = a < b ? `${a}_${b}` : `${b}_${a}`;
    const existing = midpointCache.get(key);
    if (existing !== undefined) {
      return existing;
    }
    const va = baseVerts[a];
    const vb = baseVerts[b];
    const mx = (va[0] + vb[0]) * 0.5;
    const my = (va[1] + vb[1]) * 0.5;
    const mz = (va[2] + vb[2]) * 0.5;
    const ml = Math.hypot(mx, my, mz) || 1;
    const idx = baseVerts.length;
    baseVerts.push([mx / ml, my / ml, mz / ml]);
    midpointCache.set(key, idx);
    return idx;
  };

  const faces: Array<[number, number, number]> = [];
  if (subdivide) {
    for (const [a, b, c] of icoFaces) {
      const ab = getMidpoint(a, b);
      const bc = getMidpoint(b, c);
      const ca = getMidpoint(c, a);
      faces.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
  } else {
    for (const f of icoFaces) {
      faces.push(f);
    }
  }

  // Authentic muted asteroid albedos (C-type dark carbonaceous, S-type basaltic silicate, M-type iron)
  const palette: RGBFloat[] = [
    [0.24, 0.22, 0.21],
    [0.32, 0.29, 0.26],
    [0.38, 0.34, 0.3],
    [0.28, 0.29, 0.32],
    [0.42, 0.35, 0.29],
    [0.2, 0.19, 0.19],
  ];

  const vertsPerRock = faces.length * 3; // 240 vertices per sculpted asteroid
  const vertexCount = count * vertsPerRock;

  const localPos = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const orbitParams = new Float32Array(vertexCount * 4);
  const spinParams = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);

  let vIdx = 0;

  for (let i = 0; i < count; i++) {
    // Organic Gaussian distribution across the belt width & height
    const gaussR = (rand() + rand() + rand() - 1.5) / 1.5;
    const orbitR = ASTEROID_BELT_RADIUS + gaussR * 0.21;
    const initAngle = rand() * TAU;
    const yOffset = (rand() + rand() - 1) * 0.062;
    const orbitSpeed = 0.092 / Math.pow(orbitR + 0.25, 1.5);

    // Refined astronomical size distribution: mostly small rocky bodies + a few medium planetoids
    const tier = rand();
    const baseScale =
      tier > 0.92
        ? 0.0085 + rand() * 0.0032
        : tier > 0.55
          ? 0.0052 + rand() * 0.0028
          : 0.003 + rand() * 0.0022;

    const sx = baseScale * (0.72 + rand() * 0.62);
    const sy = baseScale * (0.56 + rand() * 0.52);
    const sz = baseScale * (0.72 + rand() * 0.62);

    const spinX = (rand() - 0.5) * 0.72;
    const spinY = (rand() - 0.5) * 0.85;
    const spinPhase = rand() * TAU;

    const baseCol = palette[Math.floor(rand() * palette.length)];
    const tint = 0.85 + rand() * 0.3;
    const cr = baseCol[0] * tint;
    const cg = baseCol[1] * tint;
    const cb = baseCol[2] * tint;

    // Harmonic 3D potato/crater sculpting (smooth, organic, non-spiky!)
    const f1 = rand() * TAU;
    const f2 = rand() * TAU;
    const f3 = rand() * TAU;
    const deformed: Vec3[] = baseVerts.map(([vx, vy, vz]) => {
      const lobe =
        1.0 +
        0.16 * Math.sin(vx * 3.1 + f1) * Math.cos(vy * 2.7 + f2) +
        0.11 * Math.cos(vz * 3.8 + f3) +
        0.07 * Math.sin((vx + vy - vz) * 5.2 + f1);
      return [vx * sx * lobe, vy * sy * lobe, vz * sz * lobe];
    });

    // Accumulate smooth vertex normals across shared faces
    const smoothNormals: Vec3[] = baseVerts.map(() => [0, 0, 0]);
    for (let f = 0; f < faces.length; f++) {
      const [i0, i1, i2] = faces[f];
      const p0 = deformed[i0];
      const p1 = deformed[i1];
      const p2 = deformed[i2];

      const e1x = p1[0] - p0[0];
      const e1y = p1[1] - p0[1];
      const e1z = p1[2] - p0[2];
      const e2x = p2[0] - p0[0];
      const e2y = p2[1] - p0[1];
      const e2z = p2[2] - p0[2];

      let nx = e1y * e2z - e1z * e2y;
      let ny = e1z * e2x - e1x * e2z;
      let nz = e1x * e2y - e1y * e2x;

      const cx = (p0[0] + p1[0] + p2[0]) / 3;
      const cy = (p0[1] + p1[1] + p2[1]) / 3;
      const cz = (p0[2] + p1[2] + p2[2]) / 3;
      if (nx * cx + ny * cy + nz * cz < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }

      for (const idx of [i0, i1, i2]) {
        smoothNormals[idx][0] += nx;
        smoothNormals[idx][1] += ny;
        smoothNormals[idx][2] += nz;
      }
    }
    for (let n = 0; n < smoothNormals.length; n++) {
      const sn = smoothNormals[n];
      const len = Math.hypot(sn[0], sn[1], sn[2]) || 1;
      sn[0] /= len;
      sn[1] /= len;
      sn[2] /= len;
    }

    for (let f = 0; f < faces.length; f++) {
      const [i0, i1, i2] = faces[f];
      const indices: [number, number, number] = [i0, i1, i2];
      for (let k = 0; k < 3; k++) {
        const idx = indices[k];
        const p = deformed[idx];
        const n = smoothNormals[idx];
        const o3 = vIdx * 3;
        const o4 = vIdx * 4;

        localPos[o3] = p[0];
        localPos[o3 + 1] = p[1];
        localPos[o3 + 2] = p[2];

        normals[o3] = n[0];
        normals[o3 + 1] = n[1];
        normals[o3 + 2] = n[2];

        orbitParams[o4] = orbitR;
        orbitParams[o4 + 1] = initAngle;
        orbitParams[o4 + 2] = yOffset;
        orbitParams[o4 + 3] = orbitSpeed;

        spinParams[o3] = spinX;
        spinParams[o3 + 1] = spinY;
        spinParams[o3 + 2] = spinPhase;

        colors[o3] = cr;
        colors[o3 + 1] = cg;
        colors[o3 + 2] = cb;

        vIdx++;
      }
    }
  }

  return { localPos, normals, orbitParams, spinParams, colors, vertexCount };
};

// =========================================================================
// WEBGL COMPILER HELPERS
// =========================================================================

const compileShader = (
  gl: WebGLRenderingContext,
  type: number,
  source: string,
): WebGLShader | null => {
  const shader = gl.createShader(type);
  if (!shader) {
    return null;
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
};

const createProgram = (
  gl: WebGLRenderingContext,
  vertSrc: string,
  fragSrc: string,
): WebGLProgram | null => {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  if (!vs || !fs) {
    if (vs) {
      gl.deleteShader(vs);
    }
    if (fs) {
      gl.deleteShader(fs);
    }
    return null;
  }
  const prog = gl.createProgram();
  if (!prog) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
};

// =========================================================================
// SOLAR WEBGL RENDERER
// =========================================================================

export interface SolarWebGLRenderer {
  profile: QualityProfile;
  resize: (width: number, height: number, dpr: number) => void;
  /** Compile the programs only the collapse needs (safe to call repeatedly). */
  prepareCollapse: () => void;
  render: (
    camera: SolarCamera,
    bodies: SolarBody[],
    state: SolarRenderState,
  ) => void;
  dispose: () => void;
}

interface UniformLocations {
  sun: {
    aPos: number;
    uCamTrig: WebGLUniformLocation | null;
    uProjInfo: WebGLUniformLocation | null;
    uCy: WebGLUniformLocation | null;
    uRadius: WebGLUniformLocation | null;
    uTime: WebGLUniformLocation | null;
    uDark: WebGLUniformLocation | null;
    uDecay: WebGLUniformLocation | null;
  };
  corona: {
    aQuad: number;
    uCamTrig: WebGLUniformLocation | null;
    uProjInfo: WebGLUniformLocation | null;
    uCy: WebGLUniformLocation | null;
    uSize: WebGLUniformLocation | null;
    uTime: WebGLUniformLocation | null;
    uDark: WebGLUniformLocation | null;
    uSunRatio: WebGLUniformLocation | null;
  };
  planet: {
    aPos: number;
    uCamTrig: WebGLUniformLocation | null;
    uProjInfo: WebGLUniformLocation | null;
    uCy: WebGLUniformLocation | null;
    uPlanetCenter: WebGLUniformLocation | null;
    uRadius: WebGLUniformLocation | null;
    uSpin: WebGLUniformLocation | null;
    uTilt: WebGLUniformLocation | null;
    uTime: WebGLUniformLocation | null;
    uDark: WebGLUniformLocation | null;
    uSeed: WebGLUniformLocation | null;
    uPlanetType: WebGLUniformLocation | null;
    uColorA: WebGLUniformLocation | null;
    uColorB: WebGLUniformLocation | null;
    uColorC: WebGLUniformLocation | null;
    uAtmoColor: WebGLUniformLocation | null;
    uAtmoStrength: WebGLUniformLocation | null;
    uFocused: WebGLUniformLocation | null;
  };
  ring: {
    aPos: number;
    aRingT: number;
    uCamTrig: WebGLUniformLocation | null;
    uProjInfo: WebGLUniformLocation | null;
    uCy: WebGLUniformLocation | null;
    uPlanetCenter: WebGLUniformLocation | null;
    uPlanetRadius: WebGLUniformLocation | null;
    uTilt: WebGLUniformLocation | null;
    uRingColorA: WebGLUniformLocation | null;
    uRingColorB: WebGLUniformLocation | null;
    uDark: WebGLUniformLocation | null;
    uFocused: WebGLUniformLocation | null;
    uFade: WebGLUniformLocation | null;
  };
  points: {
    aPos: number;
    aColor: number;
    aSize: number;
    aPhase: number;
    uCamTrig: WebGLUniformLocation | null;
    uProjInfo: WebGLUniformLocation | null;
    uCy: WebGLUniformLocation | null;
    uTime: WebGLUniformLocation | null;
    uDpr: WebGLUniformLocation | null;
    uSpinRate: WebGLUniformLocation | null;
    uGlobalAlpha: WebGLUniformLocation | null;
  };
  nebula: {
    aQuad: number;
    uCamTrig: WebGLUniformLocation | null;
    uDark: WebGLUniformLocation | null;
    uAspect: WebGLUniformLocation | null;
  };
  asteroid: {
    aLocalPos: number;
    aNormal: number;
    aOrbitParams: number;
    aSpinParams: number;
    aColor: number;
    uCamTrig: WebGLUniformLocation | null;
    uProjInfo: WebGLUniformLocation | null;
    uCy: WebGLUniformLocation | null;
    uTime: WebGLUniformLocation | null;
    uBeltPlane: WebGLUniformLocation | null;
    uPull: WebGLUniformLocation | null;
    uDark: WebGLUniformLocation | null;
  };
}

/** Programs that only exist once a collapse is about to run. */
interface CollapsePrograms {
  blackHole: WebGLProgram;
  infall: WebGLProgram;
  debris: WebGLProgram;
  loc: (program: WebGLProgram, uniform: string) => WebGLUniformLocation | null;
  debrisVbo: WebGLBuffer | null;
  debrisIbo: WebGLBuffer | null;
  debrisIndexCount: number;
}

export const createSolarWebGLRenderer = (
  canvas: HTMLCanvasElement,
  isMobile: boolean,
): SolarWebGLRenderer | null => {
  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: !isMobile,
    depth: true,
    powerPreference: isMobile ? "default" : "high-performance",
    premultipliedAlpha: false,
  });
  if (!gl) {
    return null;
  }

  const tier = detectQualityTier(gl, isMobile);
  if (!tier) {
    return null;
  }
  const profile = QUALITY_PROFILES[tier];
  const shaders = createSolarShaders(tier);

  const sunProg = createProgram(gl, shaders.sunVert, shaders.sunFrag);
  const coronaProg = createProgram(gl, shaders.coronaVert, shaders.coronaFrag);
  const planetProg = createProgram(gl, shaders.planetVert, shaders.planetFrag);
  const ringProg = createProgram(gl, shaders.ringVert, shaders.ringFrag);
  const pointsProg = createProgram(gl, shaders.pointsVert, shaders.pointsFrag);
  const nebulaProg = createProgram(gl, shaders.nebulaVert, shaders.nebulaFrag);
  const asteroidProg = createProgram(
    gl,
    shaders.asteroidVert,
    shaders.asteroidFrag,
  );

  if (
    !sunProg ||
    !coronaProg ||
    !planetProg ||
    !ringProg ||
    !pointsProg ||
    !nebulaProg ||
    !asteroidProg
  ) {
    [
      sunProg,
      coronaProg,
      planetProg,
      ringProg,
      pointsProg,
      nebulaProg,
      asteroidProg,
    ].forEach((p) => {
      if (p) {
        gl.deleteProgram(p);
      }
    });
    return null;
  }

  const locs: UniformLocations = {
    sun: {
      aPos: gl.getAttribLocation(sunProg, "aPos"),
      uCamTrig: gl.getUniformLocation(sunProg, "uCamTrig"),
      uProjInfo: gl.getUniformLocation(sunProg, "uProjInfo"),
      uCy: gl.getUniformLocation(sunProg, "uCy"),
      uRadius: gl.getUniformLocation(sunProg, "uRadius"),
      uTime: gl.getUniformLocation(sunProg, "uTime"),
      uDark: gl.getUniformLocation(sunProg, "uDark"),
      uDecay: gl.getUniformLocation(sunProg, "uDecay"),
    },
    corona: {
      aQuad: gl.getAttribLocation(coronaProg, "aQuad"),
      uCamTrig: gl.getUniformLocation(coronaProg, "uCamTrig"),
      uProjInfo: gl.getUniformLocation(coronaProg, "uProjInfo"),
      uCy: gl.getUniformLocation(coronaProg, "uCy"),
      uSize: gl.getUniformLocation(coronaProg, "uSize"),
      uTime: gl.getUniformLocation(coronaProg, "uTime"),
      uDark: gl.getUniformLocation(coronaProg, "uDark"),
      uSunRatio: gl.getUniformLocation(coronaProg, "uSunRatio"),
    },
    planet: {
      aPos: gl.getAttribLocation(planetProg, "aPos"),
      uCamTrig: gl.getUniformLocation(planetProg, "uCamTrig"),
      uProjInfo: gl.getUniformLocation(planetProg, "uProjInfo"),
      uCy: gl.getUniformLocation(planetProg, "uCy"),
      uPlanetCenter: gl.getUniformLocation(planetProg, "uPlanetCenter"),
      uRadius: gl.getUniformLocation(planetProg, "uRadius"),
      uSpin: gl.getUniformLocation(planetProg, "uSpin"),
      uTilt: gl.getUniformLocation(planetProg, "uTilt"),
      uTime: gl.getUniformLocation(planetProg, "uTime"),
      uDark: gl.getUniformLocation(planetProg, "uDark"),
      uSeed: gl.getUniformLocation(planetProg, "uSeed"),
      uPlanetType: gl.getUniformLocation(planetProg, "uPlanetType"),
      uColorA: gl.getUniformLocation(planetProg, "uColorA"),
      uColorB: gl.getUniformLocation(planetProg, "uColorB"),
      uColorC: gl.getUniformLocation(planetProg, "uColorC"),
      uAtmoColor: gl.getUniformLocation(planetProg, "uAtmoColor"),
      uAtmoStrength: gl.getUniformLocation(planetProg, "uAtmoStrength"),
      uFocused: gl.getUniformLocation(planetProg, "uFocused"),
    },
    ring: {
      aPos: gl.getAttribLocation(ringProg, "aPos"),
      aRingT: gl.getAttribLocation(ringProg, "aRingT"),
      uCamTrig: gl.getUniformLocation(ringProg, "uCamTrig"),
      uProjInfo: gl.getUniformLocation(ringProg, "uProjInfo"),
      uCy: gl.getUniformLocation(ringProg, "uCy"),
      uPlanetCenter: gl.getUniformLocation(ringProg, "uPlanetCenter"),
      uPlanetRadius: gl.getUniformLocation(ringProg, "uPlanetRadius"),
      uTilt: gl.getUniformLocation(ringProg, "uTilt"),
      uRingColorA: gl.getUniformLocation(ringProg, "uRingColorA"),
      uRingColorB: gl.getUniformLocation(ringProg, "uRingColorB"),
      uDark: gl.getUniformLocation(ringProg, "uDark"),
      uFocused: gl.getUniformLocation(ringProg, "uFocused"),
      uFade: gl.getUniformLocation(ringProg, "uFade"),
    },
    points: {
      aPos: gl.getAttribLocation(pointsProg, "aPos"),
      aColor: gl.getAttribLocation(pointsProg, "aColor"),
      aSize: gl.getAttribLocation(pointsProg, "aSize"),
      aPhase: gl.getAttribLocation(pointsProg, "aPhase"),
      uCamTrig: gl.getUniformLocation(pointsProg, "uCamTrig"),
      uProjInfo: gl.getUniformLocation(pointsProg, "uProjInfo"),
      uCy: gl.getUniformLocation(pointsProg, "uCy"),
      uTime: gl.getUniformLocation(pointsProg, "uTime"),
      uDpr: gl.getUniformLocation(pointsProg, "uDpr"),
      uSpinRate: gl.getUniformLocation(pointsProg, "uSpinRate"),
      uGlobalAlpha: gl.getUniformLocation(pointsProg, "uGlobalAlpha"),
    },
    nebula: {
      aQuad: gl.getAttribLocation(nebulaProg, "aQuad"),
      uCamTrig: gl.getUniformLocation(nebulaProg, "uCamTrig"),
      uDark: gl.getUniformLocation(nebulaProg, "uDark"),
      uAspect: gl.getUniformLocation(nebulaProg, "uAspect"),
    },
    asteroid: {
      aLocalPos: gl.getAttribLocation(asteroidProg, "aLocalPos"),
      aNormal: gl.getAttribLocation(asteroidProg, "aNormal"),
      aOrbitParams: gl.getAttribLocation(asteroidProg, "aOrbitParams"),
      aSpinParams: gl.getAttribLocation(asteroidProg, "aSpinParams"),
      aColor: gl.getAttribLocation(asteroidProg, "aColor"),
      uCamTrig: gl.getUniformLocation(asteroidProg, "uCamTrig"),
      uProjInfo: gl.getUniformLocation(asteroidProg, "uProjInfo"),
      uCy: gl.getUniformLocation(asteroidProg, "uCy"),
      uTime: gl.getUniformLocation(asteroidProg, "uTime"),
      uBeltPlane: gl.getUniformLocation(asteroidProg, "uBeltPlane"),
      uPull: gl.getUniformLocation(asteroidProg, "uPull"),
      uDark: gl.getUniformLocation(asteroidProg, "uDark"),
    },
  };

  // The ray-marched black hole and the tidal break-up are only ever seen after
  // a light -> dark switch, so they are not compiled during page load.
  let collapse: CollapsePrograms | null = null;
  let collapseTried = false;
  const prepareCollapse = () => {
    if (collapseTried) {
      return;
    }
    collapseTried = true;
    const blackHole = createProgram(
      gl,
      shaders.blackHoleVert,
      shaders.blackHoleFrag,
    );
    const infall = createProgram(gl, shaders.infallVert, shaders.infallFrag);
    const debris = createProgram(gl, shaders.debrisVert, shaders.debrisFrag);
    if (!blackHole || !infall || !debris) {
      [blackHole, infall, debris].forEach((p) => p && gl.deleteProgram(p));
      return;
    }

    const cache = new Map<
      WebGLProgram,
      Map<string, WebGLUniformLocation | null>
    >();
    const loc = (program: WebGLProgram, uniform: string) => {
      let known = cache.get(program);
      if (!known) {
        known = new Map();
        cache.set(program, known);
      }
      let l = known.get(uniform);
      if (l === undefined) {
        l = gl.getUniformLocation(program, uniform);
        known.set(uniform, l);
      }
      return l;
    };

    const geo = buildDebris(profile.debrisPerPlanet, mulberry32(77003));
    const debrisVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, debrisVbo);
    gl.bufferData(gl.ARRAY_BUFFER, geo.data, gl.STATIC_DRAW);
    const debrisIbo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, debrisIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.indices, gl.STATIC_DRAW);

    collapse = {
      blackHole,
      infall,
      debris,
      loc,
      debrisVbo,
      debrisIbo,
      debrisIndexCount: geo.indices.length,
    };
  };

  // --- Buffers ---
  const sphere = buildSphere(profile.sphereLat, profile.sphereLon);
  const sphereVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, sphereVbo);
  gl.bufferData(gl.ARRAY_BUFFER, sphere.positions, gl.STATIC_DRAW);

  const sphereIbo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sphereIbo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sphere.indices, gl.STATIC_DRAW);

  const ring = buildAnnulus(1.38, 2.38, profile.ringSegments);
  const ringPosVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, ringPosVbo);
  gl.bufferData(gl.ARRAY_BUFFER, ring.positions, gl.STATIC_DRAW);

  const ringTVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, ringTVbo);
  gl.bufferData(gl.ARRAY_BUFFER, ring.ringT, gl.STATIC_DRAW);

  const ringIbo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ringIbo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ring.indices, gl.STATIC_DRAW);

  const quadVerts = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
  const quadVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
  gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);

  const createCloudBuffers = (cloud: PointCloudData) => {
    const pos = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pos);
    gl.bufferData(gl.ARRAY_BUFFER, cloud.positions, gl.STATIC_DRAW);

    const col = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, col);
    gl.bufferData(gl.ARRAY_BUFFER, cloud.colors, gl.STATIC_DRAW);

    const size = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, size);
    gl.bufferData(gl.ARRAY_BUFFER, cloud.sizes, gl.STATIC_DRAW);

    const phase = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, phase);
    gl.bufferData(gl.ARRAY_BUFFER, cloud.phases, gl.STATIC_DRAW);

    return { pos, col, size, phase, count: cloud.count };
  };

  const starCloud = createCloudBuffers(buildStarfield(profile.starCount));
  const asteroidCloud = createCloudBuffers(
    buildAsteroidBelt(profile.dustCount),
  );

  const asteroidMesh = buildAsteroidBeltMesh(
    profile.asteroidCount,
    profile.subdivideAsteroids,
  );
  const astLocalPosVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, astLocalPosVbo);
  gl.bufferData(gl.ARRAY_BUFFER, asteroidMesh.localPos, gl.STATIC_DRAW);

  const astNormalVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, astNormalVbo);
  gl.bufferData(gl.ARRAY_BUFFER, asteroidMesh.normals, gl.STATIC_DRAW);

  const astOrbitVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, astOrbitVbo);
  gl.bufferData(gl.ARRAY_BUFFER, asteroidMesh.orbitParams, gl.STATIC_DRAW);

  const astSpinVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, astSpinVbo);
  gl.bufferData(gl.ARRAY_BUFFER, asteroidMesh.spinParams, gl.STATIC_DRAW);

  const astColorVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, astColorVbo);
  gl.bufferData(gl.ARRAY_BUFFER, asteroidMesh.colors, gl.STATIC_DRAW);

  const beltCosI = Math.cos(ASTEROID_BELT_INCLINATION);
  const beltSinI = Math.sin(ASTEROID_BELT_INCLINATION);
  const beltCosO = Math.cos(ASTEROID_BELT_NODE);
  const beltSinO = Math.sin(ASTEROID_BELT_NODE);

  const bindPointCloud = (
    cloud: ReturnType<typeof createCloudBuffers>,
    cam: SolarCamera,
    time: number,
    spinRate: number,
    alpha: number,
  ) => {
    gl.useProgram(pointsProg);
    gl.uniform4f(locs.points.uCamTrig, cam.cosY, cam.sinY, cam.cosP, cam.sinP);
    gl.uniform4f(
      locs.points.uProjInfo,
      cam.camDist,
      cam.F,
      cam.width,
      cam.height,
    );
    gl.uniform1f(locs.points.uCy, cam.cy);
    gl.uniform1f(locs.points.uTime, time);
    gl.uniform1f(locs.points.uDpr, cam.dpr);
    gl.uniform1f(locs.points.uSpinRate, spinRate);
    gl.uniform1f(locs.points.uGlobalAlpha, alpha);

    gl.bindBuffer(gl.ARRAY_BUFFER, cloud.pos);
    gl.enableVertexAttribArray(locs.points.aPos);
    gl.vertexAttribPointer(locs.points.aPos, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, cloud.col);
    gl.enableVertexAttribArray(locs.points.aColor);
    gl.vertexAttribPointer(locs.points.aColor, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, cloud.size);
    gl.enableVertexAttribArray(locs.points.aSize);
    gl.vertexAttribPointer(locs.points.aSize, 1, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, cloud.phase);
    gl.enableVertexAttribArray(locs.points.aPhase);
    gl.vertexAttribPointer(locs.points.aPhase, 1, gl.FLOAT, false, 0, 0);

    gl.drawArrays(gl.POINTS, 0, cloud.count);

    gl.disableVertexAttribArray(locs.points.aPos);
    gl.disableVertexAttribArray(locs.points.aColor);
    gl.disableVertexAttribArray(locs.points.aSize);
    gl.disableVertexAttribArray(locs.points.aPhase);
  };

  const resize = (width: number, height: number, dpr: number) => {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    gl.viewport(0, 0, canvas.width, canvas.height);
  };

  const setCamera = (
    { loc }: CollapsePrograms,
    prog: WebGLProgram,
    cam: SolarCamera,
  ) => {
    gl.useProgram(prog);
    gl.uniform4f(loc(prog, "uCamTrig"), cam.cosY, cam.sinY, cam.cosP, cam.sinP);
    gl.uniform4f(
      loc(prog, "uProjInfo"),
      cam.camDist,
      cam.F,
      cam.width,
      cam.height,
    );
    gl.uniform1f(loc(prog, "uCy"), cam.cy);
  };

  /** Uniforms that place a planet (or its debris) on its decaying orbit. */
  const setOrbit = (
    { loc }: CollapsePrograms,
    prog: WebGLProgram,
    b: SolarBody,
    { age, bornAt }: InfallState,
  ) => {
    const delay = infallDelay(b);
    gl.uniform4f(
      loc(prog, "uOrbit"),
      b.orbit,
      b.phase + (bornAt + delay) * b.speed,
      b.speed,
      age - delay,
    );
    gl.uniform4f(
      loc(prog, "uPlane"),
      Math.cos(b.inclination),
      Math.sin(b.inclination),
      Math.cos(b.ascendingNode),
      Math.sin(b.ascendingNode),
    );
    gl.uniform1f(loc(prog, "uRadius"), b.size);
    gl.uniform3fv(loc(prog, "uColorA"), b.colorA);
    gl.uniform3fv(loc(prog, "uColorB"), b.colorB);
    gl.uniform3fv(loc(prog, "uColorC"), b.colorC);
  };

  /** Planet bodies being stretched, cracked and eroded (opaque, depth-written). */
  const drawInfallBodies = (
    c: CollapsePrograms,
    cam: SolarCamera,
    bodies: SolarBody[],
    state: SolarRenderState,
    infall: InfallState,
  ) => {
    const { loc, infall: prog } = c;
    setCamera(c, prog, cam);
    gl.uniform3fv(loc(prog, "uDiskN"), diskNormal(cam));
    gl.uniform1f(loc(prog, "uTime"), state.time);
    gl.uniform1f(loc(prog, "uDark"), state.isDark ? 1 : 0);
    gl.uniform1f(loc(prog, "uFocused"), 0);

    const aPos = gl.getAttribLocation(prog, "aPos");
    gl.bindBuffer(gl.ARRAY_BUFFER, sphereVbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sphereIbo);
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);
    for (const b of bodies) {
      const s = infallStages(infall.age - infallDelay(b));
      if (s.u >= 1) {
        continue;
      }
      setOrbit(c, prog, b, infall);
      gl.uniform1f(loc(prog, "uSpin"), state.time * b.spinSpeed + b.seed);
      gl.uniform1f(loc(prog, "uTilt"), b.tilt);
      gl.uniform1f(loc(prog, "uSeed"), b.seed);
      gl.uniform1f(loc(prog, "uPlanetType"), b.kind);
      gl.uniform3fv(loc(prog, "uAtmoColor"), b.atmoColor);
      gl.uniform1f(loc(prog, "uAtmoStrength"), b.atmoStrength * (1 - s.heat));
      gl.uniform2f(loc(prog, "uShape"), s.stretch, s.thin);
      gl.uniform1f(loc(prog, "uHeat"), s.heat);
      gl.uniform1f(loc(prog, "uBroken"), s.broken);
      const front = (infall.shockRadius - b.orbit) / 0.2;
      gl.uniform1f(loc(prog, "uShock"), Math.exp(-front * front));
      gl.drawElements(
        gl.TRIANGLES,
        sphere.indices.length,
        gl.UNSIGNED_SHORT,
        0,
      );
    }
    gl.disableVertexAttribArray(aPos);
  };

  /** One side of the hole at a time: +1 behind it, -1 in front of it. */
  const drawDebris = (
    c: CollapsePrograms,
    cam: SolarCamera,
    bodies: SolarBody[],
    infall: InfallState,
    side: 1 | -1,
  ) => {
    const { loc, debris: prog } = c;
    setCamera(c, prog, cam);
    gl.uniform3fv(loc(prog, "uDiskN"), diskNormal(cam));
    gl.uniform1f(loc(prog, "uSide"), side);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(
      gl.SRC_ALPHA,
      gl.ONE_MINUS_SRC_ALPHA,
      gl.ONE,
      gl.ONE_MINUS_SRC_ALPHA,
    );

    const attrs = [
      gl.getAttribLocation(prog, "aCorner"),
      gl.getAttribLocation(prog, "aRndA"),
      gl.getAttribLocation(prog, "aRndB"),
    ];
    gl.bindBuffer(gl.ARRAY_BUFFER, c.debrisVbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, c.debrisIbo);
    attrs.forEach((a, i) => {
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(
        a,
        i === 0 ? 2 : 4,
        gl.FLOAT,
        false,
        DEBRIS_STRIDE * 4,
        i === 0 ? 0 : i === 1 ? 8 : 24,
      );
    });
    for (const b of bodies) {
      const { u } = infallStages(infall.age - infallDelay(b));
      if (u <= 0.05 || u >= 1.6) {
        continue;
      }
      setOrbit(c, prog, b, infall);
      gl.uniform1f(loc(prog, "uRinged"), b.ringed ? 1 : 0);
      gl.drawElements(gl.TRIANGLES, c.debrisIndexCount, gl.UNSIGNED_SHORT, 0);
    }
    attrs.forEach((a) => gl.disableVertexAttribArray(a));
  };

  const render = (
    cam: SolarCamera,
    bodies: SolarBody[],
    state: SolarRenderState,
  ) => {
    const darkFlag = state.isDark ? 1.0 : 0.0;
    const bhIntensity = state.blackHoleIntensity ?? 0;
    if (state.infall || bhIntensity > 0.005) {
      prepareCollapse();
    }
    const infall = collapse ? state.infall : undefined;

    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.BLEND);

    // 1. Milky Way cosmic dust veil (dark mode, skipped on low tier to save full-screen fill rate)
    if (state.isDark && profile.enableNebula) {
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(nebulaProg);
      gl.uniform4f(
        locs.nebula.uCamTrig,
        cam.cosY,
        cam.sinY,
        cam.cosP,
        cam.sinP,
      );
      gl.uniform1f(locs.nebula.uDark, darkFlag);
      gl.uniform1f(locs.nebula.uAspect, cam.width / Math.max(1, cam.height));

      gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
      gl.enableVertexAttribArray(locs.nebula.aQuad);
      gl.vertexAttribPointer(locs.nebula.aQuad, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disableVertexAttribArray(locs.nebula.aQuad);
    }

    // 2. Spectral Starfield (background, no depth write)
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.blendFunc(gl.SRC_ALPHA, state.isDark ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    bindPointCloud(starCloud, cam, state.time, 0.0, state.isDark ? 0.92 : 0.34);

    const asteroidPull = state.asteroidPull ?? 0;
    const sunDecay = state.sunDecay ?? 0;

    // 3. Asteroid Belt dust (fades as Gargantua devours the belt)
    if (asteroidPull < 0.92) {
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      bindPointCloud(
        asteroidCloud,
        cam,
        state.time,
        0.025 + asteroidPull * 0.2,
        (state.isDark ? 0.52 : 0.36) * (1 - asteroidPull),
      );
    }

    // 4. Opaque 3D Spheres: Sun Photosphere + All Planets + Natural Moons
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    // --- 4a. Sun Photosphere (hidden once collapsed into Gargantua) ---
    if (state.sunRadius > 0.004) {
      gl.useProgram(sunProg);
      gl.uniform4f(locs.sun.uCamTrig, cam.cosY, cam.sinY, cam.cosP, cam.sinP);
      gl.uniform4f(
        locs.sun.uProjInfo,
        cam.camDist,
        cam.F,
        cam.width,
        cam.height,
      );
      gl.uniform1f(locs.sun.uCy, cam.cy);
      gl.uniform1f(locs.sun.uRadius, state.sunRadius);
      gl.uniform1f(locs.sun.uTime, state.time);
      gl.uniform1f(locs.sun.uDark, darkFlag);
      gl.uniform1f(locs.sun.uDecay, sunDecay);

      gl.bindBuffer(gl.ARRAY_BUFFER, sphereVbo);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sphereIbo);
      gl.enableVertexAttribArray(locs.sun.aPos);
      gl.vertexAttribPointer(locs.sun.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.drawElements(
        gl.TRIANGLES,
        sphere.indices.length,
        gl.UNSIGNED_SHORT,
        0,
      );
      gl.disableVertexAttribArray(locs.sun.aPos);
    }

    // --- 4b. Planets & Moons ---
    gl.useProgram(planetProg);
    gl.uniform4f(locs.planet.uCamTrig, cam.cosY, cam.sinY, cam.cosP, cam.sinP);
    gl.uniform4f(
      locs.planet.uProjInfo,
      cam.camDist,
      cam.F,
      cam.width,
      cam.height,
    );
    gl.uniform1f(locs.planet.uCy, cam.cy);
    gl.uniform1f(locs.planet.uTime, state.time);
    gl.uniform1f(locs.planet.uDark, darkFlag);

    gl.bindBuffer(gl.ARRAY_BUFFER, sphereVbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sphereIbo);
    gl.enableVertexAttribArray(locs.planet.aPos);
    gl.vertexAttribPointer(locs.planet.aPos, 3, gl.FLOAT, false, 0, 0);

    const bodyPositions: Vec3[] = [];
    const bodyScales: number[] = [];
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      const override = state.bodyOverrides?.get(b.name);
      const pos = override ? override.pos : getBodyPosition(b, state.time);
      const scale = override ? override.scale : 1;
      bodyPositions.push(pos);
      bodyScales.push(scale);

      // While falling in, only the moon is drawn here; the planet itself needs
      // the tidal program below.
      const loose = infall
        ? infallStages(infall.age - infallDelay(b)).loose
        : 0;
      if (scale <= 0.005 || loose >= 1) {
        continue;
      }

      const scaledR = b.size * scale;
      const isFocused = state.focusedName === b.name;
      gl.uniform3f(locs.planet.uPlanetCenter, pos[0], pos[1], pos[2]);
      gl.uniform1f(locs.planet.uRadius, scaledR);
      gl.uniform1f(locs.planet.uSpin, state.time * b.spinSpeed + b.seed);
      gl.uniform1f(locs.planet.uTilt, b.tilt);
      gl.uniform1f(locs.planet.uSeed, b.seed);
      gl.uniform1f(locs.planet.uPlanetType, b.kind);
      gl.uniform3f(locs.planet.uColorA, b.colorA[0], b.colorA[1], b.colorA[2]);
      gl.uniform3f(locs.planet.uColorB, b.colorB[0], b.colorB[1], b.colorB[2]);
      gl.uniform3f(locs.planet.uColorC, b.colorC[0], b.colorC[1], b.colorC[2]);
      gl.uniform3f(
        locs.planet.uAtmoColor,
        b.atmoColor[0],
        b.atmoColor[1],
        b.atmoColor[2],
      );
      gl.uniform1f(locs.planet.uAtmoStrength, b.atmoStrength);
      gl.uniform1f(locs.planet.uFocused, isFocused ? state.focusGlow : 0.0);

      if (!infall) {
        gl.drawElements(
          gl.TRIANGLES,
          sphere.indices.length,
          gl.UNSIGNED_SHORT,
          0,
        );
      }

      // Orbiting natural moon
      if (b.moon) {
        const ma = b.moon.phase + state.time * b.moon.speed;
        const mr = scaledR * b.moon.orbitRadius * (1 + loose * 0.9);
        const mx = pos[0] + Math.cos(ma) * mr;
        const my = pos[1] + Math.sin(ma) * mr * Math.sin(b.moon.inclination);
        const mz = pos[2] + Math.sin(ma) * mr * Math.cos(b.moon.inclination);

        gl.uniform3f(locs.planet.uPlanetCenter, mx, my, mz);
        gl.uniform1f(
          locs.planet.uRadius,
          scaledR * b.moon.radius * (1 - loose),
        );
        gl.uniform1f(locs.planet.uSpin, ma);
        gl.uniform1f(locs.planet.uTilt, 0.1);
        gl.uniform1f(locs.planet.uSeed, b.seed + 7.7);
        gl.uniform1f(locs.planet.uPlanetType, 0);
        gl.uniform3f(locs.planet.uColorA, 0.42, 0.42, 0.44);
        gl.uniform3f(locs.planet.uColorB, 0.68, 0.67, 0.65);
        gl.uniform3f(locs.planet.uColorC, 0.84, 0.83, 0.8);
        gl.uniform3f(locs.planet.uAtmoColor, 0.8, 0.82, 0.86);
        gl.uniform1f(locs.planet.uAtmoStrength, 0.08);
        gl.uniform1f(locs.planet.uFocused, 0.0);

        gl.drawElements(
          gl.TRIANGLES,
          sphere.indices.length,
          gl.UNSIGNED_SHORT,
          0,
        );
      }
    }
    gl.disableVertexAttribArray(locs.planet.aPos);
    if (collapse && infall) {
      drawInfallBodies(collapse, cam, bodies, state, infall);
    }

    // --- 4c. 3D Tumbling Rocky Asteroid Belt (spirals inward when Gargantua pulls) ---
    if (asteroidPull < 0.98) {
      gl.useProgram(asteroidProg);
      gl.uniform4f(
        locs.asteroid.uCamTrig,
        cam.cosY,
        cam.sinY,
        cam.cosP,
        cam.sinP,
      );
      gl.uniform4f(
        locs.asteroid.uProjInfo,
        cam.camDist,
        cam.F,
        cam.width,
        cam.height,
      );
      gl.uniform1f(locs.asteroid.uCy, cam.cy);
      gl.uniform1f(locs.asteroid.uTime, state.time);
      gl.uniform4f(
        locs.asteroid.uBeltPlane,
        beltCosI,
        beltSinI,
        beltCosO,
        beltSinO,
      );
      gl.uniform1f(locs.asteroid.uPull, asteroidPull);
      gl.uniform1f(locs.asteroid.uDark, darkFlag);

      gl.bindBuffer(gl.ARRAY_BUFFER, astLocalPosVbo);
      gl.enableVertexAttribArray(locs.asteroid.aLocalPos);
      gl.vertexAttribPointer(locs.asteroid.aLocalPos, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, astNormalVbo);
      gl.enableVertexAttribArray(locs.asteroid.aNormal);
      gl.vertexAttribPointer(locs.asteroid.aNormal, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, astOrbitVbo);
      gl.enableVertexAttribArray(locs.asteroid.aOrbitParams);
      gl.vertexAttribPointer(
        locs.asteroid.aOrbitParams,
        4,
        gl.FLOAT,
        false,
        0,
        0,
      );

      gl.bindBuffer(gl.ARRAY_BUFFER, astSpinVbo);
      gl.enableVertexAttribArray(locs.asteroid.aSpinParams);
      gl.vertexAttribPointer(
        locs.asteroid.aSpinParams,
        3,
        gl.FLOAT,
        false,
        0,
        0,
      );

      gl.bindBuffer(gl.ARRAY_BUFFER, astColorVbo);
      gl.enableVertexAttribArray(locs.asteroid.aColor);
      gl.vertexAttribPointer(locs.asteroid.aColor, 3, gl.FLOAT, false, 0, 0);

      gl.drawArrays(gl.TRIANGLES, 0, asteroidMesh.vertexCount);

      gl.disableVertexAttribArray(locs.asteroid.aLocalPos);
      gl.disableVertexAttribArray(locs.asteroid.aNormal);
      gl.disableVertexAttribArray(locs.asteroid.aOrbitParams);
      gl.disableVertexAttribArray(locs.asteroid.aSpinParams);
      gl.disableVertexAttribArray(locs.asteroid.aColor);
    }

    // 5. Translucent Planetary Rings (depth tested against planets, no depth write)
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    gl.useProgram(ringProg);
    gl.uniform4f(locs.ring.uCamTrig, cam.cosY, cam.sinY, cam.cosP, cam.sinP);
    gl.uniform4f(
      locs.ring.uProjInfo,
      cam.camDist,
      cam.F,
      cam.width,
      cam.height,
    );
    gl.uniform1f(locs.ring.uCy, cam.cy);
    gl.uniform1f(locs.ring.uDark, darkFlag);

    gl.bindBuffer(gl.ARRAY_BUFFER, ringPosVbo);
    gl.enableVertexAttribArray(locs.ring.aPos);
    gl.vertexAttribPointer(locs.ring.aPos, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, ringTVbo);
    gl.enableVertexAttribArray(locs.ring.aRingT);
    gl.vertexAttribPointer(locs.ring.aRingT, 1, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ringIbo);

    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      const scale = bodyScales[i];
      const loose = infall
        ? infallStages(infall.age - infallDelay(b)).loose
        : 0;
      if (!b.ringed || scale <= 0.005 || loose >= 1) {
        continue;
      }
      const pos = bodyPositions[i];
      const isFocused = state.focusedName === b.name;
      gl.uniform3f(locs.ring.uPlanetCenter, pos[0], pos[1], pos[2]);
      gl.uniform1f(
        locs.ring.uPlanetRadius,
        b.size * scale * (1 + loose * 0.55),
      );
      gl.uniform1f(locs.ring.uFade, 1 - loose);
      gl.uniform1f(locs.ring.uTilt, b.tilt);
      gl.uniform3f(
        locs.ring.uRingColorA,
        b.ringColorA[0],
        b.ringColorA[1],
        b.ringColorA[2],
      );
      gl.uniform3f(
        locs.ring.uRingColorB,
        b.ringColorB[0],
        b.ringColorB[1],
        b.ringColorB[2],
      );
      gl.uniform1f(locs.ring.uFocused, isFocused ? state.focusGlow : 0.0);

      gl.drawElements(gl.TRIANGLES, ring.indices.length, gl.UNSIGNED_SHORT, 0);
    }

    gl.disableVertexAttribArray(locs.ring.aPos);
    gl.disableVertexAttribArray(locs.ring.aRingT);

    // 6. Volumetric Solar Corona & Radiating Halo (only while Sun is alive)
    if (state.sunRadius > 0.004) {
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(
        gl.SRC_ALPHA,
        state.isDark ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA,
      );

      const coronaSize = state.sunRadius * 4.4;
      gl.useProgram(coronaProg);
      gl.uniform4f(
        locs.corona.uCamTrig,
        cam.cosY,
        cam.sinY,
        cam.cosP,
        cam.sinP,
      );
      gl.uniform4f(
        locs.corona.uProjInfo,
        cam.camDist,
        cam.F,
        cam.width,
        cam.height,
      );
      gl.uniform1f(locs.corona.uCy, cam.cy);
      gl.uniform1f(locs.corona.uSize, coronaSize);
      gl.uniform1f(locs.corona.uTime, state.time);
      gl.uniform1f(locs.corona.uDark, darkFlag);
      gl.uniform1f(locs.corona.uSunRatio, state.sunRadius / coronaSize);

      gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
      gl.enableVertexAttribArray(locs.corona.aQuad);
      gl.vertexAttribPointer(locs.corona.aQuad, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disableVertexAttribArray(locs.corona.aQuad);
    }

    // 7. Gargantua (Interstellar) — Real-Time Schwarzschild Geodesic Black Hole
    if (collapse && infall) {
      drawDebris(collapse, cam, bodies, infall, 1);
    }
    if (collapse && bhIntensity > 0.005) {
      const { blackHole: prog, loc } = collapse;
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      const bhSize = state.blackHoleSize ?? 0.76;
      // Camera slightly above the equatorial plane (~5.5 deg) so the dark upper sphere is clearly exposed!
      const tiltAngle = 0.098 + (cam.sinP - 0.65) * 0.03;

      setCamera(collapse, prog, cam);
      gl.uniform1f(loc(prog, "uSize"), bhSize);
      gl.uniform1f(loc(prog, "uTime"), state.time);
      gl.uniform1f(loc(prog, "uIntensity"), bhIntensity);
      gl.uniform1f(loc(prog, "uTiltAngle"), tiltAngle);

      const aQuad = gl.getAttribLocation(prog, "aQuad");
      gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
      gl.enableVertexAttribArray(aQuad);
      gl.vertexAttribPointer(aQuad, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disableVertexAttribArray(aQuad);
    }
    if (collapse && infall) {
      drawDebris(collapse, cam, bodies, infall, -1);
    }

    gl.depthMask(true);
  };

  const dispose = () => {
    [
      sunProg,
      coronaProg,
      planetProg,
      ringProg,
      pointsProg,
      nebulaProg,
      asteroidProg,
      collapse?.blackHole,
      collapse?.infall,
      collapse?.debris,
    ].forEach((p) => {
      if (p) {
        gl.deleteProgram(p);
      }
    });
    [
      sphereVbo,
      sphereIbo,
      ringPosVbo,
      ringTVbo,
      ringIbo,
      quadVbo,
      starCloud.pos,
      starCloud.col,
      starCloud.size,
      starCloud.phase,
      asteroidCloud.pos,
      asteroidCloud.col,
      asteroidCloud.size,
      asteroidCloud.phase,
      astLocalPosVbo,
      astNormalVbo,
      astOrbitVbo,
      astSpinVbo,
      astColorVbo,
      collapse?.debrisVbo,
      collapse?.debrisIbo,
    ].forEach((b) => {
      if (b) {
        gl.deleteBuffer(b);
      }
    });
  };

  return { profile, resize, prepareCollapse, render, dispose };
};
