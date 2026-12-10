import { beginDiskWriter } from "./diskTarget";
import type { ExportOptions, ExportResult } from "./exportTypes";
import type { ExportTimings } from "./exportTimings";
import type { ExportWorkerIn, ExportWorkerOut } from "./export.worker";

/** Probe once: OffscreenCanvas + Worker + presumed WebGL/VideoEncoder in workers. */
export function canUseExportWorker(): boolean {
  if (typeof Worker === "undefined") return false;
  if (typeof OffscreenCanvas === "undefined") return false;
  if (typeof VideoEncoder === "undefined") return false;
  if (!("__TAURI_INTERNALS__" in window)) return false;
  try {
    const c = new OffscreenCanvas(2, 2);
    const gl = c.getContext("webgl2");
    return !!gl;
  } catch {
    return false;
  }
}

/**
 * Run compose/encode in a worker. Disk writes stay on the main thread
 * (Tauri invoke is window-only) via transferable ArrayBuffers.
 */
export async function runExportInWorker(
  opts: ExportOptions,
  timings: ExportTimings,
): Promise<ExportResult> {
  if (!opts.outputPath) throw new Error("worker export requires outputPath");

  const srcUrl = opts.video.currentSrc || opts.video.src;
  if (!srcUrl) throw new Error("video has no source URL");

  const writer = await beginDiskWriter(opts.outputPath);
  const worker = new Worker(new URL("./export.worker.ts", import.meta.url), {
    type: "module",
  });

  const throwIfAborted = () => {
    if (opts.signal?.aborted) throw new DOMException("Aborted", "AbortError");
  };

  return new Promise<ExportResult>((resolve, reject) => {
    let settled = false;

    const fail = async (err: unknown) => {
      if (settled) return;
      settled = true;
      opts.signal?.removeEventListener("abort", onAbort);
      worker.terminate();
      await writer.abort().catch(() => undefined);
      reject(err instanceof Error ? err : new Error(String(err)));
    };

    const onAbort = () => {
      worker.postMessage({ type: "cancel" } satisfies ExportWorkerIn);
      void fail(new DOMException("Aborted", "AbortError"));
    };
    opts.signal?.addEventListener("abort", onAbort, { once: true });

    worker.onmessage = (ev: MessageEvent<ExportWorkerOut>) => {
      const msg = ev.data;
      if (msg.type === "progress") {
        opts.onProgress?.(msg.ratio);
        return;
      }
      if (msg.type === "chunk") {
        void (async () => {
          try {
            throwIfAborted();
            const data = new Uint8Array(msg.buffer);
            await timings.measureAsync("write", () =>
              writer.writeChunk(data, msg.offset),
            );
            worker.postMessage({
              type: "chunk-ack",
              id: msg.id,
            } satisfies ExportWorkerIn);
          } catch (e) {
            worker.postMessage({
              type: "chunk-error",
              id: msg.id,
              message: e instanceof Error ? e.message : String(e),
            } satisfies ExportWorkerIn);
            await fail(e);
          }
        })();
        return;
      }
      if (msg.type === "done") {
        void (async () => {
          try {
            if (settled) return;
            settled = true;
            opts.signal?.removeEventListener("abort", onAbort);
            await writer.finish();
            worker.terminate();
            opts.onProgress?.(1);
            resolve({ path: opts.outputPath });
          } catch (e) {
            settled = false;
            await fail(e);
          }
        })();
        return;
      }
      if (msg.type === "timings") {
        for (const [k, v] of Object.entries(msg.stagesMs)) {
          if (typeof v === "number") {
            timings.add(k as "decode" | "render" | "encode" | "finalize", v);
          }
        }
        for (let i = 0; i < msg.frames; i++) timings.markFrame();
        return;
      }
      if (msg.type === "error") {
        void fail(new Error(msg.message));
      }
    };

    worker.onerror = (e) => {
      void fail(e.error ?? new Error(e.message || "export worker error"));
    };

    const startMsg: ExportWorkerIn = {
      type: "start",
      payload: {
        srcUrl,
        width: opts.width,
        height: opts.height,
        fps: opts.fps,
        preset: opts.preset,
        quality: opts.quality,
        durationSec: opts.durationSec,
        style: opts.style,
        segments: opts.segments,
        params: opts.params,
        cursor: opts.cursor,
        events: opts.events ?? [],
      },
    };
    worker.postMessage(startMsg);
  });
}
