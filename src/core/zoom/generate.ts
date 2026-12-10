import { DEFAULT_ZOOM_PARAMS, type ZoomParams, type ZoomSegment } from "../project/schema";
import type { Action } from "./actions";

function uid(): string {
  return crypto.randomUUID();
}

type Extent = { x0: number; y0: number; x1: number; y1: number };

/** Working segment: keeps action timing + region of interest until finalized. */
type Draft = {
  start: number;
  end: number;
  scale: number;
  /** First / last action instant inside this draft. */
  t0: number;
  t1: number;
  /** Content that must stay visible. */
  roi: Extent;
  /** Latest action is a click: its result usually appears elsewhere, so release quickly. */
  endsWithClick: boolean;
  /** Where the latest action happened. */
  tail: { x: number; y: number };
  isClick: boolean;
};

/** Breathing room around the region of interest (1.3 → ROI fills ~77% of frame). */
const FIT_MARGIN = 1.3;
/** Typed text grows rightwards from the caret; frame a line's worth of it. */
const TYPING_REACH_RIGHT = 0.18;
const TYPING_REACH_LEFT = 0.03;
/** Far enough that staying locked on the old subject feels wrong. */
const FOCUS_JUMP = 0.14;
/**
 * Time spent fully zoomed out between two zooms. A gap shorter than
 * `zoomOutSec + REST_AT_1X` would be an out-and-back-in dip, the main cause of dizziness.
 */
const REST_AT_1X = 0.5;
/** Content distance the camera may pan while staying zoomed from a click to the next subject. */
const BRIDGE_REACH = 0.3;
/** Neighbouring zooms closer than this ratio share one scale (no tiny in/out while panning). */
const SCALE_SNAP = 1.3;
/**
 * Clicks open dialogs / navigate: start zooming out right after the click so the
 * outcome is on screen. Typing and selections keep the full `holdAfter`.
 */
const CLICK_HOLD = 0.3;
/**
 * A click elsewhere this soon after a click is acting on that click's outcome
 * (dialog button, menu item): too quick to zoom out and back in, so show it unzoomed.
 */
const RAPID_FOLLOWUP_CLICK = 1.5;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function union(a: Extent, b: Extent): Extent {
  return {
    x0: Math.min(a.x0, b.x0),
    y0: Math.min(a.y0, b.y0),
    x1: Math.max(a.x1, b.x1),
    y1: Math.max(a.y1, b.y1),
  };
}

/** Largest scale at which `roi` (plus margin) still fits inside the viewport. */
function fitScale(roi: Extent, margin = FIT_MARGIN): number {
  const w = Math.max(1e-3, roi.x1 - roi.x0) * margin;
  const h = Math.max(1e-3, roi.y1 - roi.y0) * margin;
  return Math.min(1 / w, 1 / h);
}

function center(roi: Extent): { x: number; y: number } {
  return { x: (roi.x0 + roi.x1) / 2, y: (roi.y0 + roi.y1) / 2 };
}

function actionDraft(a: Action, params: ZoomParams, autoCap: number): Draft {
  let t0: number;
  let t1: number;
  let roi: Extent;
  let scale: number;

  if (a.kind === "click") {
    t0 = t1 = a.t;
    roi = { x0: a.x, y0: a.y, x1: a.x, y1: a.y };
    scale = params.defaultScale;
  } else if (a.kind === "typing") {
    t0 = a.tStart;
    t1 = a.tEnd;
    roi = {
      x0: clamp(a.x - TYPING_REACH_LEFT, 0, 1),
      x1: clamp(a.x + TYPING_REACH_RIGHT, 0, 1),
      y0: a.y,
      y1: a.y,
    };
    scale = Math.min(params.defaultScale, fitScale(roi));
  } else {
    t0 = a.tStart;
    t1 = a.tEnd;
    roi = { ...a.bbox };
    scale = Math.min(autoCap, fitScale(roi));
  }

  const isClick = a.kind === "click";
  return {
    start: t0 - params.leadIn,
    end: t1 + (isClick ? Math.min(CLICK_HOLD, params.holdAfter) : params.holdAfter),
    scale: clamp(scale, params.minScale, params.maxScale),
    t0,
    t1,
    roi,
    endsWithClick: isClick,
    tail: { x: a.x, y: a.y },
    isClick,
  };
}

