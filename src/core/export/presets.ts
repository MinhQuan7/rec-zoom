import type { AspectRatio, ExportPreset, ExportQuality } from "../project/schema";
import { aspectToRatio } from "../project/schema";

const SHORT_EDGE: Record<ExportPreset, number> = {
  "1080p": 1080,
  "2k": 1440,
  "4k": 2160,
};

function even(n: number): number {
  const r = Math.round(n);
  return r % 2 === 0 ? r : r + 1;
}

export function resolveExportSize(
  aspect: AspectRatio,
  preset: ExportPreset,
  sourceW: number,
  sourceH: number,
): { width: number; height: number } {
  const short = SHORT_EDGE[preset];
  const ratio = aspectToRatio(aspect, sourceW, sourceH);
  let width: number;
  let height: number;
  if (ratio >= 1) {
    height = short;
    width = even(short * ratio);
    height = even(height);
  } else {
    width = short;
    height = even(short / ratio);
    width = even(width);
  }
  return { width, height };
}

export function estimateBitrateMbps(
  preset: ExportPreset,
  fps: 30 | 60,
  quality: ExportQuality,
): number {
  const base: Record<ExportPreset, number> = {
    "1080p": 12,
    "2k": 20,
    "4k": 40,
  };
  const qMul = quality === "low" ? 0.65 : quality === "high" ? 1.35 : 1;
  const fpsMul = fps === 30 ? 0.75 : 1;
  return base[preset] * qMul * fpsMul;
}

export function h264Level(width: number, height: number, fps: number): string {
  const mbps = (width / 16) * (height / 16) * fps;
  if (mbps > 500_000) return "5.2";
  if (mbps > 245_760) return "5.1";
  if (mbps > 120_000) return "5.0";
  return "4.2";
}

export async function probeExportSupport(
  width: number,
  height: number,
  fps: number,
): Promise<boolean> {
  if (typeof VideoEncoder === "undefined") return false;
  try {
    const result = await VideoEncoder.isConfigSupported({
      codec: "avc1.640034",
      width,
      height,
      bitrate: 20_000_000,
      framerate: fps,
      avc: { format: "avc" },
    });
    return !!result.supported;
  } catch {
    return false;
  }
}
