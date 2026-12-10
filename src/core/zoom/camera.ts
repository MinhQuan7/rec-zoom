import { DEFAULT_ZOOM_PARAMS, type ZoomParams, type ZoomSegment } from "../project/schema";
import { buildCursorTrack, sortedByTime, type CursorSample } from "./cursorTrack";

export type { CursorSample } from "./cursorTrack";

export type CameraFrame = {
  cx: number;
  cy: number;
  scale: number;
};

/** Pan must outrun a moving pointer; zoom keeps its own (slower, calmer) spring. */
const PAN_FREQ_MIN = 1.5;
/** Shortest anticipation so the camera is already there when the click lands. */
const MIN_LOOKAHEAD = 0.3;

type Point = { x: number; y: number };

/**
 * Walks the click/selection samples forward in time (simulation is monotonic).
 * Hover-only motion is never seen here, so it cannot move the camera.
 */
function interactionCursor(cursor: CursorSample[]) {
  const acts = sortedByTime(cursor.filter((c) => c.act));
  let k = 0;
  const seek = (t: number) => {
    while (k < acts.length && acts[k]!.t < t) k++;
  };
  return {
    /** Upcoming interaction within `lookAhead`, else the latest one since `since`. */
    interest(t: number, lookAhead: number, since: number): Point | null {
      seek(t);
      const next = acts[k];
      if (next && next.t <= t + lookAhead) return next;
      const prev = acts[k - 1];
      return prev && prev.t >= since ? prev : null;
    },
    firstBetween(t0: number, t1: number): Point | null {
      seek(t0);
      const next = acts[k];
      return next && next.t <= t1 ? next : null;
    },
  };
}