function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function enforceMinDuration(d: Draft, durationSec: number, params: ZoomParams): boolean {
  d.start = Math.max(0, d.start);
  d.end = Math.min(durationSec, d.end);
  if (d.end - d.start < params.minDuration) {
    // Clicks grow backwards (longer lead-in) so the post-click release stays quick
    if (d.endsWithClick) d.start = Math.max(0, d.end - params.minDuration);
    if (d.end - d.start < params.minDuration) {
      d.end = Math.min(durationSec, d.start + params.minDuration);
    }
    if (d.end - d.start < params.minDuration * 0.5) return false;
  }
  return true;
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
  // Auto zoom never dives as deep as a hand-tuned one: context beats magnification
  const autoCap = Math.min(params.maxScale, Math.max(params.minScale, params.defaultScale * 1.2));

  const raw: Draft[] = [];
  for (const a of actions) {
    const d = actionDraft(a, params, autoCap);
    if (!enforceMinDuration(d, durationSec, params)) continue;
    raw.push(d);
  }
  raw.sort((a, b) => a.start - b.start);

  // Merge close actions (anti dizziness). Every zoom-out must have room to finish and rest:
  // - both fit in one frame → one segment, scale lowered until everything is visible
  // - different subject, enough time → release early if needed, full zoom-out, then zoom in
  // - different subject nearby, no time → chain contiguous segments; camera pans while zoomed
  // - different subject far away, no time → stay zoomed out instead of a quick out/in dip
  const restGap = params.zoomOutSec + REST_AT_1X;
  const merged: Draft[] = [];
  // Unzoomed window kept clear after a dropped follow-up click
  let quietUntil = -Infinity;
  for (const raw0 of raw) {
    const d = { ...raw0 };
    if (d.start < quietUntil) {
      d.start = quietUntil;
      if (d.end - d.start < params.minDuration * 0.5) continue;
    }

    const last = merged[merged.length - 1];
    const gapLimit = last?.endsWithClick ? restGap : Math.max(params.mergeGap, restGap);
    if (!last || d.start - last.end >= gapLimit) {
      merged.push(d);
      continue;
    }

    // After a click, the next action somewhere else is usually on the click's outcome
    // (a dialog, a new page). Never frame "between" the two — that hides the outcome.
    const movedAway = last.endsWithClick && dist(last.tail, d.tail) >= FOCUS_JUMP;
    if (movedAway && d.isClick && d.t0 - last.t1 < RAPID_FOLLOWUP_CLICK) {
      quietUntil = d.t1 + CLICK_HOLD;
      continue;
    }

    const roi = union(last.roi, d.roi);
    const fit = fitScale(roi);
    if (!movedAway && fit >= params.minScale) {
      last.roi = roi;
      if (d.t1 >= last.t1) {
        // A trailing click cuts any longer hold inherited from earlier typing/selection
        last.end = d.endsWithClick ? d.end : Math.max(last.end, d.end);
        last.endsWithClick = d.endsWithClick;
        last.t1 = d.t1;
        last.tail = d.tail;
      } else {
        last.end = Math.max(last.end, d.end);
      }
      last.scale = clamp(Math.min(Math.max(last.scale, d.scale), fit), params.minScale, params.maxScale);
      continue;
    }

    // Different subject: cut the earlier hold short if that leaves room for a calm zoom-out
    const release = Math.max(last.start + 0.2, Math.min(last.end, last.t1 + CLICK_HOLD));
    const lastEnd = Math.max(release, Math.min(last.end, d.start - restGap));
    if (d.start - lastEnd >= restGap) {
      last.end = lastEnd;
      merged.push(d);
      continue;
    }

    // Typing / selections hand over to the next subject; a click only pans a short way
    if (!last.endsWithClick || dist(center(last.roi), center(d.roi)) <= BRIDGE_REACH) {
      // Hand over halfway between the two actions, but never before the earlier one finishes
      const handover = clamp(
        Math.max(last.t1 + 0.25, d.t0 - params.leadIn * 0.6),
        last.start + 0.2,
        Math.max(last.start + 0.2, d.end - 0.2),
      );
      last.end = handover;
      d.start = handover;
      if (Math.abs(Math.log(d.scale / last.scale)) < Math.log(SCALE_SNAP)) d.scale = last.scale;
      if (d.start < d.end) merged.push(d);
      continue;
    }

    // Far from a click's outcome, too soon to zoom out and back: zoom in late or not at all
    const delayed = lastEnd + restGap;
    if (d.t1 - delayed >= params.zoomInSec * 0.6 && d.end - delayed >= params.minDuration * 0.5) {
      last.end = lastEnd;
      d.start = delayed;
      merged.push(d);
    }
  }

  const autos: ZoomSegment[] = merged.map((d) => {
    const c = center(d.roi);
    return {
      id: uid(),
      start: d.start,
      end: d.end,
      scale: Math.round(d.scale * 100) / 100,
      focus: { x: Math.round(c.x * 1e4) / 1e4, y: Math.round(c.y * 1e4) / 1e4 },
      source: "auto",
    };
  });

  const kept = autos.filter((s) => !user.some((u) => !(s.end <= u.start || s.start >= u.end)));
  return [...user, ...kept].sort((a, b) => a.start - b.start);
}
