/** Capture resolution presets — downscale only, keep aspect, even dims. */

export type RecordResolution = "native" | "1440p" | "1080p" | "720p";

const SHORT_EDGE: Record<Exclude<RecordResolution, "native">, number> = {
  "1440p": 1440,
  "1080p": 1080,
  "720p": 720,
};

function evenFloor(v: number): number {
  return v & ~1;
}

/** Output size for a native monitor size and preset. Never upscales. */
export function targetCaptureSize(
  nativeW: number,
  nativeH: number,
  res: RecordResolution,
): { width: number; height: number } {
  const w = Math.max(2, Math.floor(nativeW));
  const h = Math.max(2, Math.floor(nativeH));
  if (res === "native") {
    return { width: evenFloor(w), height: evenFloor(h) };
  }
  const targetShort = SHORT_EDGE[res];
  const short = Math.min(w, h);
  if (targetShort >= short) {
    return { width: evenFloor(w), height: evenFloor(h) };
  }
  const scale = targetShort / short;
  return {
    width: evenFloor(Math.max(2, Math.round(w * scale))),
    height: evenFloor(Math.max(2, Math.round(h * scale))),
  };
}

export function formatCaptureSizeLabel(
  nativeW: number,
  nativeH: number,
  res: RecordResolution,
): string {
  const { width, height } = targetCaptureSize(nativeW, nativeH, res);
  if (res === "native") return `${width}×${height} (native)`;
  if (width === evenFloor(nativeW) && height === evenFloor(nativeH)) {
    return `${width}×${height} (already ≤ ${res})`;
  }
  return `${width}×${height}`;
}
