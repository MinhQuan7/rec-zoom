/// <reference lib="webworker" />

/**
 * Worker entry reserved for OffscreenCanvas export.
 * MVP uses main-thread `runExport.ts` (seek + WebGL + WebCodecs) for reliability.
 * This worker re-exports the message protocol for future off-thread path.
 */

export type ExportWorkerIn =
  | { type: "start"; /* payload mirrored from runExport */ }
  | { type: "cancel" };

export type ExportWorkerOut =
  | { type: "progress"; ratio: number }
  | { type: "done"; buffer: ArrayBuffer }
  | { type: "error"; message: string };

declare const self: DedicatedWorkerGlobalScope;

self.onmessage = (ev: MessageEvent<ExportWorkerIn>) => {
  if (ev.data.type === "cancel") return;
  self.postMessage({
    type: "error",
    message: "Use main-thread runExport for MVP; worker path deferred",
  } satisfies ExportWorkerOut);
};
