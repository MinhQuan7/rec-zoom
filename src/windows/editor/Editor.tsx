import { useEffect, useMemo, useRef, useState } from "react";
import { Export as ExportIcon, Play, Pause } from "@phosphor-icons/react";
import { Preview } from "./Preview";
import { Inspector } from "./Inspector";
import { Timeline } from "./Timeline";
import { ExportDialog } from "./ExportDialog";
import { IslandButton } from "../../ui/IslandButton";
import { useAppStore } from "../../store/appStore";
import { extractActions } from "../../core/zoom/actions";
import { generateSegments } from "../../core/zoom/generate";
import { loadProject, saveProject } from "../../lib/tauri";
import type { ZoomSegment } from "../../core/project/schema";
import { assertNoKeyContent } from "../../core/events/types";

export function Editor() {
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
  const [exportOpen, setExportOpen] = useState(false);
  const [focusPick, setFocusPick] = useState(false);
  const videoProbe = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("project");
    if (!id || project) return;
    void (async () => {
      try {
        const data = await loadProject(id);
        assertNoKeyContent(data.events);
        setProject(data.project);
        setEvents(data.events);
        setVideoUrl(data.videoUrl);
        setCursorPath(
          data.events
            .filter((e) => e.k === "move" || e.k === "down" || e.k === "up")
            .map((e) => ({
              t: e.t,
              x: "x" in e ? e.x : 0.5,
              y: "y" in e ? e.y : 0.5,
            })),
        );
      } catch (e) {
        console.error(e);
      }
    })();
  }, [project, setProject, setEvents, setVideoUrl, setCursorPath]);

  useEffect(() => {
    if (!project && !videoUrl) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.code === "Delete" || e.code === "Backspace") {
        if (selectedSegmentId && project) {
          setProject({
            ...project,
            zoom: {
              ...project.zoom,
              segments: project.zoom.segments.filter((s) => s.id !== selectedSegmentId),
            },
          });
          setSelectedSegmentId(null);
        }
      } else if (e.code === "ArrowLeft") {
        setCurrentTime((t) => Math.max(0, t - 1 / 30));
        setPlaying(false);
      } else if (e.code === "ArrowRight") {
        setCurrentTime((t) => t + 1 / 30);
        setPlaying(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [project, selectedSegmentId, setProject, setSelectedSegmentId, videoUrl]);

  // Auto-generate segments once when project loads empty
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

  const fps = project?.source.fps ?? 60;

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
      <div className="flex min-h-[100dvh] items-center justify-center text-white/50">
        No project loaded. Finish a recording first.
      </div>
    );
  }

  const updateSegments = (segments: ZoomSegment[]) => {
    const next = { ...project, zoom: { ...project.zoom, segments } };
    setProject(next);
    void saveProject(next);
  };

  return (
    <div className="flex h-[100dvh] flex-col bg-canvas">
      <header className="flex items-center justify-between border-b border-white/8 px-5 py-3">
        <div>
          <div className="text-[10px] uppercase tracking-[0.2em] text-white/40">Editor</div>
          <div className="text-sm text-white/90">{project.name}</div>
        </div>
        <div className="flex items-center gap-2">
          <IslandButton
            variant="ghost"
            onClick={() => setPlaying((p) => !p)}
            icon={playing ? <Pause size={14} /> : <Play size={14} weight="fill" />}
          >
            {playing ? "Pause" : "Play"}
          </IslandButton>
          <IslandButton
            variant="primary"
            onClick={() => setExportOpen(true)}
            icon={<ExportIcon size={14} weight="light" />}
          >
            Export
          </IslandButton>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-[1fr_280px]">
        <div className="min-h-0 p-4">
          <Preview
            videoUrl={videoUrl}
            style={project.style}
            segments={project.zoom.segments}
            params={project.zoom.params}
            cursor={cursorPath}
            durationSec={durationSec || project.durationMs / 1000}
            fps={fps}
            playing={playing}
            currentTime={currentTime}
            onTime={setCurrentTime}
            onDuration={(d) => {
              setDurationSec(d);
              if (project.durationMs === 0) {
                setProject({ ...project, durationMs: Math.round(d * 1000) });
              }
            }}
            focusPick={focusPick || !!selectedSegmentId}
            onPickFocus={(x, y) => {
              if (!selectedSegmentId) return;
              updateSegments(
                project.zoom.segments.map((s) =>
                  s.id === selectedSegmentId ? { ...s, focus: { x, y }, source: "user" } : s,
                ),
              );
              setFocusPick(false);
            }}
          />
        </div>
        <Inspector
          style={project.style}
          aspect={project.aspect}
          zoomDefault={project.zoom.params.defaultScale}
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
        />
      </div>

      <Timeline
        durationSec={durationSec || project.durationMs / 1000 || 1}
        currentTime={currentTime}
        segments={project.zoom.segments}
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
          const seg: ZoomSegment = {
            id: crypto.randomUUID(),
            start: Math.max(0, t - 0.4),
            end: t + 1.6,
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
          const segs = generateSegments(
            actions,
            durationSec || project.durationMs / 1000 || 1,
            project.zoom.params,
            user,
          );
          updateSegments(segs);
        }}
      />

      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        project={project}
        videoEl={hiddenVideo}
        cursor={cursorPath}
      />
    </div>
  );
}
