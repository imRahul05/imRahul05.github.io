import { onThemeChange } from "@/lib/theme";
import type React from "react";
import { useEffect, useRef } from "react";
import { DATA } from "../../data/data";
import {
  notifyCollapseMode,
  notifyOrreryCollision,
  ORRERY_COLLAPSE_EVENT,
  ORRERY_FOCUS_EVENT,
  orreryState,
  requestApplyDarkMode,
} from "./orreryState";
import {
  buildSolarBodies,
  createSolarWebGLRenderer,
  getBodyPosition,
} from "./solarScene";
import type {
  BodyOverride,
  InfallState,
  SolarCamera,
  Vec3,
} from "./solarScene";
import {
  FALL_SECONDS,
  diskNormal,
  infallDelay,
  infallDuration,
  infallPosition,
} from "./planetInfall";
import { afterLoadIdle } from "@/lib/idle";

/**
 * Realistic 3D Solar System Orrery:
 * - WebGL canvas renders a procedural 3D boiling-plasma Sun with volumetric
 *   corona, Milky Way backdrop, spectral starfield, asteroid belt, and 14
 *   distinct sun-lit 3D planets (terrestrial, Venusian, Martian, banded gas
 *   giants, ringed Saturnians with real planet shadows, ice giants, and moons).
 * - Synchronized 2D overlay canvas draws inclined orbital paths, ecliptic
 *   protractor ticks, CAD leader annotations, focus reticle, and XYZ gizmo.
 *
 * Perf: DPR capped, rAF paused when hidden, single static frame when reduced
 * motion is preferred, graceful 2D fallback if WebGL is unavailable.
 */

type Vec4 = [number, number, number, number];
type RGB = [number, number, number];

const TAU = Math.PI * 2;
const SUN_RADIUS = 0.2;

const parseColor = (value: string, fallback: RGB): RGB => {
  const v = value.trim();
  if (/^#([0-9a-f]{3}){1,2}$/i.test(v)) {
    const hex =
      v.length === 4
        ? v
            .slice(1)
            .split("")
            .map((c) => c + c)
            .join("")
        : v.slice(1);
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ];
  }
  const m = v.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const [r, g, b] = m[1].split(",").map((n) => parseFloat(n));
    return [r, g, b];
  }
  return fallback;
};

const rgba = (c: RGB, a: number) =>
  `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, Math.min(1, a)).toFixed(3)})`;

interface OrreryCanvasProps {
  className?: string;
  interactive?: boolean;
}

