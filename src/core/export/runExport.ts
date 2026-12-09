import type { ProjectStyle, ZoomParams, ZoomSegment, ExportPreset, ExportQuality } from "../project/schema";
import { createRenderer } from "../render/renderer";
import { readCamera, simulateCamera, type CursorSample } from "../zoom/camera";
import { estimateBitrateMbps } from "./presets";

export type ExportOptions = {
  video: HTMLVideoElement;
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
  signal?: AbortSignal;
  onProgress?: (ratio: number) => void;
};

/**
 * Main-thread export: seek source video, render with shared WebGL renderer, encode H.264.
 * Mux via mediabunny when available; otherwise returns a raw Annex-B-ish chunk list as MP4 via mediabunny Output.
 */
export async function runExport(opts: ExportOptions): Promise<Blob> {
  const {
    video,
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
    signal,
    onProgress,
  } = opts;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const renderer = createRenderer(canvas);
  renderer.resize(width, height);
  renderer.setStyle(style);
  renderer.setVideoElement(video);

  const cameraPath = simulateCamera(segments, cursor, durationSec, fps, params);
  const total = Math.max(1, Math.ceil(durationSec * fps));
  const bitrate = Math.round(estimateBitrateMbps(preset, fps, quality) * 1_000_000);

  const chunks: { chunk: EncodedVideoChunk; meta?: EncodedVideoChunkMetadata }[] = [];

  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      chunks.push({ chunk, meta });
    },
    error: (e) => {
      throw e;
    },
  });

  encoder.configure({
    codec: "avc1.640028",
    width,
    height,
    bitrate,
    framerate: fps,
    hardwareAcceleration: "prefer-hardware",
    avc: { format: "avc" },
  });

  const frameDurUs = Math.round(1e6 / fps);

  for (let i = 0; i < total; i++) {
    if (signal?.aborted) {
      encoder.close();
      renderer.destroy();
      throw new DOMException("Aborted", "AbortError");
    }
    const t = i / fps;
    await seekVideo(video, Math.min(t, Math.max(0, durationSec - 1 / fps)));
    const cam = readCamera(cameraPath, i);
    renderer.setCamera(cam);
    // Cursor sample
    const c = sampleCursor(cursor, t);
    renderer.setCursor({
      x: c.x,
      y: c.y,
      scale: 1,
      shape: "arrow",
      ripple: -1,
    });
    renderer.draw();

    const frame = new VideoFrame(canvas, {
      timestamp: i * frameDurUs,
      duration: frameDurUs,
    });
    while (encoder.encodeQueueSize > 10) {
      await sleep(4);
    }
    encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
    frame.close();
    onProgress?.(i / total);
  }

  await encoder.flush();
  encoder.close();
  renderer.destroy();

  return muxToMp4(chunks, width, height, fps);
}

async function muxToMp4(
  chunks: { chunk: EncodedVideoChunk; meta?: EncodedVideoChunkMetadata }[],
  width: number,
  height: number,
  fps: number,
): Promise<Blob> {
  const { Output, Mp4OutputFormat, BufferTarget, EncodedVideoPacketSource, EncodedPacket } =
    await import("mediabunny");

  const output = new Output({
    format: new Mp4OutputFormat(),
    target: new BufferTarget(),
  });
  const source = new EncodedVideoPacketSource("avc");
  output.addVideoTrack(source, { frameRate: fps });
  await output.start();

  for (const { chunk, meta } of chunks) {
    await source.add(EncodedPacket.fromEncodedChunk(chunk), meta);
  }
  await source.close();
  await output.finalize();
  const buf = (output.target as { buffer?: ArrayBuffer }).buffer;
  if (!buf) throw new Error("mux failed");
  void width;
  void height;
  return new Blob([buf], { type: "video/mp4" });
}

function sampleCursor(cursor: CursorSample[], t: number): { x: number; y: number } {
  if (!cursor.length) return { x: 0.5, y: 0.5 };
  let last = cursor[0]!;
  for (const c of cursor) {
    if (c.t > t) break;
    last = c;
  }
  return { x: last.x, y: last.y };
}

function seekVideo(video: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("seek failed"));
    };
    const cleanup = () => {
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
    };
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("error", onError);
    if (Math.abs(video.currentTime - t) < 0.001) {
      cleanup();
      resolve();
      return;
    }
    video.currentTime = t;
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
