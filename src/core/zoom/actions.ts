import type { InputEvent } from "../events/types";

export type ClickAction = {
  kind: "click";
  t: number;
  x: number;
  y: number;
};

export type DragAction = {
  kind: "drag";
  tStart: number;
  tEnd: number;
  x: number;
  y: number;
  bbox: { x0: number; y0: number; x1: number; y1: number };
};

export type TypingAction = {
  kind: "typing";
  tStart: number;
  tEnd: number;
  x: number;
  y: number;
};

export type Action = ClickAction | DragAction | TypingAction;

export type ActionOptions = {
  /** Pixel threshold in normalized space for a 1920-wide screen ≈ 6px → 6/1920 */
  clickMoveNorm?: number;
  typingGapSec?: number;
  typingLookbackSec?: number;
};

const DEFAULTS: Required<ActionOptions> = {
  clickMoveNorm: 6 / 1920,
  typingGapSec: 1,
  typingLookbackSec: 10,
};

function dist(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.hypot(dx, dy);
}

export function extractActions(events: InputEvent[], opts: ActionOptions = {}): Action[] {
  const o = { ...DEFAULTS, ...opts };
  const actions: Action[] = [];
  let down: { t: number; x: number; y: number } | null = null;
  let path: { t: number; x: number; y: number }[] = [];
  let maxMove = 0;

  const cursorAt = (t: number): { x: number; y: number } => {
    let last = { x: 0.5, y: 0.5 };
    for (const e of events) {
      if (e.t > t) break;
      if (e.k === "move" || e.k === "down" || e.k === "up") {
        last = { x: e.x, y: e.y };
      }
    }
    return last;
  };

  for (const e of events) {
    if (e.k === "down" && e.button === "left") {
      down = { t: e.t, x: e.x, y: e.y };
      path = [{ t: e.t, x: e.x, y: e.y }];
      maxMove = 0;
    } else if (e.k === "move" && down) {
      path.push({ t: e.t, x: e.x, y: e.y });
      maxMove = Math.max(maxMove, dist(down.x, down.y, e.x, e.y));
    } else if (e.k === "up" && e.button === "left" && down) {
      path.push({ t: e.t, x: e.x, y: e.y });
      maxMove = Math.max(maxMove, dist(down.x, down.y, e.x, e.y));
      if (maxMove < o.clickMoveNorm) {
        actions.push({ kind: "click", t: down.t, x: down.x, y: down.y });
      } else {
        let x0 = Infinity,
          y0 = Infinity,
          x1 = -Infinity,
          y1 = -Infinity;
        for (const p of path) {
          x0 = Math.min(x0, p.x);
          y0 = Math.min(y0, p.y);
          x1 = Math.max(x1, p.x);
          y1 = Math.max(y1, p.y);
        }
        const cx = (x0 + x1) / 2;
        const cy = (y0 + y1) / 2;
        actions.push({
          kind: "drag",
          tStart: down.t,
          tEnd: e.t,
          x: cx,
          y: cy,
          bbox: { x0, y0, x1, y1 },
        });
      }
      down = null;
      path = [];
      maxMove = 0;
    }
  }

  // Typing bursts
  const keyTimes = events.filter((e) => e.k === "key").map((e) => e.t);
  let i = 0;
  while (i < keyTimes.length) {
    const tStart = keyTimes[i]!;
    let tEnd = tStart;
    let j = i + 1;
    while (j < keyTimes.length && keyTimes[j]! - tEnd <= o.typingGapSec) {
      tEnd = keyTimes[j]!;
      j++;
    }
    // Focus: cursor at type-start by default. Prefer a recent click/drag only when
    // the caret is still in that region (or the click just happened) — otherwise
    // drag-select then type elsewhere would wrongly stay locked on the selection.
    const cursor = cursorAt(tStart);
    let focus = cursor;
    let best: { x: number; y: number; t: number } | null = null;
    for (const a of actions) {
      const at = a.kind === "click" ? a.t : a.kind === "drag" ? a.tEnd : a.tEnd;
      if (at > tStart) continue;
      if (tStart - at > o.typingLookbackSec) continue;
      if (!best || at > best.t) {
        best = { x: a.x, y: a.y, t: at };
      }
    }
    if (best) {
      const nearRegion = dist(cursor.x, cursor.y, best.x, best.y) < 0.08;
      const justClicked = tStart - best.t < 0.55;
      if (nearRegion || justClicked) {
        focus = { x: best.x, y: best.y };
      }
    }
    actions.push({ kind: "typing", tStart, tEnd, x: focus.x, y: focus.y });
    i = j;
  }

  actions.sort((a, b) => {
    const ta = a.kind === "click" ? a.t : a.tStart;
    const tb = b.kind === "click" ? b.t : b.tStart;
    return ta - tb;
  });

  return actions;
}