export const OrreryCanvas: React.FC<OrreryCanvasProps> = ({
  className,
  interactive = false,
}) => {
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hudCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const interactiveRef = useRef<boolean>(interactive);

  useEffect(() => {
    interactiveRef.current = interactive;
  }, [interactive]);

  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    const hudCanvas = hudCanvasRef.current;
    if (!glCanvas || !hudCanvas) {
      return;
    }
    const ctx = hudCanvas.getContext("2d");
    if (!ctx) {
      return;
    }

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const initialMobile = window.innerWidth < 768;

    const bodies = buildSolarBodies(DATA.skills);
    const infallEnd = infallDuration(bodies);
    const glRenderer = createSolarWebGLRenderer(glCanvas, initialMobile);
    orreryState.canCollapse = glRenderer !== null;

    let width = 0;
    let height = 0;
    let hudDpr = 1;
    let glDpr = 1;
    let renderScale = 1;
    let hudDirty = true;
    let fg: RGB = [10, 10, 10];
    let bg: RGB = [248, 248, 248];
    let accent: RGB = [0, 107, 255];
    let isDark = false;
    let currentFont = "";

    const readTheme = () => {
      const cs = getComputedStyle(document.documentElement);
      fg = parseColor(cs.getPropertyValue("--foreground"), fg);
      bg = parseColor(cs.getPropertyValue("--background"), bg);
      accent = parseColor(cs.getPropertyValue("--accent"), accent);
      isDark = document.documentElement.classList.contains("dark");
    };

    const resizeWebGL = () => {
      const maxDpr = glRenderer?.profile.maxDpr ?? (width < 768 ? 1 : 1.5);
      glDpr = Math.max(
        0.5,
        Math.min(window.devicePixelRatio || 1, maxDpr) * renderScale,
      );
      glRenderer?.resize(width, height, glDpr);
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      hudDpr = Math.min(window.devicePixelRatio || 1, width < 768 ? 1 : 1.5);

      hudCanvas.width = Math.round(width * hudDpr);
      hudCanvas.height = Math.round(height * hudDpr);
      hudCanvas.style.width = `${width}px`;
      hudCanvas.style.height = `${height}px`;
      currentFont = "";
      hudDirty = true;

      resizeWebGL();
    };

    // Pointer (smoothed), interactive orbit/zoom, planet drag & collision destruction
    let pointerX = 0;
    let pointerY = 0;
    let smoothX = 0;
    let smoothY = 0;
    let focused: string | null = null;
    let focusGlow = 0;

    let isDraggingCamera = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let targetUserYaw = 0;
    let targetUserPitch = 0;
    let targetUserZoom = 0;
    let userYaw = 0;
    let userPitch = 0;
    let userZoom = 0;

    interface DisplacedPlanet {
      pos: Vec3;
      vel: Vec3;
      releasedAt: number | null;
    }

    interface DebrisShard {
      pos: Vec3;
      vel: Vec3;
      size: number;
      color: RGB;
      heat: number;
      maxLife: number;
    }

    interface CollisionExplosion {
      center: Vec3;
      startTime: number;
      maxRadius: number;
      tilt: number;
      colorA: RGB;
      colorB: RGB;
      shards: DebrisShard[];
      supernova: boolean;
    }

    const displaced = new Map<string, DisplacedPlanet>();
    const destroyed = new Map<string, number>(); // name -> destroyedAt (seconds)
    /** Planets that have already sent their break-up tremor to the camera */
    const brokenUp = new Set<string>();
    const explosions: CollisionExplosion[] = [];
    const bodyOverrides = new Map<string, BodyOverride>();
    let draggedPlanet: string | null = null;
    let hoveredPlanet: string | null = null;
    let hasDraggedPlanet = false;
    let currentTimeSec = 0;
    let cameraShake = 0;

    // Stellar Collapse -> Gargantua Black Hole sequence state
    let collapseStartTime: number | null = null;
    let supernovaFired = false;
    let darkModeTriggered = false;
    let infallDone = false;

    const applyDarkModeFromBlackHole = () => {
      const root = document.documentElement;
      root.setAttribute("data-theme", "dark");
      root.classList.add("dark");
      try {
        localStorage.setItem("theme", "dark");
      } catch {
        // Ignore storage restrictions
      }
      requestApplyDarkMode();
      readTheme();
    };

    const onCollapseCommand = (e: Event) => {
      const cmd = (e as CustomEvent<"collapse" | "restore">).detail;
      if (cmd === "collapse") {
        if (collapseStartTime === null) {
          collapseStartTime = currentTimeSec;
          supernovaFired = false;
          darkModeTriggered = false;
          brokenUp.clear();
          glRenderer?.prepareCollapse();
          displaced.clear();
          draggedPlanet = null;
          notifyCollapseMode("collapsing");
        }
      } else {
        collapseStartTime = null;
        supernovaFired = false;
        darkModeTriggered = false;
        brokenUp.clear();
        destroyed.clear();
        displaced.clear();
        draggedPlanet = null;
        notifyCollapseMode("normal");
      }
      if (reduceMotion) {
        requestDraw();
      }
    };

    const getEffectiveBodyPos = (
      body: (typeof bodies)[number],
      t: number,
    ): Vec3 => {
      const disp = displaced.get(body.name);
      return disp ? disp.pos : getBodyPosition(body, t);
    };

    const getBodyScale = (name: string, t: number): number => {
      const dAt = destroyed.get(name);
      if (dAt === undefined) {
        return 1;
      }
      const elapsed = t - dAt;
      if (elapsed < 4.2) {
        return 0;
      }
      if (elapsed < 5.4) {
        const u = (elapsed - 4.2) / 1.2;
        return u * u * (3 - 2 * u);
      }
      destroyed.delete(name);
      return 1;
    };

    /** Intersect screen pointer ray with the ecliptic plane (y = 0) in 3D world space. */
    const unprojectToEcliptic = (sx: number, sy: number): Vec3 => {
      const rx = (sx - cx) / Math.max(1, F);
      const ry = (cy - sy) / Math.max(1, F);
      const denom = sinP - ry * cosP;
      const safeDenom = denom < 0.14 ? 0.14 : denom;
      const zc = Math.max(0.6, Math.min(7.5, (camDist * sinP) / safeDenom));
      const x1 = rx * zc;
      const z1 = ry * zc * sinP + (zc - camDist) * cosP;
      let wx = x1 * cosY + z1 * sinY;
      let wz = -x1 * sinY + z1 * cosY;
      const dist = Math.hypot(wx, wz);
      if (dist > 2.35) {
        const k = 2.35 / dist;
        wx *= k;
        wz *= k;
      }
      return [wx, 0, wz];
    };

    const pickPlanetAt = (sx: number, sy: number): string | null => {
      let bestName: string | null = null;
      let bestZ = Infinity;
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        if (getBodyScale(b.name, currentTimeSec) < 0.5) {
          continue;
        }
        const wp = getEffectiveBodyPos(b, currentTimeSec);
        const p = project(wp[0], wp[1], wp[2]);
        const hitR = Math.max(20, b.size * p[3] * 1.45);
        const d = Math.hypot(sx - p[0], sy - p[1]);
        if (d <= hitR && p[2] < bestZ) {
          bestZ = p[2];
          bestName = b.name;
        }
      }
      return bestName;
    };

    const spawnExplosion = (
      center: Vec3,
      scale: number,
      colA: RGB,
      colB: RGB,
      t: number,
      supernova = false,
    ) => {
      const shards: DebrisShard[] = [];
      const shardCount =
        glRenderer?.profile.tier === "low" || width < 768 ? 45 : 95;
      for (let i = 0; i < shardCount; i++) {
        const u = Math.random() * 2 - 1;
        const th = Math.random() * TAU;
        const s = Math.sqrt(1 - u * u);
        const speed = (0.12 + Math.pow(Math.random(), 1.4) * 0.65) * scale;
        const dirX = s * Math.cos(th);
        const dirY = u * 0.72;
        const dirZ = s * Math.sin(th);
        const isHot = Math.random() > 0.32;
        shards.push({
          pos: [
            center[0] + dirX * 0.015,
            center[1] + dirY * 0.015,
            center[2] + dirZ * 0.015,
          ],
          vel: [dirX * speed, dirY * speed, dirZ * speed],
          size: (0.8 + Math.pow(Math.random(), 1.8) * 3.8) * Math.sqrt(scale),
          color: Math.random() > 0.5 ? colA : colB,
          heat: isHot ? 0.75 + Math.random() * 0.25 : 0.2 + Math.random() * 0.3,
          // The supernova's sparks burn out before the hole is fully visible
          maxLife: supernova
            ? 0.5 + Math.random() * 0.75
            : 2.2 + Math.random() * 2.4,
        });
      }
      explosions.push({
        center: [center[0], center[1], center[2]],
        startTime: t,
        maxRadius: 0.28 * scale,
        tilt: (Math.random() - 0.5) * 0.7,
        colorA: colA,
        colorB: colB,
        shards,
        supernova,
      });
      cameraShake = Math.min(1.2, cameraShake + 0.85 * scale);
      if (!supernova) {
        notifyOrreryCollision();
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!interactiveRef.current) {
        return;
      }
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest("button, a, [role='dialog']")) {
        return;
      }

      const hit = pickPlanetAt(e.clientX, e.clientY);
      if (hit) {
        const body = bodies.find((b) => b.name === hit);
        if (body) {
          const curPos = getEffectiveBodyPos(body, currentTimeSec);
          draggedPlanet = hit;
          hasDraggedPlanet = true;
          displaced.set(hit, {
            pos: [curPos[0], curPos[1], curPos[2]],
            vel: [0, 0, 0],
            releasedAt: null,
          });
          isDraggingCamera = false;
          return;
        }
      }

      isDraggingCamera = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
    };

    const onPointerUp = () => {
      isDraggingCamera = false;
      if (draggedPlanet) {
        const disp = displaced.get(draggedPlanet);
        if (disp) {
          disp.releasedAt = currentTimeSec;
        }
        draggedPlanet = null;
      }
    };

    const onPointer = (e: PointerEvent) => {
      pointerX = (e.clientX / Math.max(1, width)) * 2 - 1;
      pointerY = (e.clientY / Math.max(1, height)) * 2 - 1;

      if (draggedPlanet && interactiveRef.current) {
        const disp = displaced.get(draggedPlanet);
        if (disp) {
          const next = unprojectToEcliptic(e.clientX, e.clientY);
          const vx = (next[0] - disp.pos[0]) * 18;
          const vz = (next[2] - disp.pos[2]) * 18;
          // Clamp fling speed so collisions don't tunnel
          const spd = Math.hypot(vx, vz);
          const maxSpd = 2.6;
          const k = spd > maxSpd ? maxSpd / spd : 1;
          disp.vel = [vx * k, 0, vz * k];
          disp.pos = next;
        }
      } else if (isDraggingCamera && interactiveRef.current) {
        const dx = e.clientX - dragStartX;
        const dy = e.clientY - dragStartY;
        dragStartX = e.clientX;
        dragStartY = e.clientY;
        targetUserYaw -= dx * 0.006;
        targetUserPitch = Math.max(
          -0.78,
          Math.min(0.65, targetUserPitch + dy * 0.005),
        );
      } else if (interactiveRef.current) {
        hoveredPlanet = pickPlanetAt(e.clientX, e.clientY);
      } else {
        hoveredPlanet = null;
      }

      if (reduceMotion) {
        requestDraw();
      }
    };

    // Pinch-to-zoom state for mobile Solar View
    let pinchStartDist = 0;
    const onTouchStart = (e: TouchEvent) => {
      if (!interactiveRef.current || e.touches.length !== 2) {
        return;
      }
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDist = Math.hypot(dx, dy);
      isDraggingCamera = false;
      draggedPlanet = null;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (
        !interactiveRef.current ||
        e.touches.length !== 2 ||
        !pinchStartDist
      ) {
        return;
      }
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const delta = pinchStartDist - dist;
      pinchStartDist = dist;
      targetUserZoom = Math.max(
        -1.6,
        Math.min(1.65, targetUserZoom + delta * 0.008),
      );
      if (reduceMotion) {
        requestDraw();
      }
    };

    const onTouchEnd = () => {
      pinchStartDist = 0;
    };

    const onWheel = (e: WheelEvent) => {
      if (!interactiveRef.current) {
        return;
      }
      e.preventDefault();
      targetUserZoom = Math.max(
        -1.6,
        Math.min(1.65, targetUserZoom + e.deltaY * 0.0022),
      );
      if (reduceMotion) {
        requestDraw();
      }
    };

    const onFocus = (e: Event) => {
      const detail = (e as CustomEvent<string | null>).detail;
      focused = detail;
      orreryState.focused = detail;
      if (reduceMotion) {
        requestDraw();
      }
    };

    // Camera state
    let yaw = 0;
    let yawBias = 0;
    let pitch = 0;
    let camDist = 3.1;
    let F = 1;
    let cx = 0;
    let cy = 0;
    let cosY = 1;
    let sinY = 0;
    let cosP = 1;
    let sinP = 0;

    let maxScroll = 1;
    let progress = 0;
    const measureScroll = () => {
      maxScroll = Math.max(
        1,
        document.documentElement.scrollHeight - window.innerHeight,
      );
      progress = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    };

    const setCamera = (t: number): SolarCamera => {
      smoothX += (pointerX - smoothX) * 0.04;
      smoothY += (pointerY - smoothY) * 0.04;

      if (!interactiveRef.current) {
        isDraggingCamera = false;
        draggedPlanet = null;
        hoveredPlanet = null;
        targetUserYaw *= 0.92;
        targetUserPitch *= 0.92;
        targetUserZoom *= 0.92;
      }
      userYaw += (targetUserYaw - userYaw) * 0.1;
      userPitch += (targetUserPitch - userPitch) * 0.1;
      userZoom += (targetUserZoom - userZoom) * 0.1;

      const baseYaw = t * 0.032 + smoothX * 0.22 + progress * 1.55 + userYaw;
      const target = focused ? bodies.find((b) => b.name === focused) : null;
      if (target) {
        const pos = getBodyPosition(target, t);
        const angle = Math.atan2(pos[2], pos[0]);
        const current = baseYaw + yawBias;
        const k = Math.round((current + angle) / Math.PI);
        const desired = k * Math.PI - angle;
        yawBias += (desired - baseYaw - yawBias) * (reduceMotion ? 1 : 0.06);
      }
      yaw = baseYaw + yawBias;
      // Slightly angled 3D perspective looking down across the ecliptic plane
      pitch = Math.max(
        0.12,
        Math.min(1.48, 0.88 - smoothY * 0.12 - progress * 0.38 + userPitch),
      );
      camDist = Math.max(
        1.45,
        Math.min(4.8, 3.15 - progress * 0.45 + userZoom),
      );

      cosY = Math.cos(yaw);
      sinY = Math.sin(yaw);
      cosP = Math.cos(pitch);
      sinP = Math.sin(pitch);

      // Subtle damped camera tremor on planetary collision
      cameraShake *= 0.88;
      const shakePx = cameraShake > 0.01 ? cameraShake * 9 : 0;
      const shakeX = shakePx * Math.sin(t * 68) * Math.cos(t * 41);
      const shakeY = shakePx * Math.cos(t * 59) * Math.sin(t * 37);

      cx = width / 2 + shakeX;
      cy = height * (width < 768 ? 0.42 : 0.5) + shakeY;
      F =
        width < 768
          ? Math.max(width * 1.7, height * 0.9)
          : Math.max(width * 1.32, height * 1.4);

      orreryState.yaw = yaw;
      orreryState.pitch = pitch;

      return {
        cosY,
        sinY,
        cosP,
        sinP,
        camDist,
        F,
        width,
        height,
        cy,
        dpr: glDpr,
      };
    };

    const project = (x: number, y: number, z: number): Vec4 => {
      const x1 = x * cosY - z * sinY;
      const z1 = x * sinY + z * cosY;
      const y2 = y * cosP + z1 * sinP;
      const z2 = -y * sinP + z1 * cosP;
      const zc = Math.max(0.2, z2 + camDist);
      const s = F / zc;
      return [cx + x1 * s, cy - y2 * s, zc, s];
    };

    const depthAlpha = (z: number) =>
      Math.max(0.25, Math.min(1, 1.35 - (z - camDist) * 0.55));

    const setFont = (f: string) => {
      if (f !== currentFont) {
        ctx.font = f;
        currentFont = f;
      }
    };

    const monoFont = (px: number, weight = 500) =>
      `${weight} ${px}px "Geist Mono", ui-monospace, SFMono-Regular, Menlo, monospace`;

    // Graceful 2D fallback renderer if WebGL context is unavailable
    const drawFallback2D = (t: number) => {
      const sunCenter = project(0, 0, 0);
      const sunPx = SUN_RADIUS * sunCenter[3];
      const coronaR = sunPx * 3.8;

      const corona = ctx.createRadialGradient(
        sunCenter[0],
        sunCenter[1],
        sunPx * 0.5,
        sunCenter[0],
        sunCenter[1],
        coronaR,
      );
      corona.addColorStop(0, "rgba(255, 224, 130, 0.85)");
      corona.addColorStop(0.28, "rgba(255, 140, 32, 0.42)");
      corona.addColorStop(0.65, "rgba(220, 70, 10, 0.12)");
      corona.addColorStop(1, "rgba(220, 70, 10, 0)");
      ctx.fillStyle = corona;
      ctx.beginPath();
      ctx.arc(sunCenter[0], sunCenter[1], coronaR, 0, TAU);
      ctx.fill();

      const disc = ctx.createRadialGradient(
        sunCenter[0] - sunPx * 0.12,
        sunCenter[1] - sunPx * 0.12,
        sunPx * 0.08,
        sunCenter[0],
        sunCenter[1],
        sunPx,
      );
      disc.addColorStop(0, "#fffbe8");
      disc.addColorStop(0.55, "#ffae24");
      disc.addColorStop(0.88, "#e64a08");
      disc.addColorStop(1, "#a82400");
      ctx.fillStyle = disc;
      ctx.beginPath();
      ctx.arc(sunCenter[0], sunCenter[1], sunPx, 0, TAU);
      ctx.fill();

      bodies.forEach((b) => {
        const wp = getBodyPosition(b, t);
        const p = project(wp[0], wp[1], wp[2]);
        const r = Math.max(3, b.size * p[3]);
        const toSunX = sunCenter[0] - p[0];
        const toSunY = sunCenter[1] - p[1];
        const len = Math.max(1, Math.hypot(toSunX, toSunY));
        const gx = p[0] + (toSunX / len) * r * 0.42;
        const gy = p[1] + (toSunY / len) * r * 0.42;
        const g = ctx.createRadialGradient(gx, gy, r * 0.1, p[0], p[1], r);
        g.addColorStop(
          0,
          `rgb(${Math.round(b.colorC[0] * 255)},${Math.round(b.colorC[1] * 255)},${Math.round(b.colorC[2] * 255)})`,
        );
        g.addColorStop(
          0.6,
          `rgb(${Math.round(b.colorB[0] * 255)},${Math.round(b.colorB[1] * 255)},${Math.round(b.colorB[2] * 255)})`,
        );
        g.addColorStop(
          1,
          `rgb(${Math.round(b.colorA[0] * 80)},${Math.round(b.colorA[1] * 80)},${Math.round(b.colorA[2] * 80)})`,
        );
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p[0], p[1], r, 0, TAU);
        ctx.fill();
      });
    };

    let last = performance.now();
    let frames = 0;
    let fpsClock = last;
    let start = last;
    let rafId: number | null = null;

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      const t = reduceMotion ? 18 : (now - start) / 1000;
      currentTimeSec = t;

      // ---- Step displaced/flung planets & detect collisions -----------
      for (const [name, disp] of displaced.entries()) {
        if (destroyed.has(name)) {
          displaced.delete(name);
          continue;
        }
        if (disp.releasedAt !== null) {
          const sinceRelease = t - disp.releasedAt;
          if (sinceRelease < 2.2) {
            // Free-flight fling momentum with gentle drag
            disp.pos[0] += disp.vel[0] * dt;
            disp.pos[1] += disp.vel[1] * dt;
            disp.pos[2] += disp.vel[2] * dt;
            disp.vel[0] *= 0.985;
            disp.vel[1] *= 0.985;
            disp.vel[2] *= 0.985;
          } else {
            // Smoothly return to home orbit if no collision occurred
            const body = bodies.find((b) => b.name === name);
            if (body) {
              const home = getBodyPosition(body, t);
              const pull = Math.min(1, dt * 3.2);
              disp.pos[0] += (home[0] - disp.pos[0]) * pull;
              disp.pos[1] += (home[1] - disp.pos[1]) * pull;
              disp.pos[2] += (home[2] - disp.pos[2]) * pull;
              if (
                Math.hypot(
                  home[0] - disp.pos[0],
                  home[1] - disp.pos[1],
                  home[2] - disp.pos[2],
                ) < 0.015
              ) {
                displaced.delete(name);
              }
            }
          }
        }
      }

      // Check collisions for any displaced/dragged planet against other planets & the Sun
      if (displaced.size > 0) {
        const toRGB = (c: [number, number, number]): RGB => [
          Math.round(c[0] * 255),
          Math.round(c[1] * 255),
          Math.round(c[2] * 255),
        ];
        const displacedNames = Array.from(displaced.keys());
        for (const nameA of displacedNames) {
          const dispA = displaced.get(nameA);
          if (!dispA || getBodyScale(nameA, t) < 0.5) {
            continue;
          }
          const bodyA = bodies.find((b) => b.name === nameA);
          if (!bodyA) {
            continue;
          }
          const posA = dispA.pos;

          // 1) Check plunge into the Sun!
          const sunDist = Math.hypot(posA[0], posA[1], posA[2]);
          if (sunDist < SUN_RADIUS + bodyA.size * 0.75) {
            destroyed.set(bodyA.name, t);
            displaced.delete(bodyA.name);
            if (draggedPlanet === bodyA.name) {
              draggedPlanet = null;
            }
            spawnExplosion(posA, 1.35, [255, 220, 120], toRGB(bodyA.colorB), t);
            continue;
          }

          // 2) Check planet-to-planet collision!
          for (let j = 0; j < bodies.length; j++) {
            const bodyB = bodies[j];
            if (bodyB.name === bodyA.name) {
              continue;
            }
            if (getBodyScale(bodyB.name, t) < 0.5) {
              continue;
            }
            const posB = getEffectiveBodyPos(bodyB, t);
            const dist = Math.hypot(
              posA[0] - posB[0],
              posA[1] - posB[1],
              posA[2] - posB[2],
            );
            if (dist < (bodyA.size + bodyB.size) * 1.18) {
              const mid: Vec3 = [
                (posA[0] + posB[0]) * 0.5,
                (posA[1] + posB[1]) * 0.5,
                (posA[2] + posB[2]) * 0.5,
              ];
              destroyed.set(bodyA.name, t);
              destroyed.set(bodyB.name, t);
              displaced.delete(bodyA.name);
              displaced.delete(bodyB.name);
              if (
                draggedPlanet === bodyA.name ||
                draggedPlanet === bodyB.name
              ) {
                draggedPlanet = null;
              }
              const impactScale = Math.max(
                0.9,
                (bodyA.size + bodyB.size) * 16.5,
              );
              spawnExplosion(
                mid,
                impactScale,
                toRGB(bodyA.colorB),
                toRGB(bodyB.colorB),
                t,
              );
              break;
            }
          }
        }
      }

      // ---- Stellar Collapse -> Gargantua Black Hole Choreography ------
      let activeSunRadius = SUN_RADIUS;
      let sunDecay = 0;
      let blackHoleIntensity = 0;
      let blackHoleSize = 0.96;
      let asteroidPull = 0;
      let darknessWaveProgress = 0; // 0..1 expanding gravitational shadow veil

      if (collapseStartTime !== null) {
        const ce = Math.max(0, t - collapseStartTime);

        if (ce < 2.2) {
          // Stage 1: Red Giant expansion & core instability
          const u = ce / 2.2;
          sunDecay = u * 0.72;
          const pulse = Math.sin(ce * 16) * 0.006 * u;
          activeSunRadius = SUN_RADIUS * (1 + u * 0.52) + pulse;
          cameraShake = Math.max(cameraShake, u * 0.14);
        } else if (ce < 3.1) {
          // Stage 2: Violent core implosion -> Supernova flash
          const u = (ce - 2.2) / 0.9;
          sunDecay = 0.72 + u * 0.28;
          activeSunRadius =
            SUN_RADIUS * 1.52 * Math.pow(Math.max(0, 1 - u), 2.2);
          cameraShake = Math.max(cameraShake, 0.25 + u * 0.7);
          if (ce >= 2.92 && !supernovaFired) {
            supernovaFired = true;
            spawnExplosion(
              [0, 0, 0],
              2.3,
              [255, 240, 200],
              [175, 215, 255],
              t,
              true,
            );
          }
        } else {
          // Stage 3 & 4: Gargantua born -> devours planets, asteroids & light -> Dark Mode
          activeSunRadius = 0;
          sunDecay = 1;
          const bhAge = ce - 3.1;
          const emerge = Math.min(1, bhAge / 1.15);
          const smoothEmerge = emerge * emerge * (3 - 2 * emerge);
          blackHoleIntensity = smoothEmerge;
          blackHoleSize = 0.24 + smoothEmerge * 0.54;

          if (ce >= 3.35 && !darkModeTriggered) {
            darkModeTriggered = true;
            applyDarkModeFromBlackHole();
          }
          if (ce >= 4.4) {
            notifyCollapseMode("blackhole");
          }

          // Asteroid belt spirals rapidly into Gargantua
          asteroidPull = Math.min(1, Math.max(0, (bhAge - 0.25) / 3.2));
        }

        // Expanding radial dark wave right across the light->dark transition (2.85s..4.05s)
        if (ce > 2.85 && ce < 4.15) {
          darknessWaveProgress = (ce - 2.85) / 1.3;
        }
      }

      const cam = setCamera(t);

      // Build WebGL body override map for dragged / destroyed / reforming / infalling planets
      bodyOverrides.clear();
      // From the supernova flash on, the planets belong to the tidal programs
      let infall: InfallState | undefined;
      if (collapseStartTime !== null && t - collapseStartTime >= 2.92) {
        const bornAt = collapseStartTime + 3.1;
        const age = t - bornAt;
        infall = { age, bornAt, shockRadius: (age + 0.18) * 2.6 };
      }
      const infallOver = infall !== undefined && infall.age > infallEnd;
      infallDone = infallOver;
      const diskN = infall && !infallOver ? diskNormal(cam) : null;

      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];

        if (infall) {
          // The GPU places the planet; JS follows it for the label, moon and ring
          const delay = infallDelay(b);
          const age = infall.age - delay;
          const gone = !diskN || age >= FALL_SECONDS;
          bodyOverrides.set(b.name, {
            pos: diskN
              ? infallPosition(
                  b,
                  b.phase + (infall.bornAt + delay) * b.speed,
                  age,
                  diskN,
                )
              : [0, 0, 0],
            scale: gone ? 0 : 1,
          });
          if (age > FALL_SECONDS * 0.6 && !brokenUp.has(b.name)) {
            brokenUp.add(b.name);
            cameraShake = Math.max(cameraShake, 2.4 * b.size);
          }
          continue;
        }

        const scale = getBodyScale(b.name, t);
        const disp = displaced.get(b.name);
        if (disp || scale < 0.999) {
          bodyOverrides.set(b.name, {
            pos: disp ? disp.pos : getBodyPosition(b, t),
            scale,
          });
        }
      }

      focusGlow += ((focused ? 1 : 0) - focusGlow) * 0.12;

      // 1. Render realistic 3D WebGL solar system (or Gargantua black hole)
      if (glRenderer) {
        glRenderer.render(cam, bodies, {
          time: t,
          isDark,
          focusedName: focused,
          focusGlow,
          sunRadius: activeSunRadius,
          sunDecay,
          blackHoleIntensity,
          blackHoleSize,
          asteroidPull,
          bodyOverrides: bodyOverrides.size > 0 ? bodyOverrides : undefined,
          infall,
        });
      }

      const mobile = width < 768;
      const needsHud =
        !glRenderer ||
        !mobile ||
        interactiveRef.current ||
        explosions.length > 0 ||
        focused !== null;

      // 2. Render synchronized 2D HUD, hover reticles & 3D collision explosions
      // Skip 2D canvas work completely on mobile when covered by the card
      if (!needsHud) {
        if (hudDirty) {
          ctx.setTransform(hudDpr, 0, 0, hudDpr, 0, 0);
          ctx.clearRect(0, 0, width, height);
          hudDirty = false;
        }
      } else {
        hudDirty = true;
        ctx.setTransform(hudDpr, 0, 0, hudDpr, 0, 0);
        ctx.clearRect(0, 0, width, height);

        if (!glRenderer) {
          drawFallback2D(t);
        }

        // Pick one well-framed planet in Solar View to show a gentle "DRAG TO COLLIDE"
        // cue until the user grabs their first planet.
        let cuePlanetName: string | null = null;
        if (
          interactiveRef.current &&
          !hasDraggedPlanet &&
          !draggedPlanet &&
          !hoveredPlanet
        ) {
          let bestScore = Infinity;
          for (let i = 0; i < bodies.length; i++) {
            const b = bodies[i];
            if (getBodyScale(b.name, t) < 0.8) {
              continue;
            }
            const wp = getEffectiveBodyPos(b, t);
            const p = project(wp[0], wp[1], wp[2]);
            if (
              p[0] > width * 0.16 &&
              p[0] < width * 0.84 &&
              p[1] > height * 0.18 &&
              p[1] < height * 0.8
            ) {
              const distFromCenter = Math.hypot(
                p[0] - width * 0.5,
                p[1] - height * 0.5,
              );
              const score = Math.abs(
                distFromCenter - Math.min(width, height) * 0.28,
              );
              if (score < bestScore) {
                bestScore = score;
                cuePlanetName = b.name;
              }
            }
          }
        }

        // ---- Planet focus reticles & CAD labels -------------------------
        // Drawing annotations fade out as the planets start to fall
        const labelFade = infall
          ? Math.max(0, 1 - (infall.age + 0.18) / 0.55)
          : 1;
        bodies.forEach((b) => {
          const override = bodyOverrides.get(b.name);
          const scale =
            (override ? override.scale : getBodyScale(b.name, t)) * labelFade;
          if (scale < 0.15) {
            return;
          }
          const a = b.phase + t * b.speed;
          const wp = override ? override.pos : getEffectiveBodyPos(b, t);
          const p = project(wp[0], wp[1], wp[2]);
          const isFocused = focused === b.name;
          const isGrabbed = draggedPlanet === b.name;
          const isHovered =
            interactiveRef.current &&
            hoveredPlanet === b.name &&
            !draggedPlanet;
          const isCue = cuePlanetName === b.name;
          const dim = focused && !isFocused ? 1 - focusGlow * 0.65 : 1;
          const da = depthAlpha(p[2]) * dim * scale;
          const r = Math.max(4, b.size * scale * p[3]);

          // Gentle pulsing dashed grab ring on one planet until first drag
          if (isCue) {
            const pulse = 0.5 + 0.5 * Math.sin(t * 3.2);
            const cueR = r * (b.ringed ? 1.55 : 1.25) + 7 + pulse * 5;
            ctx.save();
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.arc(p[0], p[1], cueR, 0, TAU);
            ctx.strokeStyle = rgba(accent, 0.45 + 0.35 * pulse);
            ctx.lineWidth = 1.2;
            ctx.stroke();
            ctx.restore();
          }

          // Focus / drag / hover targeting reticle
          if (isFocused || isGrabbed || isHovered) {
            const rr = r * (b.ringed ? 1.65 : 1.18) + 8 + Math.sin(t * 4) * 1.5;
            const arm = 6;
            ctx.strokeStyle = rgba(
              isGrabbed ? [255, 168, 64] : accent,
              isFocused ? focusGlow : isGrabbed ? 0.95 : 0.8,
            );
            ctx.lineWidth = isGrabbed ? 1.8 : 1.4;
            for (const [sx, sy] of [
              [-1, -1],
              [1, -1],
              [1, 1],
              [-1, 1],
            ]) {
              ctx.beginPath();
              ctx.moveTo(p[0] + sx * rr, p[1] + sy * (rr - arm));
              ctx.lineTo(p[0] + sx * rr, p[1] + sy * rr);
              ctx.lineTo(p[0] + sx * (rr - arm), p[1] + sy * rr);
              ctx.stroke();
            }
          }

          // While dragging a planet, draw a subtle targeting lock line to the nearest
          // planet or Sun when close enough to collide
          if (isGrabbed) {
            let nearestPos: Vec3 | null = [0, 0, 0];
            let nearestDist = Math.hypot(wp[0], wp[1], wp[2]);
            for (let j = 0; j < bodies.length; j++) {
              const other = bodies[j];
              if (other.name === b.name || getBodyScale(other.name, t) < 0.5) {
                continue;
              }
              const owp = getEffectiveBodyPos(other, t);
              const d = Math.hypot(
                wp[0] - owp[0],
                wp[1] - owp[1],
                wp[2] - owp[2],
              );
              if (d < nearestDist) {
                nearestDist = d;
                nearestPos = owp;
              }
            }
            if (nearestPos && nearestDist < 0.52) {
              const tp = project(nearestPos[0], nearestPos[1], nearestPos[2]);
              const proximity = Math.max(0, 1 - nearestDist / 0.52);
              ctx.save();
              ctx.setLineDash([4, 4]);
              ctx.beginPath();
              ctx.moveTo(p[0], p[1]);
              ctx.lineTo(tp[0], tp[1]);
              ctx.strokeStyle = rgba([255, 168, 64], 0.35 + proximity * 0.55);
              ctx.lineWidth = 1.2 + proximity * 0.8;
              ctx.stroke();
              ctx.restore();
            }
          }

          // CAD-style leader annotation
          if (!mobile || isFocused || isGrabbed) {
            const dir = p[0] >= cx ? 1 : -1;
            const offset = r * (b.ringed ? 1.45 : 1.05) + 12;
            const lx = p[0] + dir * offset;
            const ly = p[1] - offset * 0.85;
            const shelf = 10;
            ctx.beginPath();
            ctx.moveTo(p[0] + dir * r * 0.8, p[1] - r * 0.72);
            ctx.lineTo(lx, ly);
            ctx.lineTo(lx + dir * shelf, ly);
            ctx.strokeStyle = rgba(
              isFocused || isHovered || isCue ? accent : fg,
              (isCue || isHovered ? 0.6 : 0.36) * da,
            );
            ctx.lineWidth = 1;
            ctx.stroke();

            ctx.textAlign = dir > 0 ? "left" : "right";
            setFont(
              monoFont(
                isFocused || isHovered || isGrabbed ? 11 : 10,
                isFocused || isHovered || isGrabbed ? 600 : 500,
              ),
            );
            ctx.fillStyle = rgba(
              isGrabbed
                ? [255, 168, 64]
                : isFocused || isHovered || isCue
                  ? accent
                  : fg,
              (isFocused || isHovered || isGrabbed || isCue ? 1 : 0.68) * da,
            );
            ctx.fillText(b.name.toUpperCase(), lx + dir * (shelf + 4), ly + 3);
            setFont(monoFont(8.5, isHovered || isCue || isGrabbed ? 600 : 400));
            ctx.fillStyle = rgba(
              isGrabbed ? [255, 168, 64] : isHovered || isCue ? accent : fg,
              (isHovered || isCue || isGrabbed ? 0.88 : 0.36) * da,
            );
            const deg = ((((a * 180) / Math.PI) % 360) + 360) % 360;
            ctx.fillText(
              isGrabbed
                ? "SMASH INTO PLANET OR SUN!"
                : isHovered || isCue
                  ? "DRAG TO COLLIDE"
                  : `r ${b.orbit.toFixed(2)} AU · θ ${deg.toFixed(0).padStart(3, "0")}°`,
              lx + dir * (shelf + 4),
              ly + 14,
            );
          }
        });

        // ---- Gravitational Darkness Wave during light -> dark switch ----
        if (darknessWaveProgress > 0 && darknessWaveProgress < 1) {
          const maxR = Math.hypot(width, height) * 0.85;
          const waveR = Math.pow(darknessWaveProgress, 0.72) * maxR;
          const fade = Math.sin(darknessWaveProgress * Math.PI);
          const g = ctx.createRadialGradient(
            cx,
            cy,
            waveR * 0.18,
            cx,
            cy,
            Math.max(10, waveR),
          );
          g.addColorStop(0, `rgba(6, 6, 10, ${(fade * 0.82).toFixed(3)})`);
          g.addColorStop(0.65, `rgba(12, 10, 18, ${(fade * 0.55).toFixed(3)})`);
          g.addColorStop(
            0.9,
            `rgba(255, 165, 68, ${(fade * 0.25).toFixed(3)})`,
          );
          g.addColorStop(1, "rgba(0, 0, 0, 0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(10, waveR), 0, TAU);
          ctx.fill();
        }

        // ---- 3D Planetary Collision Destruction FX ----------------------
        for (let eIdx = explosions.length - 1; eIdx >= 0; eIdx--) {
          const exp = explosions[eIdx];
          const age = t - exp.startTime;
          if (age > 4.6) {
            explosions.splice(eIdx, 1);
            continue;
          }

          const cp = project(exp.center[0], exp.center[1], exp.center[2]);
          const pxPerUnit = cp[3];

          ctx.save();
          ctx.globalCompositeOperation = isDark ? "lighter" : "source-over";

          // 1) Blinding white-hot impact flash & expanding plasma fireball
          if (age < 1.35) {
            const u = age / 1.35;
            const flashR = Math.max(
              6,
              exp.maxRadius * (0.18 + Math.pow(u, 0.42) * 1.15) * pxPerUnit,
            );
            const alpha = Math.pow(1 - u, 1.8);
            const g = ctx.createRadialGradient(
              cp[0],
              cp[1],
              0,
              cp[0],
              cp[1],
              flashR,
            );
            g.addColorStop(
              0,
              `rgba(255, 255, 245, ${(alpha * 0.98).toFixed(3)})`,
            );
            g.addColorStop(
              0.25,
              `rgba(255, 210, 105, ${(alpha * 0.85).toFixed(3)})`,
            );
            g.addColorStop(
              0.55,
              `rgba(255, 92, 24, ${(alpha * 0.52).toFixed(3)})`,
            );
            g.addColorStop(1, "rgba(180, 24, 0, 0)");
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(cp[0], cp[1], flashR, 0, TAU);
            ctx.fill();
          }

          // 2) Dual 3D expanding fiery shockwave rings
          if (age < 1.8) {
            const u = age / 1.8;
            const ringR = exp.maxRadius * (0.12 + Math.pow(u, 0.55) * 1.65);
            const ringAlpha = Math.pow(1 - u, 1.5);
            const cosT = Math.cos(exp.tilt);
            const sinT = Math.sin(exp.tilt);

            ctx.beginPath();
            const segs = 48;
            for (let s = 0; s <= segs; s++) {
              const ang = (s / segs) * TAU;
              const lx = Math.cos(ang) * ringR;
              const lz = Math.sin(ang) * ringR;
              const ry = lx * sinT;
              const rx = lx * cosT;
              const sp = project(
                exp.center[0] + rx,
                exp.center[1] + ry,
                exp.center[2] + lz,
              );
              if (s === 0) {
                ctx.moveTo(sp[0], sp[1]);
              } else {
                ctx.lineTo(sp[0], sp[1]);
              }
            }
            if (exp.supernova) {
              // A blast front: many faint widening strokes read as one soft shell
              for (let k = 0; k < 12; k++) {
                ctx.strokeStyle = `rgba(255, ${190 - k * 9}, ${120 - k * 8}, ${(ringAlpha * 0.045).toFixed(3)})`;
                ctx.lineWidth = 5 + k * k * 1.3 * (0.6 + u);
                ctx.stroke();
              }
            } else {
              ctx.strokeStyle = `rgba(255, 195, 92, ${(ringAlpha * 0.9).toFixed(3)})`;
              ctx.lineWidth = Math.max(1, (1 - u) * 4.5);
              ctx.stroke();

              ctx.strokeStyle = `rgba(255, 110, 32, ${(ringAlpha * 0.55).toFixed(3)})`;
              ctx.lineWidth = Math.max(1.5, (1 - u) * 11);
              ctx.stroke();
            }
          }

          // 3) 3D molten ejecta & shattered planetary crust fragments
          for (let sIdx = 0; sIdx < exp.shards.length; sIdx++) {
            const sh = exp.shards[sIdx];
            if (age > sh.maxLife) {
              continue;
            }
            sh.pos[0] += sh.vel[0] * dt;
            sh.pos[1] += sh.vel[1] * dt;
            sh.pos[2] += sh.vel[2] * dt;
            // Gentle solar gravity tug on flying debris
            const rSun = Math.max(
              0.25,
              Math.hypot(sh.pos[0], sh.pos[1], sh.pos[2]),
            );
            const grav = (0.045 / (rSun * rSun)) * dt;
            sh.vel[0] -= (sh.pos[0] / rSun) * grav;
            sh.vel[1] -= (sh.pos[1] / rSun) * grav;
            sh.vel[2] -= (sh.pos[2] / rSun) * grav;

            const sp = project(sh.pos[0], sh.pos[1], sh.pos[2]);
            const lifeFrac = age / sh.maxLife;
            const alpha = Math.pow(1 - lifeFrac, 1.35);
            const cool = Math.max(0, sh.heat * (1 - lifeFrac * 1.15));

            // Blend from white-hot magma -> fiery orange -> planet crust color
            const rCol = Math.min(
              255,
              Math.round(sh.color[0] * (1 - cool) + 255 * cool),
            );
            const gCol = Math.min(
              255,
              Math.round(sh.color[1] * (1 - cool) + (115 + 135 * cool) * cool),
            );
            const bCol = Math.min(
              255,
              Math.round(sh.color[2] * (1 - cool) + 45 * cool * cool),
            );

            if (exp.supernova) {
              // Plasma thrown out by the blast: tapering streaks, not dots
              const tail = project(
                sh.pos[0] - sh.vel[0] * 0.09,
                sh.pos[1] - sh.vel[1] * 0.09,
                sh.pos[2] - sh.vel[2] * 0.09,
              );
              ctx.strokeStyle = `rgba(${rCol},${gCol},${bCol},${(alpha * 0.8).toFixed(3)})`;
              ctx.lineWidth = Math.max(0.6, sh.size * 0.34 * (1 - lifeFrac));
              ctx.beginPath();
              ctx.moveTo(sp[0], sp[1]);
              ctx.lineTo(tail[0], tail[1]);
              ctx.stroke();
              continue;
            }

            const rad = Math.max(1, sh.size * (1 - lifeFrac * 0.45));
            ctx.fillStyle = `rgba(${rCol},${gCol},${bCol},${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(sp[0], sp[1], rad, 0, TAU);
            ctx.fill();

            // Hot trailing ember streak for fast-moving molten chunks
            if (cool > 0.35 && lifeFrac < 0.7) {
              const tail = project(
                sh.pos[0] - sh.vel[0] * 0.045,
                sh.pos[1] - sh.vel[1] * 0.045,
                sh.pos[2] - sh.vel[2] * 0.045,
              );
              ctx.strokeStyle = `rgba(255, 145, 48, ${(alpha * 0.55).toFixed(3)})`;
              ctx.lineWidth = Math.max(0.8, rad * 0.7);
              ctx.beginPath();
              ctx.moveTo(sp[0], sp[1]);
              ctx.lineTo(tail[0], tail[1]);
              ctx.stroke();
            }
          }

          ctx.restore();
        }

        // ---- View gizmo (bottom-left) -----------------------------------
        if (!mobile) {
          const gx = 56;
          const gy = height - 64;
          const L = 26;
          const axes: Array<{ v: Vec3; label: string; color: RGB }> = [
            { v: [1, 0, 0], label: "X", color: [235, 87, 87] },
            { v: [0, 1, 0], label: "Y", color: [76, 190, 110] },
            { v: [0, 0, 1], label: "Z", color: accent },
          ];
          ctx.beginPath();
          ctx.arc(gx, gy, L + 10, 0, TAU);
          ctx.fillStyle = rgba(bg, 0.6);
          ctx.fill();
          ctx.strokeStyle = rgba(fg, 0.15);
          ctx.lineWidth = 1;
          ctx.stroke();

          const proj = axes
            .map((ax) => {
              const [x, y, z] = ax.v;
              const x1 = x * cosY - z * sinY;
              const z1 = x * sinY + z * cosY;
              const y2 = y * cosP + z1 * sinP;
              const z2 = -y * sinP + z1 * cosP;
              return { ...ax, sx: gx + x1 * L, sy: gy - y2 * L, z: z2 };
            })
            .sort((a, b) => b.z - a.z);

          for (const ax of proj) {
            ctx.beginPath();
            ctx.moveTo(gx, gy);
            ctx.lineTo(ax.sx, ax.sy);
            ctx.strokeStyle = rgba(ax.color, 0.9);
            ctx.lineWidth = 1.6;
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(ax.sx, ax.sy, 6.5, 0, TAU);
            ctx.fillStyle = rgba(ax.color, 0.95);
            ctx.fill();
            setFont(monoFont(8, 700));
            ctx.textAlign = "center";
            ctx.fillStyle = "#fff";
            ctx.fillText(ax.label, ax.sx, ax.sy + 3);
          }
        }
      }

      // FPS counter + runtime adaptive DPR downscaling for slow devices
      frames++;
      if (now - fpsClock > 750) {
        const measuredFps = Math.round((frames * 1000) / (now - fpsClock));
        orreryState.fps = measuredFps;
        frames = 0;
        fpsClock = now;

        const expectedMin =
          glRenderer?.profile.tier === "low"
            ? 18
            : glRenderer?.profile.tier === "medium"
              ? 24
              : 32;
        if (measuredFps < expectedMin && renderScale > 0.62) {
          lowFpsStreak++;
          if (lowFpsStreak >= 2) {
            renderScale = renderScale > 0.8 ? 0.78 : 0.62;
            lowFpsStreak = 0;
            resizeWebGL();
          }
        } else {
          lowFpsStreak = 0;
        }
      }
      last = now;
    };

    let lowFpsStreak = 0;
    let lastDraw = 0;
    const loop = (now: number) => {
      const mobileNow = width < 768;
      // Behind the mobile sheet, 20fps is visually smooth and cuts GPU/battery load;
      // in Solar View or desktop, match the detected quality tier's target cadence.
      const tierFps = glRenderer?.profile.targetFps ?? (mobileNow ? 30 : 0);
      // 120/144 Hz screens only get their full rate while someone is playing with
      // the scene or watching the collapse. Behind the card, 60 is plenty.
      const calm =
        !interactiveRef.current && (collapseStartTime === null || infallDone);
      const targetFps =
        mobileNow && !interactiveRef.current
          ? 20
          : tierFps === 0 && calm
            ? 60
            : tierFps;
      const minFrameMs = targetFps > 0 ? (1000 / targetFps) * 0.8 : 0;

      if (now - lastDraw >= minFrameMs) {
        lastDraw = now;
        draw(now);
      }
      rafId = requestAnimationFrame(loop);
    };

    let pending = false;
    const requestDraw = () => {
      if (pending) {
        return;
      }
      pending = true;
      requestAnimationFrame((now) => {
        pending = false;
        smoothX = pointerX;
        smoothY = pointerY;
        draw(now);
      });
    };

    readTheme();
    resize();
    measureScroll();

    const onResize = () => {
      resize();
      measureScroll();
      if (reduceMotion) {
        requestDraw();
      }
    };
    const onScroll = () => {
      progress = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      if (reduceMotion) {
        requestDraw();
      }
    };
    const heightObserver = new ResizeObserver(measureScroll);
    heightObserver.observe(document.body);

    const stopThemeWatch = onThemeChange(() => {
      readTheme();
      if (reduceMotion) {
        requestDraw();
      }
    });

    const onVisibility = () => {
      if (reduceMotion) {
        return;
      }
      if (document.hidden) {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
        }
        rafId = null;
      } else if (rafId === null) {
        const gap = performance.now() - last;
        start += gap;
        rafId = requestAnimationFrame(loop);
      }
    };

    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true });
    window.addEventListener(ORRERY_FOCUS_EVENT, onFocus);
    window.addEventListener(ORRERY_COLLAPSE_EVENT, onCollapseCommand);
    document.addEventListener("visibilitychange", onVisibility);

    // Warm up the collapse programs off the critical path
    const cancelWarmUp = afterLoadIdle(
      () => {
        if (!reduceMotion) {
          glRenderer?.prepareCollapse();
        }
      },
      { delay: 1800 },
    );

    document.fonts?.ready.then(() => requestDraw()).catch(() => undefined);

    if (reduceMotion) {
      requestDraw();
    } else {
      rafId = requestAnimationFrame(loop);
    }

    return () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
      cancelWarmUp();
      orreryState.canCollapse = false;
      glRenderer?.dispose();
      stopThemeWatch();
      heightObserver.disconnect();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
      window.removeEventListener(ORRERY_FOCUS_EVENT, onFocus);
      window.removeEventListener(ORRERY_COLLAPSE_EVENT, onCollapseCommand);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <div aria-hidden="true" className={className}>
      <canvas
        ref={glCanvasRef}
        className="absolute inset-0 block h-full w-full"
        data-testid="orrery-webgl-canvas"
      />
      <canvas
        ref={hudCanvasRef}
        className="absolute inset-0 block h-full w-full"
        data-testid="orrery-canvas"
      />
    </div>
  );
};

export default OrreryCanvas;
