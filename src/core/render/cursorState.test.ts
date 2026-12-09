import { describe, expect, it } from "vitest";
import type { InputEvent } from "../events/types";
import {
  buildCursorTimeline,
  CLICK_MIN_HAND_SEC,
  CLICK_RELEASE_TAIL_SEC,
  MAX_UNMATCHED_HOLD_SEC,
  RIPPLE_DURATION_SEC,
  videoCursorToCanvasUv,
} from "./cursorState";

describe("buildCursorTimeline", () => {
  it("shows arrow cursor when moving without clicking and interpolates smoothly", () => {
    const events: InputEvent[] = [
      { t: 0.0, k: "move", x: 0.2, y: 0.2 },
      { t: 0.1, k: "move", x: 0.4, y: 0.6 },
      { t: 1.0, k: "move", x: 0.8, y: 0.8 },
    ];
    const tl = buildCursorTimeline(events);
    expect(tl.hasData).toBe(true);

    const mid = tl.at(0.05)!;
    expect(mid.shape).toBe("arrow");
    expect(mid.scale).toBe(1);
    expect(mid.ripple).toBe(-1);
    expect(mid.x).toBeCloseTo(0.3, 5);
    expect(mid.y).toBeCloseTo(0.4, 5);

    // Across a long pause (> 0.25s), holds last known position rather than drifting
    const pause = tl.at(0.5)!;
    expect(pause.shape).toBe("arrow");
    expect(pause.x).toBeCloseTo(0.4, 5);
    expect(pause.y).toBeCloseTo(0.6, 5);
  });

  it("switches to hand cursor during a quick click and returns to arrow afterward", () => {
    const events: InputEvent[] = [
      { t: 0.0, k: "move", x: 0.1, y: 0.1 },
      { t: 1.0, k: "down", button: "left", x: 0.5, y: 0.5 },
      { t: 1.05, k: "up", button: "left", x: 0.5, y: 0.5 },
      { t: 1.5, k: "move", x: 0.7, y: 0.5 },
    ];
    const tl = buildCursorTimeline(events);

    expect(tl.at(0.95)!.shape).toBe("arrow");
    expect(tl.at(1.0)!.shape).toBe("hand");
    expect(tl.at(1.05)!.shape).toBe("hand");
    // Remains hand for CLICK_MIN_HAND_SEC so quick taps stay clearly readable
    expect(tl.at(1.0 + CLICK_MIN_HAND_SEC - 0.02)!.shape).toBe("hand");
    // Back to arrow after the click hold window
    expect(tl.at(1.0 + CLICK_MIN_HAND_SEC + 0.05)!.shape).toBe("arrow");
    expect(tl.at(1.5)!.shape).toBe("arrow");
  });

  it("keeps hand cursor for the full duration of a held press or drag", () => {
    const events: InputEvent[] = [
      { t: 1.0, k: "down", button: "left", x: 0.2, y: 0.3 },
      { t: 1.4, k: "move", x: 0.4, y: 0.3 },
      { t: 1.8, k: "up", button: "left", x: 0.6, y: 0.3 },
    ];
    const tl = buildCursorTimeline(events);

    expect(tl.at(1.4)!.shape).toBe("hand");
    expect(tl.at(1.4)!.scale).toBeLessThan(0.95);
    expect(tl.at(1.8)!.shape).toBe("hand");
    expect(tl.at(1.8 + CLICK_RELEASE_TAIL_SEC + 0.05)!.shape).toBe("arrow");
  });

  it("emits click ripple on down and turns it off after RIPPLE_DURATION_SEC", () => {
    const events: InputEvent[] = [
      { t: 2.0, k: "down", button: "right", x: 0.5, y: 0.5 },
      { t: 2.08, k: "up", button: "right", x: 0.5, y: 0.5 },
    ];
    const tl = buildCursorTimeline(events);

    expect(tl.at(1.9)!.ripple).toBe(-1);
    expect(tl.at(2.0)!.ripple).toBeCloseTo(0, 5);
    expect(tl.at(2.0 + RIPPLE_DURATION_SEC * 0.5)!.ripple).toBeCloseTo(0.5, 4);
    expect(tl.at(2.0 + RIPPLE_DURATION_SEC + 0.01)!.ripple).toBe(-1);
  });

  it("recovers back to arrow if an OS mouse-up event was dropped", () => {
    const events: InputEvent[] = [
      { t: 1.0, k: "down", button: "left", x: 0.5, y: 0.5 },
      { t: 3.0, k: "move", x: 0.6, y: 0.6 },
    ];
    const tl = buildCursorTimeline(events);

    expect(tl.at(1.1)!.shape).toBe("hand");
    expect(tl.at(1.0 + MAX_UNMATCHED_HOLD_SEC + 0.2)!.shape).toBe("arrow");
  });

  it("ignores OS hover cursor events so moving always uses arrow and clicking uses hand", () => {
    const events: InputEvent[] = [
      { t: 0.0, k: "move", x: 0.2, y: 0.2 },
      { t: 0.2, k: "cursor", shape: "hand" },
      { t: 0.3, k: "move", x: 0.3, y: 0.3 },
      { t: 0.6, k: "down", button: "left", x: 0.3, y: 0.3 },
      { t: 0.66, k: "up", button: "left", x: 0.3, y: 0.3 },
    ];
    const tl = buildCursorTimeline(events);

    expect(tl.at(0.3)!.shape).toBe("arrow");
    expect(tl.at(0.62)!.shape).toBe("hand");
  });

  it("maps video cursor coordinates accurately through camera zoom and padding", () => {
    // Unzoomed with 8% padding: (0,0) -> (0.08, 0.08), (0.5, 0.5) -> (0.5, 0.5)
    expect(videoCursorToCanvasUv(0, 0, { cx: 0.5, cy: 0.5, scale: 1 }, 0.08)).toEqual({
      x: 0.08,
      y: 0.08,
    });
    expect(videoCursorToCanvasUv(0.5, 0.5, { cx: 0.5, cy: 0.5, scale: 1 }, 0.08)).toEqual({
      x: 0.5,
      y: 0.5,
    });

    // Zoomed 2x onto (0.25, 0.25): cursor at (0.25, 0.25) lands at canvas center (0.5, 0.5)
    const zoomed = videoCursorToCanvasUv(0.25, 0.25, { cx: 0.25, cy: 0.25, scale: 2 }, 0.08);
    expect(zoomed.x).toBeCloseTo(0.5, 6);
    expect(zoomed.y).toBeCloseTo(0.5, 6);
  });
});
