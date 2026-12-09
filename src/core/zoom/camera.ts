import { DEFAULT_ZOOM_PARAMS, type ZoomParams, type ZoomSegment } from "../project/schema";

export type CursorSample = { t: number; x: number; y: number };

export type CameraFrame = {
  cx: number;
  cy: number;
  scale: number;
};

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
 * Point-locked zoom: keep focus F screen-stable while scaling around center.
 * center = F - (F - C0) / s  with C0 = 0.5
 */
export function pointLockedCenter(fx: number, fy: number, scale: number): { cx: number; cy: number } {
  const c0 = 0.5;
  let cx = fx - (fx - c0) / scale;
  let cy = fy - (fy - c0) / scale;
  // Clamp viewport inside [0,1]
  const half = 0.5 / scale;
  cx = clamp(cx, half, 1 - half);
  cy = clamp(cy, half, 1 - half);
  return { cx, cy };
}

function segmentAt(segments: ZoomSegment[], t: number): ZoomSegment | null {
  for (const s of segments) {
    if (t >= s.start && t <= s.end) return s;
  }
  return null;
}

function focusAt(
  seg: ZoomSegment | null,
  cursor: CursorSample[],
  t: number,
  deadzone: number,
  currentFocus: { x: number; y: number },
): { x: number; y: number } {
  if (!seg) return { x: 0.5, y: 0.5 };
  let target =
    seg.focus === "auto"
      ? sampleCursor(cursor, t)
      : { x: seg.focus.x, y: seg.focus.y };

  // Deadzone relative to current camera focus
  const dx = target.x - currentFocus.x;
  const dy = target.y - currentFocus.y;
  const limit = (0.5 * deadzone) / (seg.scale || 1);
  if (Math.abs(dx) < limit && Math.abs(dy) < limit) {
    return currentFocus;
  }
  return target;
}

function sampleCursor(cursor: CursorSample[], t: number): { x: number; y: number } {
  if (cursor.length === 0) return { x: 0.5, y: 0.5 };
  let last = cursor[0]!;
  for (const c of cursor) {
    if (c.t > t) break;
    last = c;
  }
  return { x: last.x, y: last.y };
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

  let scale = 1;
  let fx = 0.5;
  let fy = 0.5;
  let fxVel = 0;
  let fyVel = 0;
  let logScale = 0;
  let logVel = 0;

  let simT = 0;
  let frameIdx = 0;
  let nextFrameT = 0;

  const writeFrame = () => {
    if (frameIdx >= frames) return;
    const { cx, cy } = pointLockedCenter(fx, fy, scale);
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
    const freq = targetScale >= scale ? inFreq : outFreq;

    const focusTarget = focusAt(seg, cursor, simT, params.deadzone, { x: fx, y: fy });
    const sLog = springStep(logScale, logVel, targetLog, freq, simDt);
    logScale = sLog.pos;
    logVel = sLog.vel;
    scale = Math.exp(logScale);
    // Soft clamp — critically damped shouldn't overshoot much; hard cap for safety
    if (seg && scale > seg.scale + 1e-4) {
      scale = seg.scale;
      logScale = targetLog;
      logVel = Math.min(0, logVel);
    }
    if (!seg && scale < 1) {
      scale = 1;
      logScale = 0;
      logVel = Math.max(0, logVel);
    }

    const panFreq = freq * 0.85;
    const sx = springStep(fx, fxVel, focusTarget.x, panFreq, simDt);
    const sy = springStep(fy, fyVel, focusTarget.y, panFreq, simDt);
    // Pan speed clamp
    const maxStep = 0.35 * simDt;
    fx = fx + clamp(sx.pos - fx, -maxStep, maxStep);
    fy = fy + clamp(sy.pos - fy, -maxStep, maxStep);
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
