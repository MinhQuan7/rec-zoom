import type { buildCursorTimeline } from "../render/cursorState";
import type { Renderer } from "../render/renderer";
import { readCamera, type simulateCamera } from "../zoom/camera";
import type { ExportTimings } from "./exportTimings";
import type { FrameProvider } from "./sourceFrames";
import { seekVideoFrame } from "./sourceFrames";

type CameraPath = ReturnType<typeof simulateCamera>;
type CursorTimeline = ReturnType<typeof buildCursorTimeline>;

export type FrameLoopArgs = {
  renderer: Renderer;
  canvasSource: { add: (timestamp: number, duration: number) => Promise<void> };
  cameraPath: CameraPath;
  cursorTimeline: CursorTimeline;
  total: number;
  frameDurSec: number;
  reportProgress: (i: number) => void;
  throwIfAborted: () => void;
  timings?: ExportTimings;
};

/** Decode path: sequential WebCodecs samples → compose → encode. */
export async function runDecodedFrameLoop(
  args: FrameLoopArgs & {
    provider: FrameProvider;
    timestamps: Iterable<number>;
  },
): Promise<void> {
  const {
    provider,
    renderer,
    canvasSource,
    cameraPath,
    cursorTimeline,
    timestamps,
    total,
    frameDurSec,
    reportProgress,
    throwIfAborted,
    timings,
  } = args;

  let heldFrame: VideoFrame | null = null;
  let i = 0;

  try {
    for await (const sample of provider.samplesAtTimestamps(timestamps)) {
      throwIfAborted();

      if (sample) {
        const t0 = performance.now();
        const next = sample.toVideoFrame();
        sample.close();
        heldFrame?.close();
        heldFrame = next;
        timings?.add("decode", performance.now() - t0);
      }

      if (heldFrame) {
        renderer.setVideoFrame(heldFrame);
      }

      const t = i * frameDurSec;
      const r0 = performance.now();
      renderer.setCamera(readCamera(cameraPath, i));
      renderer.setCursor(cursorTimeline.at(t));
      renderer.draw();
      timings?.add("render", performance.now() - r0);

      const e0 = performance.now();
      await canvasSource.add(t, frameDurSec);
      timings?.add("encode", performance.now() - e0);

      timings?.markFrame();
      reportProgress(i);
      i += 1;
      if (i >= total) break;
    }

    while (i < total) {
      throwIfAborted();
      const t = i * frameDurSec;
      const r0 = performance.now();
      renderer.setCamera(readCamera(cameraPath, i));
      renderer.setCursor(cursorTimeline.at(t));
      renderer.draw();
      timings?.add("render", performance.now() - r0);

      const e0 = performance.now();
      await canvasSource.add(t, frameDurSec);
      timings?.add("encode", performance.now() - e0);

      timings?.markFrame();
      reportProgress(i);
      i += 1;
    }
  } finally {
    heldFrame?.close();
  }
}

/** Fallback: seek HTMLVideoElement per frame (main thread only). */
export async function runSeekFrameLoop(
  args: FrameLoopArgs & {
    video: HTMLVideoElement;
    durationSec: number;
  },
): Promise<void> {
  const {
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
  } = args;

  const wasPaused = video.paused;
  video.pause();
  renderer.setVideoElement(video);

  try {
    for (let i = 0; i < total; i++) {
      throwIfAborted();
      const t = Math.min(i * frameDurSec, Math.max(0, durationSec - frameDurSec));

      const d0 = performance.now();
      await seekVideoFrame(video, t);
      timings?.add("decode", performance.now() - d0);

      const r0 = performance.now();
      renderer.setCamera(readCamera(cameraPath, i));
      renderer.setCursor(cursorTimeline.at(t));
      renderer.draw();
      timings?.add("render", performance.now() - r0);

      const e0 = performance.now();
      await canvasSource.add(t, frameDurSec);
      timings?.add("encode", performance.now() - e0);

      timings?.markFrame();
      reportProgress(i);
    }
  } finally {
    if (!wasPaused) {
      void video.play().catch(() => undefined);
    }
  }
}
