import { describe, expect, it } from "vitest";
import { h264CodecString, h264Level, resolveExportSize } from "./presets";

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

describe("h264Level / h264CodecString", () => {
  it("4K@60 needs Level 5.2 (avc1.640034), not Level 4.0", () => {
    expect(h264Level(3840, 2160, 60)).toBe("5.2");
    expect(h264CodecString(3840, 2160, 60)).toBe("avc1.640034");
  });

  it("1080p@60 uses a level above 4.0", () => {
    expect(h264CodecString(1920, 1080, 60)).not.toBe("avc1.640028");
    expect(Number.parseInt(h264CodecString(1920, 1080, 60).slice(-2), 16)).toBeGreaterThanOrEqual(0x2a);
  });

  it("2K@60 encodes to a valid High-profile codec string", () => {
    expect(h264CodecString(2560, 1440, 60)).toMatch(/^avc1\.6400[0-9a-f]{2}$/);
  });
});
