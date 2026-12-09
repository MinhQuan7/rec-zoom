import { getCurrentWindow, LogicalSize } from "@tauri-apps/api/window";
import { currentMonitor } from "@tauri-apps/api/window";
import {
  defaultWindowSize,
  designCanvasSize,
  readScreen,
  type WindowMode,
} from "../core/layout/windowSize";

const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function screenFromMonitor(): Promise<{ width: number; height: number; availWidth: number; availHeight: number }> {
  const fallback = readScreen();
  if (!isTauri()) return { ...fallback, availWidth: fallback.availWidth ?? fallback.width, availHeight: fallback.availHeight ?? fallback.height };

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

/** Apply harmonious default size for the current mode (recorder / editor / settings). */
export async function applyDefaultWindowLayout(mode: WindowMode): Promise<{
  window: { width: number; height: number };
  design: { width: number; height: number };
}> {
  const screen = await screenFromMonitor();
  const plan = defaultWindowSize(mode, screen);
  const design = designCanvasSize(mode, screen);

  if (isTauri()) {
    const win = getCurrentWindow();
    await win.setResizable(true);
    await win.setMinSize(new LogicalSize(plan.minWidth, plan.minHeight));
    await win.setSize(new LogicalSize(plan.width, plan.height));
    if (mode === "recorder") {
      await win.setTitle("RecZoom");
      await win.setAlwaysOnTop(true);
    } else if (mode === "editor") {
      await win.setTitle("RecZoom Editor");
      await win.setAlwaysOnTop(false);
    } else {
      await win.setTitle("RecZoom Settings");
      await win.setAlwaysOnTop(false);
    }
    try {
      await win.center();
    } catch {
      /* optional */
    }
  }

  return { window: { width: plan.width, height: plan.height }, design };
}

export function getDesignSizeSync(mode: WindowMode): { width: number; height: number } {
  return designCanvasSize(mode, readScreen());
}
