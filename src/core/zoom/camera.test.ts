import { describe, expect, it } from "vitest";
import { pointLockedCenter, simulateCamera } from "./camera";
import { DEFAULT_ZOOM_PARAMS } from "../project/schema";

describe("camera", () => {
  it("point-locked center keeps focus at its unzoomed screen position", () => {
    const fx = 0.3;
    const fy = 0.4;
    const s = 2;
    const { cx, cy } = pointLockedCenter(fx, fy, s);
    // sampleUv = cx + (local - 0.5) / s  ⇒  local = 0.5 + (F - cx) * s
    // Point-lock keeps that local equal to F (not forced to screen center).
    const sx = 0.5 + (fx - cx) * s;
    const sy = 0.5 + (fy - cy) * s;
    expect(sx).toBeCloseTo(fx, 5);
    expect(sy).toBeCloseTo(fy, 5);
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

  it("scale and center are continuous frame-to-frame", () => {
    const segments = [
      {
        id: "1",
        start: 1,
        end: 4,
        scale: 2.5,
        focus: { x: 0.6, y: 0.4 } as const,
        source: "auto" as const,
      },
    ];
    const path = simulateCamera(segments, [], 6, 60, DEFAULT_ZOOM_PARAMS);
    for (let f = 1; f < path.length / 3; f++) {
      const i = f * 3;
      const p = (f - 1) * 3;
      expect(Math.abs(path[i]! - path[p]!)).toBeLessThan(0.08);
      expect(Math.abs(path[i + 1]! - path[p + 1]!)).toBeLessThan(0.08);
      expect(Math.abs(path[i + 2]! - path[p + 2]!)).toBeLessThan(0.15);
    }
  });
});
