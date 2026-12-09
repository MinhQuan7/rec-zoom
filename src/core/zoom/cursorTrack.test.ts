import { describe, expect, it } from "vitest";
import { cursorPathFromEvents } from "./cursorTrack";
import type { InputEvent } from "../events/types";

describe("cursorPathFromEvents", () => {
  it("tags clicks and held-button moves, not hover", () => {
    const events: InputEvent[] = [
      { t: 0.0, k: "move", x: 0.1, y: 0.1 },
      { t: 0.5, k: "down", button: "left", x: 0.2, y: 0.2 },
      { t: 0.6, k: "move", x: 0.3, y: 0.2 },
      { t: 0.7, k: "up", button: "left", x: 0.4, y: 0.2 },
      { t: 0.8, k: "move", x: 0.6, y: 0.6 },
      { t: 0.9, k: "key" },
    ];
    const path = cursorPathFromEvents(events);
    expect(path.map((p) => !!p.act)).toEqual([false, true, true, true, false]);
  });
});
