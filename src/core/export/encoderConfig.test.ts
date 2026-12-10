import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { h264CodecString } from "./presets";
import { resolveEncoderSettings } from "./encoderConfig";

describe("resolveEncoderSettings", () => {
  const original = globalThis.VideoEncoder;

  beforeEach(() => {
    vi.stubGlobal("VideoEncoder", {
      isConfigSupported: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (original) vi.stubGlobal("VideoEncoder", original);
  });

  it("falls back from prefer-hardware when 4K60 HW is unsupported", async () => {
    const isConfigSupported = vi.mocked(VideoEncoder.isConfigSupported);
    isConfigSupported.mockImplementation(async (config) => {
      const hw = (config as VideoEncoderConfig).hardwareAcceleration;
      if (hw === "prefer-hardware") return { supported: false, config };
      if (hw === "no-preference" || hw === "prefer-software") {
        return { supported: true, config };
      }
      return { supported: false, config };
    });

    const resolved = await resolveEncoderSettings({
      width: 3840,
      height: 2160,
      fps: 60,
      bitrate: 40_000_000,
    });

    expect(resolved).not.toBeNull();
    expect(resolved!.hardwareAcceleration).toBe("no-preference");
    expect(resolved!.codec).toBe(h264CodecString(3840, 2160, 60));
    expect(resolved!.codec).toBe("avc1.640034"); // Level 5.2, not 5.1
  });

  it("returns null when no encoder path works", async () => {
    vi.mocked(VideoEncoder.isConfigSupported).mockResolvedValue({
      supported: false,
      config: {} as VideoEncoderConfig,
    });

    const resolved = await resolveEncoderSettings({
      width: 3840,
      height: 2160,
      fps: 60,
      bitrate: 40_000_000,
    });
    expect(resolved).toBeNull();
  });
});
