import { describe, expect, it } from "vitest";
import { extractActions } from "./actions";
import { generateSegments } from "./generate";
import { DEFAULT_ZOOM_PARAMS } from "../project/schema";
import type { InputEvent } from "../events/types";

describe("generateSegments", () => {
  it("starts zoom before the click (lead-in)", () => {
    const events: InputEvent[] = [
      { t: 2.0, k: "down", button: "left", x: 0.4, y: 0.5 },
      { t: 2.05, k: "up", button: "left", x: 0.4, y: 0.5 },
    ];
    const actions = extractActions(events);
    const segs = generateSegments(actions, 10, DEFAULT_ZOOM_PARAMS);
    expect(segs).toHaveLength(1);
    // At least the full lead-in; short click segments grow backwards to meet minDuration
    expect(segs[0]!.start).toBeLessThanOrEqual(2.0 - DEFAULT_ZOOM_PARAMS.leadIn + 1e-6);
    expect(segs[0]!.end - segs[0]!.start).toBeGreaterThanOrEqual(DEFAULT_ZOOM_PARAMS.minDuration - 1e-6);
  });

  it("merges quick clicks in the same spot without zoom-out gap", () => {
    const events: InputEvent[] = [
      { t: 1.0, k: "down", button: "left", x: 0.4, y: 0.5 },
      { t: 1.02, k: "up", button: "left", x: 0.4, y: 0.5 },
      { t: 2.0, k: "down", button: "left", x: 0.45, y: 0.54 },
      { t: 2.02, k: "up", button: "left", x: 0.45, y: 0.54 },
    ];
    const actions = extractActions(events);
    const segs = generateSegments(actions, 20, {
      ...DEFAULT_ZOOM_PARAMS,
      mergeGap: 2.5,
    });
    expect(segs).toHaveLength(1);
    expect(segs[0]!.end).toBeGreaterThan(2.0);
  });

  it("retargets merged focus to the later action so camera pans", () => {
    const events: InputEvent[] = [
      { t: 1.0, k: "down", button: "left", x: 0.2, y: 0.5 },
      { t: 1.05, k: "move", x: 0.35, y: 0.5 },
      { t: 1.1, k: "up", button: "left", x: 0.35, y: 0.5 },
      { t: 2.0, k: "move", x: 0.8, y: 0.35 },
      { t: 2.1, k: "key" },
      { t: 2.2, k: "key" },
    ];
    const actions = extractActions(events);
    const segs = generateSegments(actions, 20, {
      ...DEFAULT_ZOOM_PARAMS,
      mergeGap: 2.5,
    });
    expect(segs.length).toBeGreaterThanOrEqual(1);
    const last = segs[segs.length - 1]!;
    expect(last.focus).not.toBe("auto");
    if (last.focus !== "auto") {
      // Must follow typing region, not stay on drag bbox
      expect(last.focus.x).toBeGreaterThan(0.6);
    }
  });

  it("splits far focus jumps so zoom can breathe out then in", () => {
    const events: InputEvent[] = [
      { t: 1.0, k: "down", button: "left", x: 0.15, y: 0.2 },
      { t: 1.02, k: "up", button: "left", x: 0.15, y: 0.2 },
      { t: 4.0, k: "down", button: "left", x: 0.85, y: 0.8 },
      { t: 4.02, k: "up", button: "left", x: 0.85, y: 0.8 },
    ];
    const actions = extractActions(events);
    const segs = generateSegments(actions, 20, {
      ...DEFAULT_ZOOM_PARAMS,
      mergeGap: 2.5,
      holdAfter: 0.8,
      leadIn: 0.5,
    });
    expect(segs.length).toBeGreaterThanOrEqual(2);
    // Gap between segments allows scale spring back toward 1
    expect(segs[1]!.start).toBeGreaterThan(segs[0]!.end);
  });

  it("merged actions keep every action inside the frame", () => {
    // Selection, then a click just below it
    const events: InputEvent[] = [
      { t: 1.0, k: "down", button: "left", x: 0.3, y: 0.4 },
      { t: 1.3, k: "move", x: 0.5, y: 0.4 },
      { t: 1.5, k: "up", button: "left", x: 0.5, y: 0.4 },
      { t: 2.5, k: "down", button: "left", x: 0.45, y: 0.5 },
      { t: 2.52, k: "up", button: "left", x: 0.45, y: 0.5 },
    ];
    const segs = generateSegments(extractActions(events), 20, DEFAULT_ZOOM_PARAMS);
    expect(segs).toHaveLength(1);
    const seg = segs[0]!;
    if (seg.focus === "auto") throw new Error("expected fixed focus");
    const half = 0.5 / seg.scale;
    for (const p of [
      { x: 0.3, y: 0.4 },
      { x: 0.5, y: 0.4 },
      { x: 0.45, y: 0.5 },
    ]) {
      expect(Math.abs(p.x - seg.focus.x)).toBeLessThan(half);
      expect(Math.abs(p.y - seg.focus.y)).toBeLessThan(half);
    }
  });

  it("caps tiny drag selections instead of diving to max zoom", () => {
    const events: InputEvent[] = [
      { t: 1.0, k: "down", button: "left", x: 0.5, y: 0.5 },
      { t: 1.1, k: "move", x: 0.53, y: 0.5 },
      { t: 1.2, k: "up", button: "left", x: 0.53, y: 0.5 },
    ];
    const segs = generateSegments(extractActions(events), 10, DEFAULT_ZOOM_PARAMS);
    expect(segs[0]!.scale).toBeLessThan(DEFAULT_ZOOM_PARAMS.maxScale);
    expect(segs[0]!.scale).toBeLessThanOrEqual(DEFAULT_ZOOM_PARAMS.defaultScale * 1.2 + 1e-6);
  });

  it("releases zoom right after a click so its outcome is visible", () => {
    const events: InputEvent[] = [
      { t: 3.0, k: "down", button: "left", x: 0.4, y: 0.5 },
      { t: 3.05, k: "up", button: "left", x: 0.4, y: 0.5 },
    ];
    const segs = generateSegments(extractActions(events), 20, DEFAULT_ZOOM_PARAMS);
    expect(segs).toHaveLength(1);
    expect(segs[0]!.end).toBeLessThanOrEqual(3.0 + 0.35);
    expect(segs[0]!.start).toBeLessThan(3.0 - DEFAULT_ZOOM_PARAMS.leadIn + 1e-6);
  });

  it("stays zoomed between nearby clicks too close for a full zoom-out (no out/in dip)", () => {
    const events: InputEvent[] = [
      { t: 2.0, k: "down", button: "left", x: 0.4, y: 0.5 },
      { t: 2.02, k: "up", button: "left", x: 0.4, y: 0.5 },
      { t: 4.2, k: "down", button: "left", x: 0.45, y: 0.5 },
      { t: 4.22, k: "up", button: "left", x: 0.45, y: 0.5 },
    ];
    const segs = generateSegments(extractActions(events), 20, DEFAULT_ZOOM_PARAMS);
    expect(segs).toHaveLength(1);
    expect(segs[0]!.start).toBeLessThan(2.0);
    expect(segs[0]!.end).toBeGreaterThan(4.2);
  });

  it("zooms out fully between clicks with enough time in between", () => {
    const events: InputEvent[] = [
      { t: 2.0, k: "down", button: "left", x: 0.4, y: 0.5 },
      { t: 2.02, k: "up", button: "left", x: 0.4, y: 0.5 },
      { t: 6.0, k: "down", button: "left", x: 0.45, y: 0.5 },
      { t: 6.02, k: "up", button: "left", x: 0.45, y: 0.5 },
    ];
    const segs = generateSegments(extractActions(events), 20, DEFAULT_ZOOM_PARAMS);
    expect(segs).toHaveLength(2);
    expect(segs[1]!.start - segs[0]!.end).toBeGreaterThanOrEqual(DEFAULT_ZOOM_PARAMS.zoomOutSec);
  });

  it("click then a far click 2s later: stays zoomed out instead of a quick out/in", () => {
    const events: InputEvent[] = [
      { t: 1.0, k: "down", button: "left", x: 0.1, y: 0.5 },
      { t: 1.02, k: "up", button: "left", x: 0.1, y: 0.5 },
      { t: 3.0, k: "down", button: "left", x: 0.9, y: 0.5 },
      { t: 3.02, k: "up", button: "left", x: 0.9, y: 0.5 },
    ];
    const segs = generateSegments(extractActions(events), 20, DEFAULT_ZOOM_PARAMS);
    expect(segs).toHaveLength(1);
    expect(segs[0]!.end).toBeLessThanOrEqual(1.0 + 0.35);
  });

  it("never leaves a gap too short for a full zoom-out between auto segments", () => {
    // Busy session: clicks hopping around the screen every 0.7–2.6 s, plus some typing
    const spots = [
      [0.05, 0.2], [0.93, 0.37], [0.07, 0.16], [0.16, 0.24], [0.27, 0.64], [0.39, 0.42],
      [0.06, 0.37], [0.19, 0.3], [0.38, 0.29], [0.26, 0.31], [0.05, 0.44], [0.71, 0.99],
    ] as const;
    const steps = [1.4, 2.2, 0.7, 1.9, 2.6, 1.1, 1.6, 0.9, 2.3, 1.2, 2.0, 1.5];
    const events: InputEvent[] = [];
    let t = 1;
    spots.forEach(([x, y], i) => {
      events.push({ t, k: "down", button: "left", x, y }, { t: t + 0.03, k: "up", button: "left", x, y });
      if (i % 4 === 2) for (let k = 1; k <= 4; k++) events.push({ t: t + 0.3 * k, k: "key" });
      t += steps[i]!;
    });
    const segs = generateSegments(extractActions(events), t + 3, DEFAULT_ZOOM_PARAMS);
    for (let i = 1; i < segs.length; i++) {
      const gap = segs[i]!.start - segs[i - 1]!.end;
      expect(gap <= 1e-6 || gap >= DEFAULT_ZOOM_PARAMS.zoomOutSec).toBe(true);
    }
  });

  it("a click after typing cuts the typing hold short", () => {
    const events: InputEvent[] = [
      { t: 1.0, k: "move", x: 0.4, y: 0.5 },
      { t: 1.1, k: "key" },
      { t: 1.5, k: "key" },
      { t: 2.0, k: "down", button: "left", x: 0.45, y: 0.52 },
      { t: 2.02, k: "up", button: "left", x: 0.45, y: 0.52 },
    ];
    const segs = generateSegments(extractActions(events), 20, DEFAULT_ZOOM_PARAMS);
    expect(segs).toHaveLength(1);
    expect(segs[0]!.end).toBeLessThanOrEqual(2.0 + 0.35);
  });

  it("stays zoomed when typing follows a click into a field", () => {
    const events: InputEvent[] = [
      { t: 2.0, k: "down", button: "left", x: 0.4, y: 0.5 },
      { t: 2.02, k: "up", button: "left", x: 0.4, y: 0.5 },
      { t: 2.6, k: "key" },
      { t: 3.0, k: "key" },
    ];
    const segs = generateSegments(extractActions(events), 20, DEFAULT_ZOOM_PARAMS);
    expect(segs).toHaveLength(1);
    expect(segs[0]!.end).toBeGreaterThan(3.0);
  });

  it("click then a click elsewhere 1s later: zooms out instead of framing both", () => {
    const events: InputEvent[] = [
      { t: 1.0, k: "down", button: "left", x: 0.3, y: 0.5 },
      { t: 1.02, k: "up", button: "left", x: 0.3, y: 0.5 },
      { t: 2.0, k: "down", button: "left", x: 0.7, y: 0.5 },
      { t: 2.02, k: "up", button: "left", x: 0.7, y: 0.5 },
    ];
    const segs = generateSegments(extractActions(events), 20, DEFAULT_ZOOM_PARAMS);
    expect(segs).toHaveLength(1);
    expect(segs[0]!.end).toBeLessThanOrEqual(1.0 + 0.35);
  });

  it("click that opens a dialog, then a quick click on it: never frames the midpoint", () => {
    // Real capture: delete icon at the far right, then the dialog's confirm button 0.7s later
    const events: InputEvent[] = [
      { t: 52.55, k: "down", button: "left", x: 0.93, y: 0.375 },
      { t: 52.64, k: "up", button: "left", x: 0.93, y: 0.375 },
      { t: 53.27, k: "down", button: "left", x: 0.561, y: 0.612 },
      { t: 53.34, k: "up", button: "left", x: 0.561, y: 0.611 },
    ];
    const segs = generateSegments(extractActions(events), 60, DEFAULT_ZOOM_PARAMS);
    // First click zooms on the icon and releases right after it
    const first = segs[0]!;
    if (first.focus === "auto") throw new Error("expected fixed focus");
    expect(first.focus.x).toBeCloseTo(0.93, 2);
    expect(first.end).toBeLessThanOrEqual(52.55 + 0.35);
    // Nothing zoomed while the dialog is used
    expect(segs.some((s) => s.start < 53.64 && s.end > 52.9)).toBe(false);
  });

  it("preserves user segments on regenerate", () => {
    const events: InputEvent[] = [
      { t: 1.0, k: "down", button: "left", x: 0.5, y: 0.5 },
      { t: 1.02, k: "up", button: "left", x: 0.5, y: 0.5 },
    ];
    const actions = extractActions(events);
    const user = [
      {
        id: "u1",
        start: 0.5,
        end: 3,
        scale: 2.5,
        focus: { x: 0.5, y: 0.5 } as const,
        source: "user" as const,
      },
    ];
    const segs = generateSegments(actions, 10, DEFAULT_ZOOM_PARAMS, user);
    expect(segs.some((s) => s.id === "u1" && s.source === "user")).toBe(true);
  });
});
