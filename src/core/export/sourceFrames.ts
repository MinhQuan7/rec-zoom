import type { Input, VideoSample, VideoSampleSink } from "mediabunny";

export type FrameProvider = {
  /** Yield one decoded sample per export timestamp (may be null → reuse previous). */
  samplesAtTimestamps: (
    timestamps: Iterable<number>,
  ) => AsyncGenerator<VideoSample | null, void, unknown>;
  close: () => void;
};

/**
 * Open a sequential WebCodecs decode path from a media URL / blob URL.
 * Works in window and worker contexts (no HTMLVideoElement required).
 */
export async function openDecodedFrameProviderFromUrl(
  src: string,
): Promise<FrameProvider | null> {
  if (!src) return null;

  try {
    const { Input, ALL_FORMATS, UrlSource, BlobSource, VideoSampleSink } =
      await import("mediabunny");

    const input = new Input({
      source: await openSource(src, UrlSource, BlobSource),
      formats: ALL_FORMATS,
    });

    const track = await input.getPrimaryVideoTrack();
    if (!track) {
      input.dispose();
      return null;
    }

    if (!(await track.canDecode())) {
      input.dispose();
      return null;
    }

    const sink = new VideoSampleSink(track);
    return wrapSink(input, sink);
  } catch {
    return null;
  }
}

/**
 * Open a sequential WebCodecs decode path from the preview video's URL.
 * Much faster than HTMLVideoElement seek-per-frame for offline export.
 */
export async function openDecodedFrameProvider(
  video: HTMLVideoElement,
): Promise<FrameProvider | null> {
  return openDecodedFrameProviderFromUrl(video.currentSrc || video.src);
}

async function openSource(
  src: string,
  UrlSource: typeof import("mediabunny").UrlSource,
  BlobSource: typeof import("mediabunny").BlobSource,
) {
  // blob: URLs are already in-memory — BlobSource is the most reliable reader.
  if (src.startsWith("blob:")) {
    const res = await fetch(src);
    if (!res.ok) throw new Error(`Failed to load source (${res.status})`);
    return new BlobSource(await res.blob(), { maxCacheSize: 64 * 1024 * 1024 });
  }
  return new UrlSource(src);
}

function wrapSink(input: Input, sink: VideoSampleSink): FrameProvider {
  return {
    samplesAtTimestamps(timestamps) {
      return sink.samplesAtTimestamps(timestamps);
    },
    close() {
      try {
        input.dispose();
      } catch {
        /* already disposed */
      }
    },
  };
}

/**
 * Fallback: seek HTMLVideoElement to each timestamp.
 * Used only when WebCodecs demux/decode path is unavailable.
 */
export async function seekVideoFrame(
  video: HTMLVideoElement,
  t: number,
): Promise<void> {
  const target = Math.max(0, t);
  if (Math.abs(video.currentTime - target) < 0.0005 && video.readyState >= 2) {
    return;
  }

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (ok: boolean, err?: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (ok) resolve();
      else reject(err ?? new Error("seek failed"));
    };

    const onSeeked = () => {
      // Prefer painted frame when RVFC exists (avoids uploading stale texture).
      const anyVideo = video as HTMLVideoElement & {
        requestVideoFrameCallback?: (cb: () => void) => number;
        cancelVideoFrameCallback?: (id: number) => void;
      };
      if (typeof anyVideo.requestVideoFrameCallback === "function") {
        const id = anyVideo.requestVideoFrameCallback(() => finish(true));
        window.setTimeout(() => {
          anyVideo.cancelVideoFrameCallback?.(id);
          if (!settled) finish(true);
        }, 80);
        return;
      }
      finish(true);
    };

    const onError = () => finish(false, new Error("seek failed"));

    const cleanup = () => {
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
    };

    video.addEventListener("seeked", onSeeked);
    video.addEventListener("error", onError);
    video.currentTime = target;
  });
}
