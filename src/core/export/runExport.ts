import { buildCursorTimeline } from "../render/cursorState";
import { createRenderer } from "../render/renderer";
import { simulateCamera } from "../zoom/camera";
import { beginDiskWriter, createDiskStreamTarget } from "./diskTarget";
import { resolveEncoderSettings } from "./encoderConfig";
import type { ExportOptions, ExportResult } from "./exportTypes";
import { createExportTimings } from "./exportTimings";
import { runDecodedFrameLoop, runSeekFrameLoop } from "./pipeline";
import { estimateBitrateMbps } from "./presets";
import { openDecodedFrameProvider } from "./sourceFrames";
import { canUseExportWorker, runExportInWorker } from "./runExportWorker";

export type { ExportOptions, ExportResult } from "./exportTypes";

/**
 * Offline export: sequential WebCodecs decode → WebGL compose → H.264 mux.
 * Prefer streaming to disk via raw IPC; falls back to in-memory Blob for browser/dev.
 */
export async function runExport(opts: ExportOptions): Promise<ExportResult> {
  const timings = createExportTimings();

  // Worker path: OffscreenCanvas + transferable chunk writes (Tauri disk only).
  if (opts.outputPath && canUseExportWorker()) {
    try {
      const result = await runExportInWorker(opts, timings);
      timings.log("export-worker");
      return result;
    } catch (err) {
      // Fall through to main-thread path (e.g. worker WebGL unavailable).
      console.warn("[export] worker failed, falling back to main thread", err);
    }
  }

  const result = await runExportMainThread(opts, timings);
  timings.log("export-main");
  return result;
}

async function runExportMainThread(
  opts: ExportOptions,
  timings: ReturnType<typeof createExportTimings>,
): Promise<ExportResult> {
  const {
    video,
    outputPath,
    width,
    height,
    fps,
    preset,
    quality,
    durationSec,
    style,
    segments,
    params,
    cursor,
    events = [],
    signal,
    onProgress,
  } = opts;

  const total = Math.max(1, Math.ceil(durationSec * fps));
  const frameDurSec = 1 / fps;
  const bitrate = Math.round(estimateBitrateMbps(preset, fps, quality) * 1_000_000);
  const cameraPath = simulateCamera(segments, cursor, durationSec, fps, params);
  const cursorTimeline = buildCursorTimeline(events, cursor);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const renderer = createRenderer(canvas, { mode: "export" });
  renderer.resize(width, height);
  renderer.setStyle(style);

  const encoder = await resolveEncoderSettings({ width, height, fps, bitrate });
  if (!encoder) {
    renderer.destroy();
    throw new Error(
      `Encoder does not support ${width}×${height}@${fps} H.264 at ${(bitrate / 1e6).toFixed(1)} Mbps on this device.`,
    );
  }

  const { Output, Mp4OutputFormat, BufferTarget, CanvasSource, Quality } =
    await import("mediabunny");

  let diskWriter: Awaited<ReturnType<typeof beginDiskWriter>> | null = null;
  let diskFlush: (() => Promise<void>) | null = null;
  let outputTarget: import("mediabunny").Target;

  try {
    if (outputPath && "__TAURI_INTERNALS__" in window) {
      diskWriter = await beginDiskWriter(outputPath);
      const disk = await createDiskStreamTarget(diskWriter, timings);
      outputTarget = disk.target;
      diskFlush = disk.flush;
    } else {
      outputTarget = new BufferTarget();
    }
  } catch (e) {
    renderer.destroy();
    throw e;
  }

  // Prefer reserve (seekable fast-start). StreamTarget supports positional writes.
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: "reserve" }),
    target: outputTarget,
  });

  const canvasSource = new CanvasSource(canvas, {
    codec: "avc",
    bitrate: new Quality({ bitrate: encoder.bitrate, bitrateMode: "variable" }),
    keyFrameInterval: 2,
    latencyMode: "quality",
    fullCodecString: encoder.codec,
    hardwareAcceleration: encoder.hardwareAcceleration,
    onEncoderConfig: (config) => {
      config.codec = encoder.codec;
      config.hardwareAcceleration = encoder.hardwareAcceleration;
      config.framerate = encoder.framerate;
      config.avc = { format: "avc" };
      config.bitrate = encoder.bitrate;
      config.bitrateMode = "variable";
      config.latencyMode = "quality";
    },
  });

  output.addVideoTrack(canvasSource, {
    frameRate: fps,
    maximumPacketCount: total + 16,
    bitrate,
    averageBitrate: bitrate,
  });

  const throwIfAborted = () => {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  };

  const progressEvery = Math.max(1, Math.floor(fps / 5));
  const reportProgress = (i: number) => {
    if (i % progressEvery === 0 || i === total - 1) {
      onProgress?.(((i + 1) / total) * 0.92);
    }
  };

  const timestamps = function* () {
    for (let i = 0; i < total; i++) {
      yield Math.min(i * frameDurSec, Math.max(0, durationSec - frameDurSec));
    }
  };

  const provider = await openDecodedFrameProvider(video);

  try {
    await output.start();

    if (provider) {
      await runDecodedFrameLoop({
        provider,
        renderer,
        canvasSource,
        cameraPath,
        cursorTimeline,
        timestamps: timestamps(),
        total,
        frameDurSec,
        reportProgress,
        throwIfAborted,
        timings,
      });
    } else {
      await runSeekFrameLoop({
        video,
        renderer,
        canvasSource,
        cameraPath,
        cursorTimeline,
        durationSec,
        total,
        frameDurSec,
        reportProgress,
        throwIfAborted,
        timings,
      });
    }

    throwIfAborted();
    onProgress?.(0.94);
    await timings.measureAsync("finalize", () => output.finalize());
    if (diskFlush) await diskFlush();
    if (diskWriter) await diskWriter.finish();
    onProgress?.(1);

    if (diskWriter) {
      return { path: outputPath };
    }

    const buf = (output.target as { buffer?: ArrayBuffer }).buffer;
    if (!buf) throw new Error("mux failed");
    return { blob: new Blob([buf], { type: "video/mp4" }) };
  } catch (err) {
    if (output.state === "started" || output.state === "finalizing") {
      try {
        await output.cancel();
      } catch {
        /* ignore */
      }
    }
    if (diskWriter) {
      await diskWriter.abort().catch(() => undefined);
    }
    throw err;
  } finally {
    provider?.close();
    renderer.destroy();
  }
}
