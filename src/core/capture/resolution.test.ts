import { describe, expect, it } from "vitest";
import { formatCaptureSizeLabel, targetCaptureSize } from "./resolution";

describe("targetCaptureSize", () => {
  it("native passthrough with even flooring", () => {
    expect(targetCaptureSize(3840, 2160, "native")).toEqual({ width: 3840, height: 2160 });
    expect(targetCaptureSize(1921, 1081, "native")).toEqual({ width: 1920, height: 1080 });
  });

  it("never upscales", () => {
    expect(targetCaptureSize(1920, 1080, "1440p")).toEqual({ width: 1920, height: 1080 });
    expect(targetCaptureSize(1280, 720, "1080p")).toEqual({ width: 1280, height: 720 });
  });

  it("4K → 1080p / 720p", () => {
    expect(targetCaptureSize(3840, 2160, "1080p")).toEqual({ width: 1920, height: 1080 });
    expect(targetCaptureSize(3840, 2160, "720p")).toEqual({ width: 1280, height: 720 });
  });

  it("ultrawide 3440×1440 → 1080p", () => {
    expect(targetCaptureSize(3440, 1440, "1080p")).toEqual({ width: 2580, height: 1080 });
  });

  it("portrait scales by short edge", () => {
    expect(targetCaptureSize(1080, 1920, "1080p")).toEqual({ width: 1080, height: 1920 });
    expect(targetCaptureSize(1440, 2560, "1080p")).toEqual({ width: 1080, height: 1920 });
  });
});

describe("formatCaptureSizeLabel", () => {
  it("shows native label", () => {
    expect(formatCaptureSizeLabel(1920, 1080, "native")).toBe("1920×1080 (native)");
  });

  it("shows computed size when downscaling", () => {
    expect(formatCaptureSizeLabel(3840, 2160, "1080p")).toBe("1920×1080");
  });
});
