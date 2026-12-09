import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Export as ExportIcon,
  FilmSlate,
  X,
} from "@phosphor-icons/react";
import { Preview } from "./Preview";
import { Inspector } from "./Inspector";
import { Timeline } from "./Timeline";
import { ExportDialog } from "./ExportDialog";
import { IslandButton } from "../../ui/IslandButton";
import { BrandMark } from "../../ui/BrandMark";
import { DonateButton } from "../../ui/DonateButton";
import { DoubleBezel } from "../../ui/DoubleBezel";
import { useAppStore } from "../../store/appStore";
import { extractActions } from "../../core/zoom/actions";
import { generateSegments } from "../../core/zoom/generate";
import { cursorPathFromEvents } from "../../core/zoom/cursorTrack";
import {
  closeApp,
  loadProject,
  prepareRecorderWindow,
  saveProject,
} from "../../lib/tauri";
import type { ZoomSegment } from "../../core/project/schema";
import { assertNoKeyContent } from "../../core/events/types";

function formatShortTime(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function Editor({ onBackToRecorder }: { onBackToRecorder?: () => void }) {
  const {
    project,
    setProject,
    events,
    setEvents,
    cursorPath,
    setCursorPath,
    videoUrl,
    setVideoUrl,
    selectedSegmentId,
    setSelectedSegmentId,
    settings,
  } = useAppStore();

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [cameraScale, setCameraScale] = useState(1);
  const [exportOpen, setExportOpen] = useState(false);
  const [focusPick, setFocusPick] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const videoProbe = useRef<HTMLVideoElement | null>(null);
  const projectRef = useRef(project);
  const saveDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentTimeRef = useRef(0);
  const totalDurationRef = useRef(1);
  projectRef.current = project;

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("project");
    if (!id || project) return;
    let revokeVideoUrl: (() => void) | undefined;
    let cancelled = false;
    void (async () => {
      try {
        const data = await loadProject(id);
        if (cancelled) {
          data.revokeVideoUrl();
          return;
        }
        assertNoKeyContent(data.events);
        revokeVideoUrl = data.revokeVideoUrl;
        setProject(data.project);
        setEvents(data.events);
        setVideoUrl(data.videoUrl);
        setCursorPath(cursorPathFromEvents(data.events));
      } catch (e) {
        console.error(e);
        if (!cancelled) setLoadError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
      revokeVideoUrl?.();
    };
  }, [project, setProject, setEvents, setVideoUrl, setCursorPath]);

  const fps = project?.source.fps ?? 60;
  const totalDuration = durationSec || (project ? project.durationMs / 1000 : 0) || 1;
  currentTimeRef.current = currentTime;
  totalDurationRef.current = totalDuration;

  const togglePlay = useCallback(() => {
    setPlaying((p) => !p);
  }, []);

  const stepFrame = useCallback(
    (deltaFrames: number) => {
      setPlaying(false);
      setCurrentTime((t) => Math.min(totalDuration, Math.max(0, t + deltaFrames / fps)));
    },
    [fps, totalDuration],
  );

  useEffect(() => {
    if (!project && !videoUrl) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;

      if (e.code === "Space") {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.code === "Delete" || e.code === "Backspace") {
        if (selectedSegmentId && project) {
          const next = {
            ...project,
            zoom: {
              ...project.zoom,
              segments: project.zoom.segments.filter((s) => s.id !== selectedSegmentId),
            },
          };
          setProject(next);
          void saveProject(next);
          setSelectedSegmentId(null);
        }
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        stepFrame(-1);
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        stepFrame(1);
      } else if (e.code === "Escape") {
        setFocusPick(false);
        setSelectedSegmentId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [project, selectedSegmentId, setProject, setSelectedSegmentId, videoUrl, stepFrame]);

  useEffect(() => {
    if (!project || project.zoom.segments.length > 0 || events.length === 0) return;
    const actions = extractActions(events);
    const segs = generateSegments(
      actions,
      project.durationMs / 1000 || durationSec || 1,
      { ...settings.zoomParams, ...project.zoom.params },
    );
    const next = {
      ...project,
      zoom: { ...project.zoom, segments: segs },
    };
    setProject(next);
    void saveProject(next);
  }, [project, events, durationSec, settings.zoomParams, setProject]);

  const hiddenVideo = useMemo(() => {
    if (typeof document === "undefined") return null;
    if (!videoProbe.current) {
      videoProbe.current = document.createElement("video");
      videoProbe.current.playsInline = true;
      videoProbe.current.preload = "auto";
    }
    if (videoUrl) videoProbe.current.src = videoUrl;
    return videoProbe.current;
  }, [videoUrl]);

  if (!project) {
    return (
      <div className="studio-stage-grid flex h-[100dvh] items-center justify-center p-6">
        <DoubleBezel className="w-full max-w-md">
          <div className="flex flex-col items-center gap-4 p-6 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-hairline bg-panel-raised text-text-secondary">
              <FilmSlate size={22} weight="regular" />
            </div>
            <div>
              <h1 className="text-[15px] font-semibold text-text-primary">
                {loadError ? "Unable to open project" : "No recording loaded"}
              </h1>
              <p className="mt-1 text-[12px] leading-relaxed text-text-secondary">
                {loadError
                  ? loadError
                  : "Finish a screen recording in the capture studio to open it in the editor."}
              </p>
            </div>
            <div className="flex items-center gap-2 pt-1">
              {onBackToRecorder ? (
                <IslandButton
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    void prepareRecorderWindow();
                    onBackToRecorder();
                  }}
                  icon={<ArrowLeft size={13} />}
                >
                  Open Recorder
                </IslandButton>
              ) : null}
              <IslandButton
                variant="ghost"
                size="sm"
                onClick={() => void closeApp()}
                icon={<X size={13} />}
              >
                Close
              </IslandButton>
            </div>
          </div>
        </DoubleBezel>
      </div>
    );
  }

  const selectedSegment =
    project.zoom.segments.find((s) => s.id === selectedSegmentId) ?? null;

  const updateSegments = useCallback(
    (segments: ZoomSegment[], opts?: { debounceSaveMs?: number }) => {
      const base = projectRef.current;
      if (!base) return;
      const next = { ...base, zoom: { ...base.zoom, segments } };
      projectRef.current = next;
      setProject(next);

      const delay = opts?.debounceSaveMs;
      if (delay && delay > 0) {
        if (saveDebounceRef.current) clearTimeout(saveDebounceRef.current);
        saveDebounceRef.current = setTimeout(() => {
          saveDebounceRef.current = null;
          const latest = projectRef.current;
          if (latest) void saveProject(latest);
        }, delay);
        return;
      }

      if (saveDebounceRef.current) {
        clearTimeout(saveDebounceRef.current);
        saveDebounceRef.current = null;
      }
      void saveProject(next);
    },
    [setProject],
  );

  useEffect(() => {
    return () => {
      if (saveDebounceRef.current) clearTimeout(saveDebounceRef.current);
    };
  }, []);

  const onWheelUpdateSegment = useCallback(
    (seg: ZoomSegment) => {
      const base = projectRef.current;
      if (!base) return;
      updateSegments(
        base.zoom.segments.map((s) => (s.id === seg.id ? seg : s)),
        { debounceSaveMs: 280 },
      );
    },
    [updateSegments],
  );

  // Plain wheel (or Alt+wheel) scrubs playhead + preview: down → earlier (trái), up → later (phải).
  // Ctrl/Meta left for zoom. Inspector aside keeps native vertical scroll.
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (target?.closest("aside")) return;

      e.preventDefault();
      const dy =
        e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
      const dur = totalDurationRef.current;
      const next = Math.min(dur, Math.max(0, currentTimeRef.current - dy * 0.004));
      currentTimeRef.current = next; // accumulate across rapid wheel ticks before React commit
      setPlaying(false);
      setCurrentTime(next);
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => window.removeEventListener("wheel", onWheel);
  }, []);

  return (
    <div className="flex h-[100dvh] min-h-0 flex-col bg-canvas text-text-primary">
      {/* Top Studio Command Bar */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-hairline bg-surface px-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          {onBackToRecorder ? (
            <button
              type="button"
              title="Back to Recorder Studio"
              className="fluid flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md border border-hairline bg-panel text-text-secondary hover:border-hairline-strong hover:bg-panel-raised hover:text-text-primary"
              onClick={() => {
                void prepareRecorderWindow();
                onBackToRecorder();
              }}
            >
              <ArrowLeft size={14} weight="regular" />
            </button>
          ) : null}

          <BrandMark size={16} />

          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-[13px] font-semibold tracking-[-0.01em] text-text-primary">
              {project.name}
            </span>
            <span className="hidden rounded-md border border-hairline bg-canvas/80 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-text-muted sm:inline-flex">
              {project.source.width}×{project.source.height} · {fps} FPS
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <DonateButton />
          <span className="h-4 w-px bg-hairline" />
          <IslandButton
            variant="primary"
            size="sm"
            onClick={() => setExportOpen(true)}
            icon={<ExportIcon size={14} weight="regular" />}
          >
            Export Video
          </IslandButton>

          <button
            type="button"
            title="Close RecZoom"
            onClick={() => void closeApp()}
            className="fluid flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-transparent text-text-secondary hover:bg-record/85 hover:text-white"
          >
            <X size={14} weight="bold" />
          </button>
        </div>
      </header>

      {/* Main Split Workbench: Center Precision Stage + Right Dockable Inspector */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_280px] xl:grid-cols-[minmax(0,1fr)_304px]">
        <div className="min-h-0 min-w-0">
          <Preview
            videoUrl={videoUrl}
            style={project.style}
            aspect={project.aspect}
            sourceWidth={project.source.width}
            sourceHeight={project.source.height}
            segments={project.zoom.segments}
            selectedSegment={selectedSegment}
            params={project.zoom.params}
            cursor={cursorPath}
            events={events}
            durationSec={totalDuration}
            fps={fps}
            playing={playing}
            currentTime={currentTime}
            onTogglePlay={togglePlay}
            onStepFrame={stepFrame}
            onTime={setCurrentTime}
            onCameraScale={setCameraScale}
            onDuration={(d) => {
              setDurationSec(d);
              if (project.durationMs === 0) {
                setProject({ ...project, durationMs: Math.round(d * 1000) });
              }
            }}
            focusPick={focusPick || !!selectedSegmentId}
            onPickFocus={(x, y) => {
              if (!selectedSegmentId) return;
              const base = projectRef.current;
              if (!base) return;
              updateSegments(
                base.zoom.segments.map((s) =>
                  s.id === selectedSegmentId ? { ...s, focus: { x, y }, source: "user" } : s,
                ),
              );
              setFocusPick(false);
            }}
            onUpdateSegment={onWheelUpdateSegment}
          />
        </div>

        <div className="min-h-0 max-h-[38vh] border-t border-hairline lg:max-h-none lg:border-t-0 lg:border-l">
          <Inspector
            style={project.style}
            aspect={project.aspect}
            zoomDefault={project.zoom.params.defaultScale}
            selectedSegment={selectedSegment}
            onStyle={(style) => {
              const next = { ...project, style };
              setProject(next);
              void saveProject(next);
            }}
            onAspect={(aspect) => {
              const next = { ...project, aspect };
              setProject(next);
              void saveProject(next);
            }}
            onZoomDefault={(defaultScale) => {
              const next = {
                ...project,
                zoom: { ...project.zoom, params: { ...project.zoom.params, defaultScale } },
              };
              setProject(next);
              void saveProject(next);
            }}
            onUpdateSegment={(seg) => {
              updateSegments(project.zoom.segments.map((s) => (s.id === seg.id ? seg : s)));
            }}
            onDeleteSegment={() => {
              if (!selectedSegmentId) return;
              updateSegments(project.zoom.segments.filter((s) => s.id !== selectedSegmentId));
              setSelectedSegmentId(null);
            }}
            onStartPickFocus={() => setFocusPick(true)}
          />
        </div>
      </div>

      {/* Bottom NLE Multi-Track Timeline */}
      <div className="shrink-0">
        <Timeline
          durationSec={totalDuration}
          currentTime={currentTime}
          segments={project.zoom.segments}
          events={events}
          sourceLabel={`Screen Capture (${project.source.width}×${project.source.height} @ ${fps}fps)`}
          selectedId={selectedSegmentId}
          onSeek={(t) => {
            setCurrentTime(t);
            setPlaying(false);
          }}
          onSelect={setSelectedSegmentId}
          onChangeSegment={(seg) => {
            updateSegments(project.zoom.segments.map((s) => (s.id === seg.id ? seg : s)));
          }}
          onAdd={() => {
            const t = currentTime;
            const start = Math.max(0, t - 0.35);
            const end = Math.min(totalDuration, start + 2.0);
            const seg: ZoomSegment = {
              id: crypto.randomUUID(),
              start,
              end: Math.max(start + 0.5, end),
              scale: project.zoom.params.defaultScale,
              focus: { x: 0.5, y: 0.5 },
              source: "user",
            };
            updateSegments([...project.zoom.segments, seg]);
            setSelectedSegmentId(seg.id);
            setFocusPick(true);
          }}
          onDelete={() => {
            if (!selectedSegmentId) return;
            updateSegments(project.zoom.segments.filter((s) => s.id !== selectedSegmentId));
            setSelectedSegmentId(null);
          }}
          onRegenerate={() => {
            const actions = extractActions(events);
            const user = project.zoom.segments.filter((s) => s.source === "user");
            const segs = generateSegments(actions, totalDuration, project.zoom.params, user);
            updateSegments(segs);
          }}
        />
      </div>

      {/* Bottom Studio Telemetry Status Bar (OBS-inspired) */}
      <footer className="flex h-7 shrink-0 items-center justify-between gap-4 border-t border-hairline bg-canvas px-3 font-mono text-[10px] tabular-nums text-text-muted">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-text-secondary">
            <span className="h-1.5 w-1.5 rounded-full bg-success" />
            <span>Saved</span>
          </span>
          <span className="hidden sm:inline">
            {project.source.width}×{project.source.height} · {fps} FPS
          </span>
          <span className="hidden md:inline">Canvas {project.aspect}</span>
          <span className="hidden lg:inline">Scroll seek · Ctrl+Scroll zoom</span>
        </div>

        <div className="flex items-center gap-3">
          <span>
            Zoom <strong className="font-medium text-text-secondary">{cameraScale.toFixed(2)}×</strong>
          </span>
          <span>
            {project.zoom.segments.length}{" "}
            {project.zoom.segments.length === 1 ? "keyframe" : "keyframes"}
          </span>
          <span className="text-text-secondary">
            {formatShortTime(currentTime)} / {formatShortTime(totalDuration)}
          </span>
        </div>
      </footer>

      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        project={project}
        videoEl={hiddenVideo}
        cursor={cursorPath}
        events={events}
      />
    </div>
  );
}
