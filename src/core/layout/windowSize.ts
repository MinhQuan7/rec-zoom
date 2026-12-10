/**
 * Harmonious default window sizes across monitors (OBS-style "scale to screen").
 * Design ratios stay constant; absolute pixels follow the work area.
 */

export type WindowMode = "recorder" | "editor" | "settings";

export type WindowSizePlan = {
  width: number;
  height: number;
  minWidth: number;
  minHeight: number;
};

type ScreenLike = {
  width: number;
  height: number;
  /** Available work area if known; falls back to width/height. */
  availWidth?: number;
  availHeight?: number;
};

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

function even(n: number): number {
  const r = Math.round(n);
  return r % 2 === 0 ? r : r + 1;
}

/** Read current screen metrics (browser / WebView). */
export function readScreen(): ScreenLike {
  if (typeof window === "undefined") {
    return { width: 1920, height: 1080, availWidth: 1920, availHeight: 1040 };
  }
  return {
    width: window.screen.width || 1920,
    height: window.screen.height || 1080,
    availWidth: window.screen.availWidth || window.screen.width || 1920,
    availHeight: window.screen.availHeight || window.screen.height || 1080,
  };
}

/** Shared panel size for recorder ↔ settings (wide enough for prefs, tall enough for capture deck). */
function panelWindowSize(screen: ScreenLike): WindowSizePlan {
  const aw = screen.availWidth ?? screen.width;
  const ah = screen.availHeight ?? screen.height;
  const width = even(clamp(aw * 0.42, 560, 820));
  // Prefer the taller of ratio-based vs work-area-based so Settings content is not cropped.
  const height = even(clamp(Math.max(width * 0.92, ah * 0.68), 560, 820));
  return {
    width,
    height,
    minWidth: 480,
    minHeight: 420,
  };
}

/**
 * Default outer window size for each mode.
 * Recorder and Settings share one panel size; Editor is a large workbench.
 */
export function defaultWindowSize(mode: WindowMode, screen: ScreenLike = readScreen()): WindowSizePlan {
  const aw = screen.availWidth ?? screen.width;
  const ah = screen.availHeight ?? screen.height;

  if (mode === "recorder" || mode === "settings") {
    return panelWindowSize(screen);
  }

  // editor — fill most of the work area like OBS preview workspace
  const width = even(clamp(aw * 0.72, 960, 1600));
  const height = even(clamp(ah * 0.78, 640, 1000));
  return {
    width,
    height,
    minWidth: 720,
    minHeight: 520,
  };
}

/** Design canvas for FitScale (inner content), derived from default window. */
export function designCanvasSize(mode: WindowMode, screen: ScreenLike = readScreen()): {
  width: number;
  height: number;
} {
  const win = defaultWindowSize(mode, screen);
  // Leave room for title bar + chrome (~40px) and padding
  return {
    width: Math.max(480, win.width - 48),
    height: Math.max(280, win.height - 72),
  };
}
