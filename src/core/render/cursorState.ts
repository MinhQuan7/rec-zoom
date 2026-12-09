import type { InputEvent } from "../events/types";
import type { CursorSample } from "../zoom/cursorTrack";
import type { CameraState, CursorState } from "./renderer";

/** Minimum time a quick tap displays the hand icon so clicks read clearly at 30/60fps. */
export const CLICK_MIN_HAND_SEC = 0.28;
/** Short settle tail after releasing a held click/drag before switching back to the arrow. */
export const CLICK_RELEASE_TAIL_SEC = 0.08;
/** Guard against dropped OS mouse-up events so the cursor never gets stuck as a hand. */
export const MAX_UNMATCHED_HOLD_SEC = 1.0;
/** Duration of the subtle click ripple ring in seconds. */
export const RIPPLE_DURATION_SEC = 0.38;
/** Hold-last instead of interpolating across pauses longer than this gap. */
const MAX_INTERP_GAP_SEC = 0.25;

type PosSample = { t: number; x: number; y: number };

type ClickSpan = {
  downAt: number;
  upAt: number;
  handEnd: number;
};

export type CursorTimeline = {
  hasData: boolean;
  /** Evaluate cursor position, shape ("hand" on click, "arrow" on move), tactile scale, and ripple at time t. */
  at(t: number): CursorState | null;
};

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function isSortedByTime<T extends { t: number }>(items: readonly T[]): boolean {
  for (let i = 1; i < items.length; i++) {
    if (items[i]!.t < items[i - 1]!.t) return false;
  }
  return true;
}

/**
 * Maps a cursor point from normalized video space [0..1] into output canvas UV space [0..1],
 * matching the camera zoom & padding transform in the WebGL fragment shader.
 */
export function videoCursorToCanvasUv(
  x: number,
  y: number,
  cam: CameraState,
  padding: number,
): { x: number; y: number } {
  const s = Math.max(cam.scale, 1);
  const contentSize = 1 - 2 * padding;
  const localX = 0.5 + (x - cam.cx) * s;
  const localY = 0.5 + (y - cam.cy) * s;
  return {
    x: padding + localX * contentSize,
    y: padding + localY * contentSize,
  };
}

function samplePosition(samples: readonly PosSample[], t: number): { x: number; y: number } | null {
  const n = samples.length;
  if (n === 0) return null;
  if (t <= samples[0]!.t) return { x: samples[0]!.x, y: samples[0]!.y };
  if (t >= samples[n - 1]!.t) return { x: samples[n - 1]!.x, y: samples[n - 1]!.y };

  // Binary search for largest index lo where samples[lo].t <= t
  let lo = 0;
  let hi = n - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid]!.t <= t) lo = mid;
    else hi = mid;
  }

  const a = samples[lo]!;
  const b = samples[hi]!;
  const dt = b.t - a.t;
  if (dt > 1e-6 && dt <= MAX_INTERP_GAP_SEC) {
    const k = (t - a.t) / dt;
    return {
      x: a.x + (b.x - a.x) * k,
      y: a.y + (b.y - a.y) * k,
    };
  }
  return { x: a.x, y: a.y };
}

function extractClickSpans(events: readonly InputEvent[]): ClickSpan[] {
  const ordered = isSortedByTime(events) ? events : [...events].sort((a, b) => a.t - b.t);
  const open = new Map<string, number>();
  const spans: ClickSpan[] = [];

  for (const e of ordered) {
    if (e.k === "down") {
      const prev = open.get(e.button);
      if (prev !== undefined) {
        const upAt = Math.min(e.t, prev + MAX_UNMATCHED_HOLD_SEC);
        spans.push({
          downAt: prev,
          upAt,
          handEnd: Math.max(prev + CLICK_MIN_HAND_SEC, upAt + CLICK_RELEASE_TAIL_SEC),
        });
      }
      open.set(e.button, e.t);
    } else if (e.k === "up") {
      const downAt = open.get(e.button);
      if (downAt !== undefined) {
        open.delete(e.button);
        const upAt = Math.max(downAt, e.t);
        spans.push({
          downAt,
          upAt,
          handEnd: Math.max(downAt + CLICK_MIN_HAND_SEC, upAt + CLICK_RELEASE_TAIL_SEC),
        });
      }
    }
  }

  // Close any unmatched button-down safely so the hand never sticks forever
  for (const downAt of open.values()) {
    const upAt = downAt + MAX_UNMATCHED_HOLD_SEC;
    spans.push({
      downAt,
      upAt,
      handEnd: Math.max(downAt + CLICK_MIN_HAND_SEC, upAt),
    });
  }

  spans.sort((a, b) => a.downAt - b.downAt);
  return spans;
}

