import { describe, expect, it } from "vitest";
import { contentToFrame, frameToContent } from "./focusCoords";

describe("focus coordinate mapping", () => {
  it("maps frame click through padding into content space", () => {
    const pad = 0.08;
    expect(frameToContent(0.5, 0.5, pad)).toEqual({ x: 0.5, y: 0.5 });
    expect(frameToContent(0.02, 0.5, pad)).toBeNull();
    const mapped = frameToContent(pad + 0.75 * (1 - 2 * pad), pad + 0.8 * (1 - 2 * pad), pad);
    expect(mapped!.x).toBeCloseTo(0.75, 5);
    expect(mapped!.y).toBeCloseTo(0.8, 5);
  });

  it("round-trips content ↔ frame", () => {
    const pad = 0.1;
    const c = { x: 0.42, y: 0.78 };
    const f = contentToFrame(c.x, c.y, pad);
    const back = frameToContent(f.x, f.y, pad);
    expect(back!.x).toBeCloseTo(c.x, 5);
    expect(back!.y).toBeCloseTo(c.y, 5);
  });
});
