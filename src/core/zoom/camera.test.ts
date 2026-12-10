import { describe, expect, it } from "vitest";
import { focusCenteredCamera, simulateCamera } from "./camera";
import { DEFAULT_ZOOM_PARAMS } from "../project/schema";

/** WebGL local screen position of focus F given camera center. */
function screenOfFocus(fx: number, fy: number, cx: number, cy: number, s: number) {
  return {
    sx: 0.5 + (fx - cx) * s,
    sy: 0.5 + (fy - cy) * s,
  };
}

/** Viewport corners in content UV must stay inside [0,1] (frame stays filled). */
function viewportInsideVideo(cx: number, cy: number, s: number) {
  const half = 0.5 / s;
  return {
    x0: cx - half,
    x1: cx + half,
    y0: cy - half,
    y1: cy + half,
  };
}

describe("camera", () => {
  it("centers safe-zone focus in the viewport", () => {
    const fx = 0.4;
    const fy = 0.45;
    const s = 2;
    const { cx, cy } = focusCenteredCamera(fx, fy, s);
    expect(cx).toBeCloseTo(fx, 5);
    expect(cy).toBeCloseTo(fy, 5);
    const { sx, sy } = screenOfFocus(fx, fy, cx, cy, s);
    expect(sx).toBeCloseTo(0.5, 5);
    expect(sy).toBeCloseTo(0.5, 5);
  });

  it("keeps framed window fully covered when focus is near the edge", () => {
    const fx = 0.45;
    const fy = 0.92;
    const s = 2.5;
    const { cx, cy } = focusCenteredCamera(fx, fy, s);
    const view = viewportInsideVideo(cx, cy, s);
    expect(view.x0).toBeGreaterThanOrEqual(-1e-9);
    expect(view.y0).toBeGreaterThanOrEqual(-1e-9);
    expect(view.x1).toBeLessThanOrEqual(1 + 1e-9);
    expect(view.y1).toBeLessThanOrEqual(1 + 1e-9);
    // Focus pulled as close to center as cover allows
    const { sy } = screenOfFocus(fx, fy, cx, cy, s);
    expect(sy).toBeGreaterThan(0.5);
    expect(sy).toBeLessThanOrEqual(0.5 + (0.92 - (1 - 0.5 / s)) * s + 1e-6);
  });

  it("at scale 1 camera sits at frame center", () => {
    const { cx, cy } = focusCenteredCamera(0.2, 0.9, 1);
    expect(cx).toBeCloseTo(0.5, 5);
    expect(cy).toBeCloseTo(0.5, 5);
  });

  it("does not overshoot target scale", () => {
    const segments = [
      {
        id: "1",
        start: 0.5,
        end: 3,
        scale: 2,
        focus: { x: 0.4, y: 0.5 } as const,
        source: "auto" as const,
      },
    ];
    const path = simulateCamera(segments, [], 5, 60, DEFAULT_ZOOM_PARAMS);
    for (let i = 0; i < path.length; i += 3) {
      expect(path[i + 2]!).toBeLessThanOrEqual(2 + 1e-3);
      expect(path[i + 2]!).toBeGreaterThanOrEqual(1 - 1e-3);
    }
  });

  it("scale and center are continuous frame-to-frame (anti-jerk)", () => {
    const segments = [
      {
        id: "1",
        start: 1,
        end: 4,
        scale: 2.5,
        focus: { x: 0.6, y: 0.75 } as const,
        source: "auto" as const,
      },
    ];
    const path = simulateCamera(segments, [], 6, 60, DEFAULT_ZOOM_PARAMS);
    let maxDScale = 0;
    for (let f = 1; f < path.length / 3; f++) {
      const i = f * 3;
      const p = (f - 1) * 3;
      expect(Math.abs(path[i]! - path[p]!)).toBeLessThan(0.04);
      expect(Math.abs(path[i + 1]! - path[p + 1]!)).toBeLessThan(0.04);
      const ds = Math.abs(path[i + 2]! - path[p + 2]!);
      maxDScale = Math.max(maxDScale, ds);
      expect(ds).toBeLessThan(0.08);
    }
    expect(maxDScale).toBeGreaterThan(0.001);
  });

  it("eases down into a back-to-back segment with a lower scale (no snap)", () => {
    const segments = [
      { id: "1", start: 0.2, end: 3, scale: 2.4, focus: { x: 0.4, y: 0.5 } as const, source: "auto" as const },
      { id: "2", start: 3, end: 6, scale: 1.5, focus: { x: 0.5, y: 0.5 } as const, source: "auto" as const },
    ];
    const path = simulateCamera(segments, [], 7, 60, DEFAULT_ZOOM_PARAMS);
    for (let f = 1; f < path.length / 3; f++) {
      expect(Math.abs(path[f * 3 + 2]! - path[(f - 1) * 3 + 2]!)).toBeLessThan(0.05);
    }
    expect(path[Math.floor(5.5 * 60) * 3 + 2]!).toBeCloseTo(1.5, 2);
  });

  const holdSeg = [
    {
      id: "1",
      start: 0.2,
      end: 7,
      scale: 2,
      focus: { x: 0.3, y: 0.5 } as const,
      source: "auto" as const,
    },
  ];
  const sampleAt = (path: Float32Array, sec: number) => {
    const i = Math.floor(sec * 60) * 3;
    return { cx: path[i]!, cy: path[i + 1]!, s: path[i + 2]! };
  };

  it("hover-only pointer motion does not move the camera", () => {
    const cursor = [
      { t: 0, x: 0.3, y: 0.5 },
      { t: 2, x: 0.3, y: 0.5 },
      { t: 2.5, x: 0.85, y: 0.6 },
      { t: 7, x: 0.85, y: 0.6 },
    ];
    const path = simulateCamera(holdSeg, cursor, 7, 60, DEFAULT_ZOOM_PARAMS);
    for (const sec of [1.8, 3, 5, 6.5]) {
      expect(sampleAt(path, sec).cx).toBeCloseTo(0.3, 2);
      expect(sampleAt(path, sec).cy).toBeCloseTo(0.5, 2);
    }
  });

  it("moves to a later click before it lands, then holds there", () => {
    const cursor = [
      { t: 0, x: 0.3, y: 0.5 },
      { t: 2, x: 0.3, y: 0.5 },
      { t: 2.5, x: 0.85, y: 0.6 },
      { t: 4, x: 0.85, y: 0.6, act: true },
      { t: 4.05, x: 0.85, y: 0.6, act: true },
      { t: 5, x: 0.2, y: 0.3 }, // hover away afterwards
      { t: 7, x: 0.2, y: 0.3 },
    ];
    const path = simulateCamera(holdSeg, cursor, 7, 60, DEFAULT_ZOOM_PARAMS);
    // Before the look-ahead window opens: still parked on the anchor
    expect(sampleAt(path, 2.9).cx).toBeCloseTo(0.3, 2);

    const safe = 0.5 * DEFAULT_ZOOM_PARAMS.deadzone + 0.02;
    for (const sec of [4.0, 5.5, 6.8]) {
      const c = sampleAt(path, sec);
      const { sx, sy } = screenOfFocus(0.85, 0.6, c.cx, c.cy, c.s);
      expect(Math.abs(sx - 0.5)).toBeLessThanOrEqual(safe);
      expect(Math.abs(sy - 0.5)).toBeLessThanOrEqual(safe);
    }
  });

  it("follows a selection drag live", () => {
    const cursor = Array.from({ length: 61 }, (_, k) => ({
      t: 2 + k / 60,
      x: 0.3 + 0.5 * (k / 60),
      y: 0.5,
      act: true,
    }));
    const path = simulateCamera(holdSeg, cursor, 7, 60, DEFAULT_ZOOM_PARAMS);
    const c = sampleAt(path, 3.5);
    const { sx } = screenOfFocus(0.8, 0.5, c.cx, c.cy, c.s);
    expect(Math.abs(sx - 0.5)).toBeLessThanOrEqual(0.5 * DEFAULT_ZOOM_PARAMS.deadzone + 0.02);
  });

  it("small pointer jitter inside the safe box does not move the camera", () => {
    const segments = [
      {
        id: "1",
        start: 0.2,
        end: 5,
        scale: 2,
        focus: { x: 0.5, y: 0.5 } as const,
        source: "auto" as const,
      },
    ];
    const cursor = Array.from({ length: 300 }, (_, k) => ({
      t: k / 60,
      x: 0.5 + 0.04 * Math.sin(k / 3),
      y: 0.5 + 0.04 * Math.cos(k / 4),
    }));
    const path = simulateCamera(segments, cursor, 5, 60, DEFAULT_ZOOM_PARAMS);
    for (let f = 120; f < 280; f++) {
      expect(path[f * 3]!).toBeCloseTo(0.5, 3);
      expect(path[f * 3 + 1]!).toBeCloseTo(0.5, 3);
    }
  });

  it("settled zoom keeps frame covered and focus near viewport center", () => {
    const focus = { x: 0.42, y: 0.55 } as const;
    const segments = [
      {
        id: "1",
        start: 0.2,
        end: 5,
        scale: 2.2,
        focus,
        source: "auto" as const,
      },
    ];
    const path = simulateCamera(segments, [], 5, 60, DEFAULT_ZOOM_PARAMS);
    const frame = Math.floor(3.0 * 60);
    const i = frame * 3;
    const cx = path[i]!;
    const cy = path[i + 1]!;
    const s = path[i + 2]!;
    const view = viewportInsideVideo(cx, cy, s);
    expect(view.x0).toBeGreaterThanOrEqual(-1e-6);
    expect(view.y0).toBeGreaterThanOrEqual(-1e-6);
    expect(view.x1).toBeLessThanOrEqual(1 + 1e-6);
    expect(view.y1).toBeLessThanOrEqual(1 + 1e-6);
    const { sx, sy } = screenOfFocus(focus.x, focus.y, cx, cy, s);
    expect(sx).toBeCloseTo(0.5, 2);
    expect(sy).toBeCloseTo(0.5, 2);
  });
});
