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
    expect(segs[0]!.start).toBeCloseTo(2.0 - DEFAULT_ZOOM_PARAMS.leadIn, 5);
    expect(segs[0]!.start).toBeLessThan(2.0);
  });

  it("merges actions closer than mergeGap without zoom-out gap", () => {
    const events: InputEvent[] = [
      { t: 1.0, k: "down", button: "left", x: 0.3, y: 0.5 },
      { t: 1.02, k: "up", button: "left", x: 0.3, y: 0.5 },
      { t: 2.0, k: "down", button: "left", x: 0.7, y: 0.5 },
      { t: 2.02, k: "up", button: "left", x: 0.7, y: 0.5 },
    ];
    const actions = extractActions(events);
    const segs = generateSegments(actions, 20, {
      ...DEFAULT_ZOOM_PARAMS,
      mergeGap: 2.5,
    });
    expect(segs).toHaveLength(1);
    expect(segs[0]!.end).toBeGreaterThan(2.0);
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
