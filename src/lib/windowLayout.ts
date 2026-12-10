import { getCurrentWindow, LogicalSize } from "@tauri-apps/api/window";
import { currentMonitor } from "@tauri-apps/api/window";
import {
  defaultWindowSize,
  designCanvasSize,
  readScreen,
  type WindowMode,
} from "../core/layout/windowSize";

const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const PANEL_MODES = new Set<WindowMode>(["recorder", "settings"]);

/** Last applied mode — used to skip resize on recorder ↔ settings. */
let lastAppliedMode: WindowMode | null = null;

async function screenFromMonitor(): Promise<{
  width: number;
  height: number;
  availWidth: number;
  availHeight: number;
}> {
  const fallback = readScreen();
  if (!isTauri()) {
    return {
      ...fallback,
      availWidth: fallback.availWidth ?? fallback.width,
      availHeight: fallback.availHeight ?? fallback.height,
    };
  }

  try {
    const mon = await currentMonitor();
    if (!mon) {
      return {
        width: fallback.width,
        height: fallback.height,
        availWidth: fallback.availWidth ?? fallback.width,
        availHeight: fallback.availHeight ?? fallback.height,
      };
    }
    const scale = mon.scaleFactor || 1;
    // Tauri PhysicalSize → logical
    const w = Math.round(mon.size.width / scale);
    const h = Math.round(mon.size.height / scale);
    return {
      width: w,
      height: h,
      availWidth: w,
      availHeight: Math.max(600, h - 48),
    };
  } catch {
    return {
      width: fallback.width,
      height: fallback.height,
      availWidth: fallback.availWidth ?? fallback.width,
      availHeight: fallback.availHeight ?? fallback.height,
    };
  }
}

function shouldResizeWindow(mode: WindowMode): boolean {
  // First layout always applies default size.
  if (lastAppliedMode === null) return true;
  // Stay on the same panel size when flipping recorder ↔ settings (no crop/jump).
  if (PANEL_MODES.has(lastAppliedMode) && PANEL_MODES.has(mode)) return false;
  return true;
}

/** Apply harmonious default size for the current mode (recorder / editor / settings). */
export async function applyDefaultWindowLayout(mode: WindowMode): Promise<{
  window: { width: number; height: number };
  design: { width: number; height: number };
}> {
  const screen = await screenFromMonitor();
  const plan = defaultWindowSize(mode, screen);
  const design = designCanvasSize(mode, screen);
  const resize = shouldResizeWindow(mode);

  if (isTauri()) {
    const win = getCurrentWindow();
    await win.setResizable(true);
    await win.setMinSize(new LogicalSize(plan.minWidth, plan.minHeight));

    if (resize) {
      // Compare against inner size — setSize() sets inner, not outer (chrome).
      let needsResize = true;
      try {
        const cur = await win.innerSize();
        const scale = await win.scaleFactor();
        const curW = Math.round(cur.width / scale);
        const curH = Math.round(cur.height / scale);
        needsResize = Math.abs(curW - plan.width) > 2 || Math.abs(curH - plan.height) > 2;
      } catch {
        needsResize = true;
      }

      if (needsResize) {
        await win.setSize(new LogicalSize(plan.width, plan.height));
        try {
          await win.center();
        } catch {
          /* optional */
        }
      }
    }

    if (mode === "recorder") {
      await win.setTitle("Rec Zoom");
      await win.setAlwaysOnTop(true);
    } else if (mode === "editor") {
      await win.setTitle("Rec Zoom Editor");
      await win.setAlwaysOnTop(false);
    } else {
      await win.setTitle("Rec Zoom Settings");
      await win.setAlwaysOnTop(false);
    }
  }

  lastAppliedMode = mode;
  return { window: { width: plan.width, height: plan.height }, design };
}

export function getDesignSizeSync(mode: WindowMode): { width: number; height: number } {
  return designCanvasSize(mode, readScreen());
}

/** Test helper — reset panel-transition memory. */
export function __resetWindowLayoutModeForTests(): void {
  lastAppliedMode = null;
}
