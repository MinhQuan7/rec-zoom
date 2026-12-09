import { describe, expect, it } from "vitest";
import { defaultWindowSize, designCanvasSize } from "./windowSize";

describe("defaultWindowSize", () => {
  it("keeps recorder compact on 1080p", () => {
    const s = defaultWindowSize("recorder", {
      width: 1920,
      height: 1080,
      availWidth: 1920,
      availHeight: 1040,
    });
    expect(s.width).toBeGreaterThanOrEqual(540);
    expect(s.width).toBeLessThanOrEqual(740);
    expect(s.height).toBeGreaterThanOrEqual(550);
    expect(s.height).toBeLessThanOrEqual(740);
    expect(s.height).toBeLessThan(s.width);
    expect(s.width % 2).toBe(0);
  });

  it("scales editor up on 1440p without exceeding caps", () => {
    const s = defaultWindowSize("editor", {
      width: 2560,
      height: 1440,
      availWidth: 2560,
      availHeight: 1400,
    });
    expect(s.width).toBeGreaterThanOrEqual(960);
    expect(s.width).toBeLessThanOrEqual(1600);
    expect(s.height).toBeLessThanOrEqual(1000);
  });

  it("stays usable on small 1366x768 laptop", () => {
    const rec = defaultWindowSize("recorder", {
      width: 1366,
      height: 768,
      availWidth: 1366,
      availHeight: 728,
    });
    const ed = defaultWindowSize("editor", {
      width: 1366,
      height: 768,
      availWidth: 1366,
      availHeight: 728,
    });
    expect(rec.width).toBeLessThanOrEqual(740);
    expect(ed.width).toBeLessThanOrEqual(1366);
    expect(ed.height).toBeLessThanOrEqual(728);
    expect(ed.minWidth).toBeLessThanOrEqual(ed.width);
  });

  it("design canvas is smaller than window chrome", () => {
    const screen = { width: 1920, height: 1080, availWidth: 1920, availHeight: 1040 };
    const win = defaultWindowSize("recorder", screen);
    const design = designCanvasSize("recorder", screen);
    expect(design.width).toBeLessThanOrEqual(win.width);
    expect(design.height).toBeLessThanOrEqual(win.height);
  });
});
