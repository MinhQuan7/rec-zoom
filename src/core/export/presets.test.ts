import { describe, expect, it } from "vitest";
import { resolveExportSize } from "./presets";

describe("resolveExportSize", () => {
  it("1080p 16:9 → 1920x1080", () => {
    expect(resolveExportSize("16:9", "1080p", 1920, 1080)).toEqual({
      width: 1920,
      height: 1080,
    });
  });

  it("1080p 9:16 → 1080x1920", () => {
    expect(resolveExportSize("9:16", "1080p", 1080, 1920)).toEqual({
      width: 1080,
      height: 1920,
    });
  });

  it("1080p 1:1 → 1080x1080", () => {
    expect(resolveExportSize("1:1", "1080p", 1080, 1080)).toEqual({
      width: 1080,
      height: 1080,
    });
  });

  it("2k 16:9 → 2560x1440", () => {
    expect(resolveExportSize("16:9", "2k", 2560, 1440)).toEqual({
      width: 2560,
      height: 1440,
    });
  });

  it("4k 16:9 → 3840x2160", () => {
    expect(resolveExportSize("16:9", "4k", 3840, 2160)).toEqual({
      width: 3840,
      height: 2160,
    });
  });

  it("dimensions are always even", () => {
    const s = resolveExportSize("4:3", "1080p", 1440, 1080);
    expect(s.width % 2).toBe(0);
    expect(s.height % 2).toBe(0);
  });
});
