/// <reference lib="webworker" />

import type { InputEvent } from "../events/types";
import type {
  ExportPreset,
  ExportQuality,
  ProjectStyle,
  ZoomParams,
  ZoomSegment,
} from "../project/schema";
import { buildCursorTimeline } from "../render/cursorState";
import { createRenderer } from "../render/renderer";
import { simulateCamera, type CursorSample } from "../zoom/camera";
import { resolveEncoderSettings } from "./encoderConfig";
import { createExportTimings } from "./exportTimings";
import { runDecodedFrameLoop } from "./pipeline";
import { estimateBitrateMbps } from "./presets";
import { openDecodedFrameProviderFromUrl } from "./sourceFrames";

export type ExportWorkerPayload = {
  srcUrl: string;
  width: number;
  height: number;
  fps: 30 | 60;
  preset: ExportPreset;
  quality: ExportQuality;
  durationSec: number;
  style: ProjectStyle;
  segments: ZoomSegment[];
  params: ZoomParams;
  cursor: CursorSample[];
  events: InputEvent[];
};

export type ExportWorkerIn =
  | { type: "start"; payload: ExportWorkerPayload }
  | { type: "cancel" }
  | { type: "chunk-ack"; id: number }
  | { type: "chunk-error"; id: number; message: string };

export type ExportWorkerOut =
  | { type: "progress"; ratio: number }
  | { type: "chunk"; id: number; offset: number; buffer: ArrayBuffer }
  | { type: "timings"; frames: number; stagesMs: Record<string, number> }
  | { type: "done" }
  | { type: "error"; message: string };

declare const self: DedicatedWorkerGlobalScope;

let cancelled = false;
let nextChunkId = 1;
const pendingAcks = new Map<
  number,
  { resolve: () => void; reject: (e: Error) => void }
>();

self.onmessage = (ev: MessageEvent<ExportWorkerIn>) => {
  const msg = ev.data;
  if (msg.type === "cancel") {
    cancelled = true;
    for (const [, p] of pendingAcks) {
      p.reject(new DOMException("Aborted", "AbortError"));
    }
    pendingAcks.clear();
    return;
  }
  if (msg.type === "chunk-ack") {
    pendingAcks.get(msg.id)?.resolve();
    pendingAcks.delete(msg.id);
    return;
  }
  if (msg.type === "chunk-error") {
    pendingAcks.get(msg.id)?.reject(new Error(msg.message));
    pendingAcks.delete(msg.id);
    return;
  }
  if (msg.type === "start") {
    cancelled = false;
    void run(msg.payload).catch((err) => {
      self.postMessage({
        type: "error",
        message: err instanceof Error ? err.message : String(err),
      } satisfies ExportWorkerOut);
    });
  }
};

function waitForChunkAck(id: number): Promise<void> {
  return new Promise((resolve, reject) => {
    pendingAcks.set(id, { resolve, reject });
  });
}

async function run(payload: ExportWorkerPayload): Promise<void> {
  const timings = createExportTimings();
  const {
    srcUrl,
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
    events,
  } = payload;

  const total = Math.max(1, Math.ceil(durationSec * fps));
  const frameDurSec = 1 / fps;
  const bitrate = Math.round(estimateBitrateMbps(preset, fps, quality) * 1_000_000);
  const cameraPath = simulateCamera(segments, cursor, durationSec, fps, params);
  const cursorTimeline = buildCursorTimeline(events, cursor);

  const canvas = new OffscreenCanvas(width, height);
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

  const { Output, Mp4OutputFormat, StreamTarget, CanvasSource, Quality } =
    await import("mediabunny");

  const writable = new WritableStream<{ data: Uint8Array; position: number }>({
    write(chunk) {
      // Transfer buffer to main thread; wait for disk write ack (backpressure).
      const copy = chunk.data.slice();
      const buffer = copy.buffer;
      const id = nextChunkId++;
      const ack = waitForChunkAck(id);
      self.postMessage(
        { type: "chunk", id, offset: chunk.position, buffer } satisfies ExportWorkerOut,
        [buffer],
      );
      return ack;
    },
  });

  const target = new StreamTarget(writable, {
    chunked: true,
    chunkSize: 8 * 1024 * 1024,
  });

  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: "reserve" }),
    target,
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

  const progressEvery = Math.max(1, Math.floor(fps / 5));
  const reportProgress = (i: number) => {
    if (i % progressEvery === 0 || i === total - 1) {
      self.postMessage({
        type: "progress",
        ratio: ((i + 1) / total) * 0.92,
      } satisfies ExportWorkerOut);
    }
  };

  const throwIfAborted = () => {
    if (cancelled) throw new DOMException("Aborted", "AbortError");
  };

  const timestamps = function* () {
    for (let i = 0; i < total; i++) {
      yield Math.min(i * frameDurSec, Math.max(0, durationSec - frameDurSec));
    }
  };

  const provider = await openDecodedFrameProviderFromUrl(srcUrl);
  if (!provider) {
    renderer.destroy();
    throw new Error("WebCodecs decode unavailable in worker — use main-thread fallback");
  }

  try {
    await output.start();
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
    throwIfAborted();
    self.postMessage({ type: "progress", ratio: 0.94 } satisfies ExportWorkerOut);
    await timings.measureAsync("finalize", () => output.finalize());

    const summary = timings.summary();
    self.postMessage({
      type: "timings",
      frames: summary.frames,
      stagesMs: summary.stagesMs as Record<string, number>,
    } satisfies ExportWorkerOut);
    self.postMessage({ type: "done" } satisfies ExportWorkerOut);
  } catch (err) {
    if (output.state === "started" || output.state === "finalizing") {
      try {
        await output.cancel();
      } catch {
        /* ignore */
      }
    }
    throw err;
  } finally {
    provider.close();
    renderer.destroy();
  }
}
