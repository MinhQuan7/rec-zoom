import { h264CodecString } from "./presets";

export type HardwareAccel = "prefer-hardware" | "no-preference" | "prefer-software";

export type ResolvedEncoderSettings = {
  codec: string;
  width: number;
  height: number;
  bitrate: number;
  framerate: number;
  hardwareAcceleration: HardwareAccel;
};

const ACCEL_ORDER: HardwareAccel[] = ["prefer-hardware", "no-preference", "prefer-software"];

async function isSupported(config: VideoEncoderConfig): Promise<boolean> {
  if (typeof VideoEncoder === "undefined") return false;
  try {
    const result = await VideoEncoder.isConfigSupported(config);
    return !!result.supported;
  } catch {
    return false;
  }
}

/**
 * Pick an H.264 config this environment can actually encode.
 * 4K@60 often rejects `prefer-hardware` — fall back without dropping resolution/bitrate.
 */
export async function resolveEncoderSettings(args: {
  width: number;
  height: number;
  fps: number;
  bitrate: number;
}): Promise<ResolvedEncoderSettings | null> {
  const { width, height, fps, bitrate } = args;
  const codec = h264CodecString(width, height, fps);

  for (const hardwareAcceleration of ACCEL_ORDER) {
    const config: VideoEncoderConfig = {
      codec,
      width,
      height,
      bitrate,
      framerate: fps,
      hardwareAcceleration,
      avc: { format: "avc" },
      latencyMode: "quality",
      bitrateMode: "variable",
    };
    if (await isSupported(config)) {
      return { codec, width, height, bitrate, framerate: fps, hardwareAcceleration };
    }
  }

  // Last resort: same pixels/bitrate, let the UA pick accel + tolerate codec string variants.
  for (const hardwareAcceleration of ACCEL_ORDER) {
    const config: VideoEncoderConfig = {
      codec: "avc1.640034", // High@5.2 — required for 4K60 macroblock rate
      width,
      height,
      bitrate,
      framerate: fps,
      hardwareAcceleration,
      avc: { format: "avc" },
    };
    if (await isSupported(config)) {
      return {
        codec: "avc1.640034",
        width,
        height,
        bitrate,
        framerate: fps,
        hardwareAcceleration,
      };
    }
  }

  return null;
}

/** UI probe — true if any workable encoder path exists for this size/fps. */
export async function probeExportSupport(
  width: number,
  height: number,
  fps: number,
  bitrate = Math.min(width, height) >= 2160 ? 40_000_000 : 20_000_000,
): Promise<boolean> {
  const resolved = await resolveEncoderSettings({
    width,
    height,
    fps,
    bitrate,
  });
  return resolved !== null;
}
