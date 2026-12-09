import { DEFAULT_ZOOM_PARAMS, type ZoomParams, type ZoomSegment } from "../project/schema";
import type { Action } from "./actions";

function uid(): string {
  return crypto.randomUUID();
}

function actionWindow(a: Action): { t0: number; t1: number; x: number; y: number; scaleHint?: number } {
  if (a.kind === "click") {
    return { t0: a.t, t1: a.t, x: a.x, y: a.y };
  }
  if (a.kind === "typing") {
    return { t0: a.tStart, t1: a.tEnd, x: a.x, y: a.y };
  }
  const bw = Math.max(0.02, a.bbox.x1 - a.bbox.x0);
  const bh = Math.max(0.02, a.bbox.y1 - a.bbox.y0);
  const fit = Math.min(1 / (bw * 1.4), 1 / (bh * 1.4));
  return { t0: a.tStart, t1: a.tEnd, x: a.x, y: a.y, scaleHint: fit };
}

function clampScale(s: number, params: ZoomParams): number {
  return Math.min(params.maxScale, Math.max(params.minScale, s));
}

/**
 * Build zoom segments from actions. User-edited segments are preserved and
 * auto segments that overlap them are skipped.
 */
export function generateSegments(
  actions: Action[],
  durationSec: number,
  params: ZoomParams = DEFAULT_ZOOM_PARAMS,
  existing: ZoomSegment[] = [],
): ZoomSegment[] {
  const user = existing.filter((s) => s.source === "user");
  const raw: ZoomSegment[] = [];

  for (const a of actions) {
    const w = actionWindow(a);
    const scale = clampScale(w.scaleHint ?? params.defaultScale, params);
    let start = Math.max(0, w.t0 - params.leadIn);
    let end = Math.min(durationSec, w.t1 + params.holdAfter);
    if (end - start < params.minDuration) {
      end = Math.min(durationSec, start + params.minDuration);
      if (end - start < params.minDuration * 0.5) continue;
    }
    raw.push({
      id: uid(),
      start,
      end,
      scale,
      focus: { x: w.x, y: w.y },
      source: "auto",
    });
  }

  // Merge close segments (anti dizziness)
  raw.sort((a, b) => a.start - b.start);
  const merged: ZoomSegment[] = [];
  for (const seg of raw) {
    const last = merged[merged.length - 1];
    if (last && seg.start - last.end < params.mergeGap) {
      last.end = Math.max(last.end, seg.end);
      last.scale = Math.max(last.scale, seg.scale);
      // Keep first focus; camera will pan via cursor/actions during hold
      continue;
    }
    merged.push({ ...seg });
  }

  // Drop auto segments that overlap user ones
  const autos = merged.filter((s) => {
    return !user.some((u) => !(s.end <= u.start || s.start >= u.end));
  });

  return [...user, ...autos].sort((a, b) => a.start - b.start);
}
