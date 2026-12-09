import { describe, expect, it } from "vitest";
import { assertNoKeyContent, type InputEvent, type KeyMarkerEvent } from "./types";

describe("keyboard privacy", () => {
  it("KeyMarker only serializes t and k", () => {
    const marker: KeyMarkerEvent = { t: 1.23, k: "key" };
    expect(Object.keys(marker).sort()).toEqual(["k", "t"]);
    expect(JSON.parse(JSON.stringify(marker))).toEqual({ t: 1.23, k: "key" });
  });

  it("assertNoKeyContent accepts valid log", () => {
    const events: InputEvent[] = [
      { t: 0, k: "move", x: 0.1, y: 0.2 },
      { t: 0.1, k: "key" },
    ];
    expect(() => assertNoKeyContent(events)).not.toThrow();
  });

  it("assertNoKeyContent rejects vk/char fields", () => {
    const bad = [{ t: 0, k: "key", vk: 65 }] as unknown as InputEvent[];
    expect(() => assertNoKeyContent(bad)).toThrow(/privacy/);
  });
});
