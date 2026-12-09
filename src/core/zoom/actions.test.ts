import { describe, expect, it } from "vitest";
import { extractActions } from "./actions";
import type { InputEvent } from "../events/types";

describe("extractActions typing focus", () => {
  it("uses cursor when typing far from a prior drag (not stuck on selection)", () => {
    const events: InputEvent[] = [
      // Drag-select on the left
      { t: 1.0, k: "down", button: "left", x: 0.2, y: 0.5 },
      { t: 1.05, k: "move", x: 0.35, y: 0.5 },
      { t: 1.1, k: "up", button: "left", x: 0.35, y: 0.5 },
      // Move caret/cursor to the right, then type
      { t: 2.0, k: "move", x: 0.75, y: 0.4 },
      { t: 2.1, k: "key" },
      { t: 2.2, k: "key" },
      { t: 2.3, k: "key" },
    ];
    const actions = extractActions(events);
    const typing = actions.find((a) => a.kind === "typing");
    expect(typing).toBeTruthy();
    expect(typing!.x).toBeCloseTo(0.75, 2);
    expect(typing!.y).toBeCloseTo(0.4, 2);
  });

  it("keeps recent click focus when typing near that click", () => {
    const events: InputEvent[] = [
      { t: 1.0, k: "down", button: "left", x: 0.6, y: 0.55 },
      { t: 1.02, k: "up", button: "left", x: 0.6, y: 0.55 },
      { t: 1.2, k: "key" },
      { t: 1.3, k: "key" },
    ];
    const actions = extractActions(events);
    const typing = actions.find((a) => a.kind === "typing");
    expect(typing).toBeTruthy();
    expect(typing!.x).toBeCloseTo(0.6, 2);
    expect(typing!.y).toBeCloseTo(0.55, 2);
  });
});
