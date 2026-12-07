/**
 * Synchronized Interstellar audio controller for the Sun -> Gargantua collapse sequence.
 * Plays /sounds/interstellar.mp3 with a frame-accurate volume envelope synced to the
 * 3D collapse choreography:
 *
 *  0.0s - 2.2s : Starts softly (0.04 -> 0.32) as the Sun decays into a Red Giant
 *  2.2s - 2.95s: Crescendos (0.32 -> 0.68) during core implosion
 *  2.95s+      : Hits FULL VOLUME (1.0) right on the supernova blow -> Gargantua birth
 */

const AUDIO_SRC = "/sounds/interstellar.mp3";

let audioEl: HTMLAudioElement | null = null;
let rampRafId: number | null = null;
let isMuted = false;

function ensureAudioElement(): HTMLAudioElement | null {
  if (typeof window === "undefined") {
    return null;
  }
  if (!audioEl) {
    audioEl = new Audio(AUDIO_SRC);
    audioEl.preload = "auto";
    audioEl.loop = true;
    audioEl.muted = isMuted;
  }
  return audioEl;
}

function cancelRamp(): void {
  if (rampRafId !== null) {
    cancelAnimationFrame(rampRafId);
    rampRafId = null;
  }
}

/** Compute the target volume at elapsed seconds since Collapse Sun was clicked. */
function getSyncedVolume(elapsedSec: number): number {
  if (elapsedSec <= 0) {
    return 0.04;
  }
  if (elapsedSec < 2.2) {
    // Stage 1: slow, eerie fade-in during Red Giant decay
    const u = elapsedSec / 2.2;
    return 0.04 + u * u * 0.28;
  }
  if (elapsedSec < 2.95) {
    // Stage 2: building tension crescendo during core implosion
    const u = (elapsedSec - 2.2) / 0.75;
    return 0.32 + u * 0.38;
  }
  if (elapsedSec < 3.18) {
    // Stage 3: THE BLOW -> surge to FULL VOLUME right as Gargantua ignites!
    const u = (elapsedSec - 2.95) / 0.23;
    return 0.7 + u * 0.3;
  }
  return 1.0;
}

/**
 * Start playing /sounds/interstellar.mp3 synced to the Collapse Sun animation.
 * Must be called from a user click handler so browser autoplay policies allow audio.
 */
export function startGargantuaScore(): void {
  const el = ensureAudioElement();
  if (!el) {
    return;
  }

  cancelRamp();
  el.currentTime = 0;
  el.volume = 0.04;
  el.muted = isMuted;
  void el.play().catch(() => undefined);

  const startedAt = performance.now();
  const stepRamp = (now: number) => {
    const elapsedSec = (now - startedAt) / 1000;
    const vol = Math.max(0, Math.min(1, getSyncedVolume(elapsedSec)));
    el.volume = vol;

    if (elapsedSec < 3.25) {
      rampRafId = requestAnimationFrame(stepRamp);
    } else {
      el.volume = 1.0;
      rampRafId = null;
    }
  };
  rampRafId = requestAnimationFrame(stepRamp);
}

/** Smoothly fade out and pause /sounds/interstellar.mp3. */
export function stopGargantuaScore(immediate = false): void {
  cancelRamp();
  const el = audioEl;
  if (!el) {
    return;
  }

  if (immediate || el.paused) {
    el.pause();
    el.currentTime = 0;
    return;
  }

  const startVol = el.volume;
  const startedAt = performance.now();
  const fadeMs = 950;

  const stepFade = (now: number) => {
    const u = Math.min(1, (now - startedAt) / fadeMs);
    el.volume = Math.max(0, startVol * (1 - u));
    if (u < 1) {
      rampRafId = requestAnimationFrame(stepFade);
    } else {
      el.pause();
      el.currentTime = 0;
      rampRafId = null;
    }
  };
  rampRafId = requestAnimationFrame(stepFade);
}

/** Toggle mute state while the Interstellar track is playing. */
export function setGargantuaMuted(muted: boolean): void {
  isMuted = muted;
  if (audioEl) {
    audioEl.muted = muted;
  }
}

export function getGargantuaMuted(): boolean {
  return isMuted;
}
