import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle,
  Export as ExportIcon,
  FilmStrip,
  FolderOpen,
  Info,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import type { InputEvent } from "../../core/events/types";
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
import { pickExportSavePath, suggestExportFilename } from "../../lib/tauri";

const PRESET_META: { value: ExportPreset; title: string; subtitle: string }[] = [
  { value: "1080p", title: "1080p", subtitle: "Full HD" },
  { value: "2k", title: "2K", subtitle: "QHD" },
  { value: "4k", title: "4K", subtitle: "Ultra HD" },
];

export function ExportDialog({
  open,
  onClose,
  project,
  videoEl,
  cursor,
  events = [],
}: {
  open: boolean;
  onClose: () => void;
  project: ProjectV1;
  videoEl: HTMLVideoElement | null;
  cursor: CursorSample[];
  events?: InputEvent[];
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
  const [phase, setPhase] = useState<"encode" | "finalize" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outputPath, setOutputPath] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lastDirRef = useRef<string | null>(null);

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
    let cancelled = false;
    void (async () => {
      const next: Record<ExportPreset, boolean> = { "1080p": true, "2k": true, "4k": true };
      for (const p of ["1080p", "2k", "4k"] as ExportPreset[]) {
        const s = resolveExportSize(project.aspect, p, project.source.width, project.source.height);
        next[p] = await probeExportSupport(s.width, s.height, fps);
      }
      if (!cancelled) setSupport(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [open, fps, project.aspect, project.source.width, project.source.height]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && progress === null) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, progress, onClose]);

  useEffect(() => {
    if (!open) {
      setError(null);
      setProgress(null);
      setPhase(null);
    }
  }, [open]);

  if (!open) return null;

  const isRendering = progress !== null;
  const mbps = estimateBitrateMbps(preset, fps, quality);
  const durationSec = Math.max(0, project.durationMs / 1000);
  const estMb = ((mbps * durationSec) / 8).toFixed(1);
  const pct = progress !== null ? Math.round(progress * 100) : 0;
  const phaseLabel = phase === "finalize" ? "Finalizing MP4…" : "Rendering MP4…";
  const suggestedName = suggestExportFilename(project.name, preset);
  const outputLabel = outputPath
    ? outputPath.split(/[/\\]/).pop() || outputPath
    : suggestedName;
  const outputDirHint = outputPath
    ? outputPath.replace(/[/\\][^/\\]+$/, "") || outputPath
    : "Choose where to save the MP4";

  const handleCancel = () => {
    abortRef.current?.abort();
    setProgress(null);
    setPhase(null);
    onClose();
  };

  const browseOutput = async () => {
    setError(null);
    const defaultPath = outputPath
      ? outputPath
      : lastDirRef.current
        ? `${lastDirRef.current.replace(/[/\\]+$/, "")}/${suggestedName}`
        : suggestedName;
    const picked = await pickExportSavePath(defaultPath);
    if (!picked) return;
    const withExt = /\.mp4$/i.test(picked) ? picked : `${picked}.mp4`;
    setOutputPath(withExt);
    const dir = withExt.replace(/[/\\][^/\\]+$/, "");
    if (dir && dir !== withExt) lastDirRef.current = dir;
  };

  const start = async () => {
    if (!videoEl) {
      setError("Video stream is still initializing. Wait a moment and retry.");
      return;
    }

    let target = outputPath;
    if (!target) {
      const picked = await pickExportSavePath(
        lastDirRef.current
          ? `${lastDirRef.current.replace(/[/\\]+$/, "")}/${suggestedName}`
          : suggestedName,
      );
      if (!picked) return;
      target = /\.mp4$/i.test(picked) ? picked : `${picked}.mp4`;
      setOutputPath(target);
      const dir = target.replace(/[/\\][^/\\]+$/, "");
      if (dir && dir !== target) lastDirRef.current = dir;
    }

    setError(null);
    setProgress(0);
    setPhase("encode");
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const result = await runExport({
        video: videoEl,
        outputPath: target,
        width: size.width,
        height: size.height,
        fps,
        preset,
        quality,
        durationSec,
        style: project.style,
        segments: project.zoom.segments,
        params: project.zoom.params,
        cursor,
        events,
        signal: ac.signal,
        onProgress: (r) => {
          setProgress(r);
          setPhase(r >= 0.94 ? "finalize" : "encode");
        },
      });
      // Browser/dev fallback still returns a Blob — trigger a download.
      if (result.blob && !result.path) {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(result.blob);
        a.download = target.split(/[/\\]/).pop() || "export.mp4";
        a.click();
        URL.revokeObjectURL(a.href);
      }
      setProgress(null);
      setPhase(null);
      onClose();
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") {
        setProgress(null);
        setPhase(null);
        return;
      }
      setError(e instanceof Error ? e.message : String(e));
      setProgress(null);
      setPhase(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-canvas/75 p-4 backdrop-blur-md"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isRendering) onClose();
      }}
    >
      <DoubleBezel className="animate-modal-enter w-full max-w-[480px]">
        <div className="divide-y divide-hairline">
          {/* Header */}
          <div className="flex items-center justify-between gap-3 px-5 py-4">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-hairline bg-panel-raised text-accent">
                <FilmStrip size={16} weight="regular" />
              </span>
              <div className="min-w-0">
                <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-text-primary">
                  Export Video
                </h2>
                <p className="truncate text-[11px] text-text-muted">
                  {project.name} · H.264 MP4
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={isRendering}
              onClick={onClose}
              title="Close"
              className="fluid flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-text-muted hover:bg-white/[0.06] hover:text-text-primary disabled:pointer-events-none disabled:opacity-35"
            >
              <X size={14} weight="bold" />
            </button>
          </div>

          {/* Telemetry Summary Strip */}
          <div className="grid grid-cols-3 divide-x divide-hairline bg-surface/60">
            <div className="px-4 py-2.5">
              <div className="text-[10px] text-text-muted">Output Size</div>
              <div className="mt-0.5 font-mono text-[12px] font-medium tabular-nums text-text-primary">
                {size.width}×{size.height}
              </div>
            </div>
            <div className="px-4 py-2.5">
              <div className="text-[10px] text-text-muted">Target Bitrate</div>
              <div className="mt-0.5 font-mono text-[12px] font-medium tabular-nums text-text-primary">
                {mbps.toFixed(1)} Mbps
              </div>
            </div>
            <div className="px-4 py-2.5">
              <div className="text-[10px] text-text-muted">Est. File Size</div>
              <div className="mt-0.5 font-mono text-[12px] font-medium tabular-nums text-text-primary">
                ~{estMb} MB
              </div>
            </div>
          </div>

          {/* Export Configuration Controls */}
          <div className="space-y-4 px-5 py-4">
            {/* Resolution Cards */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[12px] font-medium text-text-secondary">Resolution</span>
                <span className="font-mono text-[11px] text-text-muted">
                  Aspect {project.aspect}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {PRESET_META.map((item) => {
                  const supported = support[item.value];
                  const active = preset === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      disabled={isRendering || !supported}
                      title={!supported ? "Encoder does not support this preset" : undefined}
                      onClick={() => setPreset(item.value)}
                      className={`fluid relative flex cursor-pointer flex-col items-start rounded-lg border px-3 py-2.5 text-left active:scale-[0.98] disabled:pointer-events-none disabled:opacity-35 ${
                        active
                          ? "border-accent/75 bg-accent/14 text-text-primary"
                          : "border-hairline bg-surface/80 text-text-secondary hover:border-hairline-strong hover:bg-panel-raised hover:text-text-primary"
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <span className="font-mono text-[13px] font-semibold text-text-primary">
                          {item.title}
                        </span>
                        {active ? (
                          <CheckCircle size={14} weight="fill" className="text-accent" />
                        ) : null}
                      </div>
                      <span className="mt-0.5 text-[11px] text-text-muted">{item.subtitle}</span>
                    </button>
                  );
                })}
              </div>

              {upscaleWarn ? (
                <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-2.5 py-2 text-[11px] leading-snug text-amber-200/90">
                  <Info size={14} weight="fill" className="mt-0.5 shrink-0 text-warning" />
                  <span>
                    Source is lower than this preset. Zoomed segments remain crisp, while full-frame
                    detail will upscale.
                  </span>
                </div>
              ) : null}
            </div>

            {/* Frame Rate + Quality */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 text-[12px] font-medium text-text-secondary">Frame Rate</div>
                <Segmented<"30" | "60">
                  fullWidth
                  disabled={isRendering}
                  value={String(fps) as "30" | "60"}
                  onChange={(v) => setFps(Number(v) as 30 | 60)}
                  options={[
                    { value: "30", label: "30 FPS" },
                    { value: "60", label: "60 FPS" },
                  ]}
                />
              </div>
              <div>
                <div className="mb-1.5 text-[12px] font-medium text-text-secondary">Quality</div>
                <Segmented<ExportQuality>
                  fullWidth
                  disabled={isRendering}
                  value={quality}
                  onChange={setQuality}
                  options={[
                    { value: "low", label: "Compact" },
                    { value: "standard", label: "Standard" },
                    { value: "high", label: "Studio" },
                  ]}
                />
              </div>
            </div>

            {/* Output destination */}
            <div>
              <div className="mb-1.5 text-[12px] font-medium text-text-secondary">Save to</div>
              <div className="flex items-stretch gap-2">
                <div className="min-w-0 flex-1 rounded-lg border border-hairline bg-canvas/75 px-3 py-2">
                  <div
                    className="truncate font-mono text-[12px] font-medium text-text-primary"
                    title={outputPath ?? suggestedName}
                  >
                    {outputLabel}
                  </div>
                  <div
                    className="mt-0.5 truncate text-[11px] text-text-muted"
                    title={outputPath ?? undefined}
                  >
                    {outputDirHint}
                  </div>
                </div>
                <IslandButton
                  variant="ghost"
                  size="sm"
                  disabled={isRendering}
                  onClick={() => void browseOutput()}
                  icon={<FolderOpen size={14} weight="regular" />}
                  title="Choose save location"
                  className="shrink-0 self-center"
                >
                  Browse
                </IslandButton>
              </div>
            </div>

            {/* Render Progress */}
            {isRendering ? (
              <div className="space-y-2 rounded-lg border border-hairline bg-canvas/75 p-3">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-medium text-text-primary">{phaseLabel}</span>
                  <span className="font-mono tabular-nums text-accent">{pct}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full w-full origin-left bg-accent transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    style={{ transform: `scaleX(${Math.max(0.02, progress ?? 0)})` }}
                  />
                </div>
              </div>
            ) : null}

            {/* Inline Error */}
            {error ? (
              <div className="flex items-start gap-2 rounded-lg border border-record/35 bg-record/10 px-3 py-2 text-[12px] text-red-200">
                <WarningCircle size={15} weight="fill" className="mt-0.5 shrink-0 text-record" />
                <span className="leading-snug">{error}</span>
              </div>
            ) : null}
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2 bg-surface/50 px-5 py-3.5">
            <IslandButton variant="ghost" size="sm" onClick={handleCancel}>
              {isRendering ? "Abort Render" : "Cancel"}
            </IslandButton>
            <IslandButton
              variant="primary"
              size="sm"
              disabled={isRendering || !support[preset]}
              onClick={() => void start()}
              icon={<ExportIcon size={14} weight="regular" />}
            >
              {isRendering ? `${phaseLabel.replace("…", "")} ${pct}%` : "Export MP4"}
            </IslandButton>
          </div>
        </div>
      </DoubleBezel>
    </div>
  );
}
