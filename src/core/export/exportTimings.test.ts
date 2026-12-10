import { describe, expect, it, vi } from "vitest";
import { createExportTimings } from "./exportTimings";

describe("createExportTimings", () => {
  it("accumulates stages and reports effective fps", () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    const t = createExportTimings();
    t.add("decode", 100);
    t.add("render", 50);
    t.add("encode", 200);
    t.markFrame();
    t.markFrame();
    const s = t.log("test");
    expect(s.frames).toBe(2);
    expect(s.stagesMs.decode).toBe(100);
    expect(s.effectiveFps.decode).toBeCloseTo(20, 0);
    expect(s.stagesMs.total).toBeGreaterThan(0);
  });
});
