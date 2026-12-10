/** Lightweight export stage timers for before/after perf comparisons. */

export type ExportStage = "decode" | "render" | "encode" | "write" | "finalize" | "total";

export type ExportTimingsSummary = {
  frames: number;
  stagesMs: Partial<Record<ExportStage, number>>;
  effectiveFps: Partial<Record<"decode" | "render" | "encode", number>>;
};

export function createExportTimings() {
  const stagesMs: Partial<Record<ExportStage, number>> = {};
  let frames = 0;
  const wallStart = performance.now();

  const add = (stage: ExportStage, ms: number) => {
    stagesMs[stage] = (stagesMs[stage] ?? 0) + ms;
  };

  return {
    measure<T>(stage: ExportStage, fn: () => T): T {
      const t0 = performance.now();
      const result = fn();
      add(stage, performance.now() - t0);
      return result;
    },

    async measureAsync<T>(stage: ExportStage, fn: () => Promise<T>): Promise<T> {
      const t0 = performance.now();
      try {
        return await fn();
      } finally {
        add(stage, performance.now() - t0);
      }
    },

    add,
    markFrame() {
      frames += 1;
    },

    summary(): ExportTimingsSummary {
      const total = performance.now() - wallStart;
      stagesMs.total = total;
      const effectiveFps: ExportTimingsSummary["effectiveFps"] = {};
      for (const stage of ["decode", "render", "encode"] as const) {
        const ms = stagesMs[stage];
        if (ms && ms > 0 && frames > 0) {
          effectiveFps[stage] = (frames * 1000) / ms;
        }
      }
      return { frames, stagesMs, effectiveFps };
    },

    log(label = "export") {
      const s = this.summary();
      const parts = Object.entries(s.stagesMs)
        .map(([k, v]) => `${k}=${((v ?? 0) / 1000).toFixed(2)}s`)
        .join(" ");
      const fpsParts = Object.entries(s.effectiveFps)
        .map(([k, v]) => `${k}≈${(v ?? 0).toFixed(0)}fps`)
        .join(" ");
      console.info(
        `[${label}] frames=${s.frames} ${parts}${fpsParts ? ` | ${fpsParts}` : ""}`,
      );
      return s;
    },
  };
}

export type ExportTimings = ReturnType<typeof createExportTimings>;
