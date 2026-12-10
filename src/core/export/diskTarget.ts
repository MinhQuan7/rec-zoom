import type { ExportTimings } from "./exportTimings";

export type DiskWriter = {
  handleId: number;
  writeChunk: (data: Uint8Array, offset: number) => Promise<void>;
  finish: () => Promise<void>;
  abort: () => Promise<void>;
};

async function invokeRaw(
  cmd: string,
  body: Uint8Array,
  headers: Record<string, string>,
): Promise<void> {
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke(cmd, body, { headers });
}

async function invokeJson<T>(cmd: string, args: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

/** Open a streaming export file on disk (Tauri). Returns a raw-IPC writer. */
export async function beginDiskWriter(path: string): Promise<DiskWriter> {
  const handleId = await invokeJson<number>("begin_export_file", { path });
  let chain: Promise<void> = Promise.resolve();
  let aborted = false;

  const writeChunk = (data: Uint8Array, offset: number): Promise<void> => {
    if (aborted) return Promise.reject(new DOMException("Aborted", "AbortError"));

    // Copy so mediabunny can reuse its buffer while IPC owns this one.
    const copy = data.slice();
    const run = () =>
      invokeRaw("write_export_chunk", copy, {
        "x-handle": String(handleId),
        "x-offset": String(offset),
      });

    // Serialize seeks/writes on one file handle.
    const next = chain.then(run, run);
    chain = next.catch(() => undefined);
    return next;
  };

  return {
    handleId,
    writeChunk,
    async finish() {
      await chain;
      await invokeJson("finish_export_file", { handle: handleId });
    },
    async abort() {
      aborted = true;
      try {
        await chain.catch(() => undefined);
      } finally {
        await invokeJson("abort_export_file", { handle: handleId }).catch(() => undefined);
      }
    },
  };
}

/**
 * mediabunny StreamTarget that seeks/writes each chunk via Tauri raw IPC.
 * WritableStream backpressure throttles the muxer when disk writes lag.
 */
export async function createDiskStreamTarget(
  writer: DiskWriter,
  timings?: ExportTimings,
): Promise<{
  target: import("mediabunny").StreamTarget;
  flush: () => Promise<void>;
}> {
  const { StreamTarget } = await import("mediabunny");

  let lastWrite: Promise<void> = Promise.resolve();

  const writable = new WritableStream<{ data: Uint8Array; position: number }>(
    {
      write(chunk) {
        const p = timings
          ? timings.measureAsync("write", () => writer.writeChunk(chunk.data, chunk.position))
          : writer.writeChunk(chunk.data, chunk.position);
        lastWrite = p.catch(() => undefined);
        return p;
      },
    },
    // Allow a few in-flight chunks for throughput while still applying backpressure.
    new CountQueuingStrategy({ highWaterMark: 4 }),
  );

  const target = new StreamTarget(writable, {
    chunked: true,
    chunkSize: 8 * 1024 * 1024,
  });

  return {
    target,
    flush: async () => {
      await lastWrite;
    },
  };
}
