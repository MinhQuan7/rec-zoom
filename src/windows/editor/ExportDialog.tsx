import { useEffect, useMemo, useRef, useState } from "react";
import type { AspectRatio, ExportPreset, ExportQuality, ProjectV1 } from "../../core/project/schema";
import {
  estimateBitrateMbps,
  probeExportSupport,
  resolveExportSize,
} from "../../core/export/presets";
import { Segmented } from "../../ui/Segmented";
import { IslandButton } from "../../ui/IslandButton";
import { DoubleBezel } from "../../ui/DoubleBezel";
import { runExport } from "../../core/export/runExport";
import type { CursorSample } from "../../core/zoom/camera";
import { writeExportFile } from "../../lib/tauri";
import { Export as ExportIcon } from "@phosphor-icons/react";

export function ExportDialog({
  open,
  onClose,
  project,
  videoEl,
  cursor,
}: {
  open: boolean;
  onClose: () => void;
  project: ProjectV1;
  videoEl: HTMLVideoElement | null;
  cursor: CursorSample[];
}) {
  const [preset, setPreset] = useState<ExportPreset>(
    project.exportDefaults?.preset ?? "1080p",
  );
  const [fps, setFps] = useState<30 | 60>(project.exportDefaults?.fps ?? 60);
  const [quality, setQuality] = useState<ExportQuality>(
    project.exportDefaults?.quality ?? "standard",
  );
  const [support, setSupport] = useState<Record<ExportPreset, boolean>>({
    "1080p": true,
    "2k": true,
    "4k": true,
  });
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const size = useMemo(
    () =>
      resolveExportSize(
        project.aspect as AspectRatio,
        preset,
        project.source.width,
        project.source.height,
      ),
    [project, preset],
  );

  const sourceShort = Math.min(project.source.width, project.source.height);
  const targetShort = Math.min(size.width, size.height);
  const upscaleWarn = sourceShort < targetShort;

  useEffect(() => {
    if (!open) return;
    void (async () => {
      const next = { ...support };
      for (const p of ["1080p", "2k", "4k"] as ExportPreset[]) {
        const s = resolveExportSize(project.aspect, p, project.source.width, project.source.height);
        next[p] = await probeExportSupport(s.width, s.height, fps);
      }
      setSupport(next);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, fps, project.aspect]);

  if (!open) return null;

  const mbps = estimateBitrateMbps(preset, fps, quality);
  const estMb = ((mbps * (project.durationMs / 1000)) / 8).toFixed(1);

  const start = async () => {
    if (!videoEl) {
      setError("Video not ready");
      return;
    }
    setError(null);
    setProgress(0);
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const blob = await runExport({
        video: videoEl,
        width: size.width,
        height: size.height,
        fps,
        preset,
        quality,
        durationSec: project.durationMs / 1000,
        style: project.style,
        segments: project.zoom.segments,
        params: project.zoom.params,
        cursor,
        signal: ac.signal,
        onProgress: (r) => setProgress(r),
      });
      const buf = new Uint8Array(await blob.arrayBuffer());
      await writeExportFile(`output-${preset}.mp4`, buf);
      setProgress(null);
      onClose();
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") {
        setProgress(null);
        return;
      }
      setError(e instanceof Error ? e.message : String(e));
      setProgress(null);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 backdrop-blur-3xl">
      <DoubleBezel className="w-[440px]">
        <div className="space-y-4 p-5">
          <div>
            <div className="text-[10px] uppercase tracking-[0.2em] text-white/40">Export</div>
            <div className="text-lg text-white">Render your recording</div>
          </div>

          <div>
            <div className="mb-2 text-[11px] text-white/50">Resolution</div>
            <Segmented<ExportPreset>
              value={preset}
              onChange={setPreset}
              options={[
                { value: "1080p", label: "1080p", disabled: !support["1080p"] },
                { value: "2k", label: "2K", disabled: !support["2k"] },
                {
                  value: "4k",
                  label: "4K",
                  disabled: !support["4k"],
                  title: support["4k"] ? undefined : "GPU does not support this preset",
                },
              ]}
            />
            <div className="mt-2 font-mono text-[11px] text-white/45">
              {size.width}×{size.height}
            </div>
            {upscaleWarn ? (
              <div className="mt-1 text-[11px] text-amber-300/80">
                Source is lower than this preset — zoom regions stay sharper, overall detail will not
                increase much.
              </div>
            ) : null}
          </div>

          <div className="flex gap-4">
            <div>
              <div className="mb-2 text-[11px] text-white/50">FPS</div>
              <Segmented<"30" | "60">
                value={String(fps) as "30" | "60"}
                onChange={(v) => setFps(Number(v) as 30 | 60)}
                options={[
                  { value: "30", label: "30" },
                  { value: "60", label: "60" },
                ]}
              />
            </div>
            <div>
              <div className="mb-2 text-[11px] text-white/50">Quality</div>
              <Segmented<ExportQuality>
                value={quality}
                onChange={setQuality}
                options={[
                  { value: "low", label: "Low" },
                  { value: "standard", label: "Std" },
                  { value: "high", label: "High" },
                ]}
              />
            </div>
          </div>

          <div className="text-[11px] text-white/45">
            ~{mbps.toFixed(1)} Mbps · est. {estMb} MB
          </div>

          {progress !== null ? (
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full bg-white transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </div>
          ) : null}
          {error ? <div className="text-[12px] text-red-300">{error}</div> : null}

          <div className="flex justify-end gap-2 pt-1">
            <IslandButton
              variant="ghost"
              onClick={() => {
                abortRef.current?.abort();
                setProgress(null);
                onClose();
              }}
            >
              Cancel
            </IslandButton>
            <IslandButton
              variant="primary"
              disabled={progress !== null || !support[preset]}
              onClick={() => void start()}
              icon={<ExportIcon size={14} weight="light" />}
            >
              Export
            </IslandButton>
          </div>
        </div>
      </DoubleBezel>
    </div>
  );
}
