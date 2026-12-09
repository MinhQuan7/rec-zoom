import type { InputEvent } from "../events/types";

export type CursorSample = {
  t: number;
  x: number;
  y: number;
  /** Real interaction: button press/release, or moving while the left button is held (selecting). */
  act?: boolean;
};

export type CursorTrack = {
  hasData: boolean;
  /** Smoothed cursor with look-ahead (offline: we know where the pointer is going). */
  at(t: number): { x: number; y: number };
};

const GRID_HZ = 120;
/** Hold-last instead of interpolating across long pauses in the event stream. */
const MAX_INTERP_GAP = 0.25;

/** Pointer path for preview/export, tagging samples that are actual clicks or selections. */
export function cursorPathFromEvents(events: InputEvent[]): CursorSample[] {
  const out: CursorSample[] = [];
  let leftHeld = false;
  for (const e of events) {
    if (e.k === "down" || e.k === "up") {
      out.push({ t: e.t, x: e.x, y: e.y, act: true });
      if (e.button === "left") leftHeld = e.k === "down";
    } else if (e.k === "move") {
      out.push(leftHeld ? { t: e.t, x: e.x, y: e.y, act: true } : { t: e.t, x: e.x, y: e.y });
    }
  }
  return out;
}

export type TrackOptions = {
  lookBehind?: number;
  lookAhead?: number;
};

/**
 * Resample the raw pointer log onto a fixed grid once (O(n)), then answer
 * smoothed queries in O(1) via prefix sums. Keeps camera simulation linear.
 */
export function buildCursorTrack(
  cursor: CursorSample[],
  durationSec: number,
  opts: TrackOptions = {},
): CursorTrack {
  const lookBehind = opts.lookBehind ?? 0.12;
  const lookAhead = opts.lookAhead ?? 0.3;

  if (cursor.length === 0) {
    return { hasData: false, at: () => ({ x: 0.5, y: 0.5 }) };
  }

  const samples = sortedByTime(cursor);
  const n = Math.max(2, Math.ceil(Math.max(durationSec, 0.1) * GRID_HZ) + 1);
  const xs = new Float32Array(n);
  const ys = new Float32Array(n);

  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = i / GRID_HZ;
    while (j + 1 < samples.length && samples[j + 1]!.t <= t) j++;
    const a = samples[j]!;
    if (t <= a.t) {
      xs[i] = a.x;
      ys[i] = a.y;
      continue;
    }
    const b = samples[j + 1];
    if (b && b.t - a.t > 1e-6 && b.t - a.t <= MAX_INTERP_GAP) {
      const k = (t - a.t) / (b.t - a.t);
      xs[i] = a.x + (b.x - a.x) * k;
      ys[i] = a.y + (b.y - a.y) * k;
    } else {
      xs[i] = a.x;
      ys[i] = a.y;
    }
  }

  const px = new Float64Array(n + 1);
  const py = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    px[i + 1] = px[i]! + xs[i]!;
    py[i + 1] = py[i]! + ys[i]!;
  }

  const idx = (t: number) => Math.min(n - 1, Math.max(0, Math.floor(t * GRID_HZ)));

  return {
    hasData: true,
    at(t) {
      const i0 = idx(t - lookBehind);
      const i1 = idx(t + lookAhead);
      const count = i1 - i0 + 1;
      return {
        x: (px[i1 + 1]! - px[i0]!) / count,
        y: (py[i1 + 1]! - py[i0]!) / count,
      };
    },
  };
}

export function sortedByTime<T extends { t: number }>(items: T[]): T[] {
  for (let i = 1; i < items.length; i++) {
    if (items[i]!.t < items[i - 1]!.t) return [...items].sort((a, b) => a.t - b.t);
  }
  return items;
}