/** Tactile press-down scale curve while clicking (subtle compress on press, smooth release). */
function computeClickScale(span: ClickSpan, t: number): number {
  const sinceDown = t - span.downAt;
  const pressIn = 0.055;
  const pressedScale = 0.88;

  // Quick dip on press down
  if (sinceDown < pressIn) {
    const k = clamp01(sinceDown / pressIn);
    return 1 - (1 - pressedScale) * (1 - (1 - k) * (1 - k));
  }

  // Release phase: after button is up (or second half of a short tap)
  const releaseStart = Math.max(span.upAt, span.downAt + pressIn);
  if (t >= releaseStart) {
    const releaseDur = Math.max(0.06, span.handEnd - releaseStart);
    const k = clamp01((t - releaseStart) / releaseDur);
    // Ease-out back to 1.0
    const eased = 1 - (1 - k) * (1 - k);
    return pressedScale + (1 - pressedScale) * eased;
  }

  return pressedScale;
}

/**
 * Builds an indexed cursor timeline from recorded InputEvents (with optional CursorSample fallback).
 * - Moving / hovering renders the arrow cursor ("arrow").
 * - Clicking / pressing renders the pointing hand cursor ("hand") with subtle press feedback & ripple.
 */
export function buildCursorTimeline(
  events: readonly InputEvent[],
  fallbackCursor: readonly CursorSample[] = [],
): CursorTimeline {
  const rawPositions: PosSample[] = [];
  for (const e of events) {
    if (e.k === "move" || e.k === "down" || e.k === "up") {
      rawPositions.push({ t: e.t, x: e.x, y: e.y });
    }
  }

  const positions =
    rawPositions.length > 0
      ? isSortedByTime(rawPositions)
        ? rawPositions
        : rawPositions.sort((a, b) => a.t - b.t)
      : isSortedByTime(fallbackCursor)
        ? fallbackCursor.map((c) => ({ t: c.t, x: c.x, y: c.y }))
        : [...fallbackCursor]
            .sort((a, b) => a.t - b.t)
            .map((c) => ({ t: c.t, x: c.x, y: c.y }));

  const spans = extractClickSpans(events);

  if (positions.length === 0) {
    return {
      hasData: false,
      at: () => null,
    };
  }

  return {
    hasData: true,
    at(t: number): CursorState | null {
      const pos = samplePosition(positions, t);
      if (!pos) return null;

      // Find the latest click span that has started at or before t
      let activeSpan: ClickSpan | null = null;
      let latestDownAt = -Infinity;

      for (let i = spans.length - 1; i >= 0; i--) {
        const s = spans[i]!;
        if (s.downAt <= t) {
          if (latestDownAt === -Infinity) latestDownAt = s.downAt;
          if (t <= s.handEnd) {
            activeSpan = s;
            break;
          }
          // Earlier spans could still overlap if a long hold happened, keep scanning only briefly
          if (t - s.downAt > MAX_UNMATCHED_HOLD_SEC + 5) break;
        }
      }

      const shape = activeSpan ? "hand" : "arrow";
      const scale = activeSpan ? computeClickScale(activeSpan, t) : 1;
      const sinceDown = latestDownAt > -Infinity ? t - latestDownAt : -1;
      const ripple =
        sinceDown >= 0 && sinceDown <= RIPPLE_DURATION_SEC
          ? sinceDown / RIPPLE_DURATION_SEC
          : -1;

      return {
        x: pos.x,
        y: pos.y,
        scale,
        shape,
        ripple,
      };
    },
  };
}
