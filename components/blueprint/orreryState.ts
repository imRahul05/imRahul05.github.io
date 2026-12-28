/**
 * Tiny shared, mutable state between the Orrery canvas and the DOM HUD.
 * Written every frame by the canvas loop, read on a slow interval by the HUD,
 * so no React re-renders happen per frame.
 */
export type SolarCollapseMode = "normal" | "collapsing" | "blackhole";

export const orreryState = {
  yaw: 0,
  pitch: 0,
  fps: 60,
  focused: null as string | null,
  collisions: 0,
  collapseMode: "normal" as SolarCollapseMode,
  /** False while only the 2D fallback is drawn (it has no black hole) */
  canCollapse: false,
};

export const ORRERY_FOCUS_EVENT = "orrery:focus";
export const ORRERY_COLLISION_EVENT = "orrery:collision";
export const ORRERY_COLLAPSE_EVENT = "orrery:collapse";
export const ORRERY_COLLAPSE_STATE_EVENT = "orrery:collapse-state";
export const ORRERY_APPLY_DARK_EVENT = "orrery:apply-dark";

/** Highlight a body in the background orrery (pass null to clear). */
export const focusOrreryBody = (name: string | null) => {
  window.dispatchEvent(
    new CustomEvent<string | null>(ORRERY_FOCUS_EVENT, { detail: name }),
  );
};

/** Notify listeners when a planetary collision occurs in Solar View. */
export const notifyOrreryCollision = () => {
  orreryState.collisions += 1;
  window.dispatchEvent(
    new CustomEvent<number>(ORRERY_COLLISION_EVENT, {
      detail: orreryState.collisions,
    }),
  );
};

/** Trigger stellar decay -> supernova -> Gargantua black hole sequence. */
export const triggerSunCollapse = () => {
  window.dispatchEvent(
    new CustomEvent<"collapse" | "restore">(ORRERY_COLLAPSE_EVENT, {
      detail: "collapse",
    }),
  );
};

/** Restore the living Sun, planets, and asteroid belt from Gargantua state. */
export const restoreSun = () => {
  window.dispatchEvent(
    new CustomEvent<"collapse" | "restore">(ORRERY_COLLAPSE_EVENT, {
      detail: "restore",
    }),
  );
};

/** Broadcast current collapse phase to UI listeners. */
export const notifyCollapseMode = (mode: SolarCollapseMode) => {
  if (orreryState.collapseMode === mode) {
    return;
  }
  orreryState.collapseMode = mode;
  window.dispatchEvent(
    new CustomEvent<SolarCollapseMode>(ORRERY_COLLAPSE_STATE_EVENT, {
      detail: mode,
    }),
  );
};

/** Notify theme controller (FloatingDock) to commit Dark Mode as Gargantua swallows light. */
export const requestApplyDarkMode = () => {
  window.dispatchEvent(new CustomEvent(ORRERY_APPLY_DARK_EVENT));
};