/** Critically damped spring toward target. */
function springStep(
  pos: number,
  vel: number,
  target: number,
  freq: number,
  dt: number,
): { pos: number; vel: number } {
  // Exact critically-damped analytic step for mass=1, zeta=1
  const omega = freq * 2 * Math.PI;
  const dx = pos - target;
  const exp = Math.exp(-omega * dt);
  const newPos = target + (dx + (vel + omega * dx) * dt) * exp;
  const newVel = (vel - omega * (vel + omega * dx) * dt) * exp;
  return { pos: newPos, vel: newVel };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/**
 * Zoom framing: put focus as close to viewport center as possible while keeping
 * the framed window fully covered by video (no empty gradient holes).
 *
 * WebGL: sampleUv = cam + (local - 0.5) / s — cam is the content point at center.
 * Cover-clamp: half = 0.5/s so the scaled viewport stays inside [0,1].
 */
export function focusCenteredCamera(fx: number, fy: number, scale: number = 1): { cx: number; cy: number } {
  const s = Math.max(scale, 1);
  const half = 0.5 / s;
  return {
    cx: clamp(fx, half, 1 - half),
    cy: clamp(fy, half, 1 - half),
  };
}

/** @deprecated Use focusCenteredCamera — kept for call-site compatibility. */
export const pointLockedCenter = focusCenteredCamera;

function segmentAt(segments: ZoomSegment[], t: number): ZoomSegment | null {
  for (const s of segments) {
    if (t >= s.start && t <= s.end) return s;
  }
  return null;
}

/**
 * Where the camera wants to be inside a zoom segment.
 *
 * Sticky: hold the previous position, and push it only far enough that the
 * current/upcoming click or selection point sits inside the central safe box
 * (`deadzone` fraction of the zoomed viewport). Hovering never moves it.
 */
function frameTarget(
  seg: ZoomSegment,
  interest: Point | null,
  follow: Point,
  deadzone: number,
): Point {
  const s = Math.max(seg.scale, 1);
  const half = 0.5 / s;
  let x = follow.x;
  let y = follow.y;
  if (interest) {
    const safe = half * clamp(deadzone, 0.2, 0.95);
    x = clamp(x, interest.x - safe, interest.x + safe);
    y = clamp(y, interest.y - safe, interest.y + safe);
  }
  return { x: clamp(x, half, 1 - half), y: clamp(y, half, 1 - half) };
}

/**
 * Soft asymptote toward limit without hard-zeroing velocity (avoids jerk).
 * Pulls log-space scale back when it crosses the limit by a tiny epsilon.
 */
function softLimitLog(
  logScale: number,
  logVel: number,
  limitLog: number,
  approachingUp: boolean,
): { logScale: number; logVel: number } {
  if (approachingUp && logScale > limitLog) {
    const over = logScale - limitLog;
    return { logScale: limitLog + over * 0.15, logVel: Math.min(logVel, 0) * 0.5 };
  }
  if (!approachingUp && logScale < limitLog) {
    const under = limitLog - logScale;
    return { logScale: limitLog - under * 0.15, logVel: Math.max(logVel, 0) * 0.5 };
  }
  return { logScale, logVel };
}

/**
 * Simulate camera path. Returns Float32Array length frames*3: cx, cy, scale.
 */
export function simulateCamera(
  segments: ZoomSegment[],
  cursor: CursorSample[],
  durationSec: number,
  fps: number,
  params: ZoomParams = DEFAULT_ZOOM_PARAMS,
): Float32Array {
  const frames = Math.max(1, Math.ceil(durationSec * fps));
  const out = new Float32Array(frames * 3);
  const simDt = 1 / 240;
  const inFreq = 1 / Math.max(0.05, params.zoomInSec);
  const outFreq = 1 / Math.max(0.05, params.zoomOutSec);
  const track = buildCursorTrack(cursor, durationSec);
  const acts = interactionCursor(cursor);
  const lookAhead = Math.max(MIN_LOOKAHEAD, params.leadIn);

  let scale = 1;
  let fx = 0.5;
  let fy = 0.5;
  let fxVel = 0;
  let fyVel = 0;
  let logScale = 0;
  let logVel = 0;
  let follow = { x: 0.5, y: 0.5 };
  let prevSeg: ZoomSegment | null = null;

  let simT = 0;
  let frameIdx = 0;
  let nextFrameT = 0;

  const writeFrame = () => {
    if (frameIdx >= frames) return;
    const { cx, cy } = focusCenteredCamera(fx, fy, scale);
    const i = frameIdx * 3;
    out[i] = cx;
    out[i + 1] = cy;
    out[i + 2] = scale;
    frameIdx++;
    nextFrameT = frameIdx / fps;
  };

  writeFrame();

  while (frameIdx < frames) {
    const seg = segmentAt(segments, simT);
    const targetScale = seg ? seg.scale : 1;
    const targetLog = Math.log(targetScale);
    const zoomingIn = targetScale >= scale;
    const freq = zoomingIn ? inFreq : outFreq;

    let focusTarget = { x: 0.5, y: 0.5 };
    if (seg) {
      if (seg !== prevSeg) {
        // Fixed focus seeds at its anchor; "auto" at its first interaction (pointer as fallback)
        follow =
          seg.focus !== "auto"
            ? seg.focus
            : (acts.firstBetween(simT, seg.end) ?? track.at(simT));
      }
      const interest = acts.interest(simT, lookAhead, seg.start);
      focusTarget = frameTarget(seg, interest, follow, params.deadzone);
      follow = focusTarget;
    }
    prevSeg = seg;

    const sLog = springStep(logScale, logVel, targetLog, freq, simDt);
    logScale = sLog.pos;
    logVel = sLog.vel;

    // Soft asymptote at the target in the direction of travel only: a lower back-to-back
    // segment must be eased down into, not treated as a ceiling and snapped to
    const limited = softLimitLog(logScale, logVel, targetLog, zoomingIn);
    logScale = limited.logScale;
    logVel = limited.logVel;
    scale = Math.exp(logScale);
    // Hard ceiling/floor for safety (position only; keep residual vel damped)
    if (zoomingIn && scale > targetScale) {
      scale = targetScale;
      logScale = targetLog;
      logVel = Math.min(0, logVel) * 0.6;
    }
    if (!zoomingIn && scale < targetScale) {
      scale = targetScale;
      logScale = targetLog;
      logVel = Math.max(0, logVel) * 0.6;
    }

    const panFreq = Math.max(PAN_FREQ_MIN, freq);
    const sx = springStep(fx, fxVel, focusTarget.x, panFreq, simDt);
    const sy = springStep(fy, fyVel, focusTarget.y, panFreq, simDt);
    fx = sx.pos;
    fy = sy.pos;
    fxVel = sx.vel;
    fyVel = sy.vel;

    simT += simDt;
    while (frameIdx < frames && simT >= nextFrameT - 1e-9) {
      writeFrame();
    }
  }

  return out;
}

export function readCamera(path: Float32Array, frame: number): CameraFrame {
  const i = Math.max(0, Math.min(Math.floor(frame), path.length / 3 - 1)) * 3;
  return { cx: path[i]!, cy: path[i + 1]!, scale: path[i + 2]! };
}
