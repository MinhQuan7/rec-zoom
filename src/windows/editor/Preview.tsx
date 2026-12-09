import { useEffect, useMemo, useRef, useState } from "react";
import {
  CrosshairSimple,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  SpeakerHigh,
  SpeakerSlash,
  WarningCircle,
} from "@phosphor-icons/react";
import { readCamera, simulateCamera, type CursorSample } from "../../core/zoom/camera";
import {
  aspectToRatio,
  type AspectRatio,
  type ProjectStyle,
  type ZoomParams,
  type ZoomSegment,
} from "../../core/project/schema";
import { createRenderer, type Renderer } from "../../core/render/renderer";
import { buildCursorTimeline } from "../../core/render/cursorState";
import type { InputEvent } from "../../core/events/types";
import { contentToFrame, frameToContent } from "../../core/zoom/focusCoords";

type Props = {
  videoUrl: string | null;
  style: ProjectStyle;
  aspect: AspectRatio;
  sourceWidth: number;
  sourceHeight: number;
  segments: ZoomSegment[];
  selectedSegment: ZoomSegment | null;
  params: ZoomParams;
  cursor: CursorSample[];
  events?: InputEvent[];
  durationSec: number;
  fps: number;
  playing: boolean;
  currentTime: number;
  onTogglePlay: () => void;
  onStepFrame: (deltaFrames: number) => void;
  onTime: (t: number) => void;
  onDuration: (d: number) => void;
  onCameraScale?: (scale: number) => void;
  focusPick?: boolean;
  onPickFocus?: (x: number, y: number) => void;
  /** Live edit selected zoom segment scale via Ctrl+wheel. */
  onUpdateSegment?: (seg: ZoomSegment) => void;
};

const SCALE_WHEEL_GAIN = 0.0018;

function normalizeWheelDeltaY(e: WheelEvent): number {
  // 0=pixel, 1=line, 2=page — keep feel consistent across mice / trackpads
  if (e.deltaMode === 1) return e.deltaY * 16;
  if (e.deltaMode === 2) return e.deltaY * 400;
  return e.deltaY;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function formatClock(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${tenths}`;
}

export function Preview({
  videoUrl,
  style,
  aspect,
  sourceWidth,
  sourceHeight,
  segments,
  selectedSegment,
  params,
  cursor,
  events = [],
  durationSec,
  fps,
  playing,
  currentTime,
  onTogglePlay,
  onStepFrame,
  onTime,
  onDuration,
  onCameraScale,
  focusPick,
  onPickFocus,
  onUpdateSegment,
}: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const rendererRef = useRef<Renderer | null>(null);

  const cameraPathRef = useRef<Float32Array>(new Float32Array([0.5, 0.5, 1]));
  const styleRef = useRef(style);
  const fpsRef = useRef(fps);
  const onTimeRef = useRef(onTime);
  const onCameraScaleRef = useRef(onCameraScale);
  const playingRef = useRef(playing);
  const lastUiPushRef = useRef(0);
  const displayScaleRef = useRef(1);
  const selectedSegmentRef = useRef(selectedSegment);
  const paramsRef = useRef(params);
  const onUpdateSegmentRef = useRef(onUpdateSegment);

  const [stageSize, setStageSize] = useState({ width: 800, height: 450 });
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [muted, setMuted] = useState(false);
  const [hudScale, setHudScale] = useState(1);

  styleRef.current = style;
  fpsRef.current = fps;
  onTimeRef.current = onTime;
  onCameraScaleRef.current = onCameraScale;
  playingRef.current = playing;
  selectedSegmentRef.current = selectedSegment;
  paramsRef.current = params;
  onUpdateSegmentRef.current = onUpdateSegment;

  const cameraPath = useMemo(
    () => simulateCamera(segments, cursor, Math.max(durationSec, 0.1), fps, params),
    [segments, cursor, durationSec, fps, params],
  );
  cameraPathRef.current = cameraPath;

  const cursorTimeline = useMemo(
    () => buildCursorTimeline(events, cursor),
    [events, cursor],
  );
  const cursorTimelineRef = useRef(cursorTimeline);
  cursorTimelineRef.current = cursorTimeline;

  // Fit aspect-locked canvas cleanly inside the stage viewport
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setStageSize({
        width: Math.max(120, rect.width - 40),
        height: Math.max(120, rect.height - 76),
      });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Ctrl+wheel → scale selected zoom (plain wheel seek is handled once at Editor window level)
  // Native listener (passive:false) so we can block browser page-zoom on Ctrl+wheel.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const seg = selectedSegmentRef.current;
      const update = onUpdateSegmentRef.current;
      if (!seg || !update) return;

      e.preventDefault();
      e.stopPropagation();

      const dy = normalizeWheelDeltaY(e);
      const { minScale, maxScale } = paramsRef.current;
      // Scroll up (dy < 0) zooms in; scroll down zooms out — multiplicative for even feel
      const next = clamp(seg.scale * Math.exp(-dy * SCALE_WHEEL_GAIN), minScale, maxScale);
      const scale = Math.round(next * 100) / 100;
      if (Math.abs(scale - seg.scale) < 1e-6) return;
      const updated: ZoomSegment = { ...seg, scale, source: "user" };
      selectedSegmentRef.current = updated; // keep successive wheel ticks cumulative before React commit
      update(updated);
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const targetRatio = useMemo(
    () => aspectToRatio(aspect, sourceWidth || 1920, sourceHeight || 1080),
    [aspect, sourceWidth, sourceHeight],
  );

  const frameBox = useMemo(() => {
    const maxW = stageSize.width;
    const maxH = stageSize.height;
    if (maxW / maxH > targetRatio) {
      const h = maxH;
      return { width: Math.round(h * targetRatio), height: Math.round(h) };
    }
    const w = maxW;
    return { width: Math.round(w), height: Math.round(w / targetRatio) };
  }, [stageSize, targetRatio]);

  const drawAt = (t: number) => {
    const renderer = rendererRef.current;
    const video = videoRef.current;
    if (!renderer || !video) return;
    const path = cameraPathRef.current;
    const f = fpsRef.current;
    const cam = readCamera(path, Math.floor(t * f));
    renderer.setStyle(styleRef.current);
    renderer.setCamera(cam);
    renderer.setCursor(cursorTimelineRef.current.at(t));
    renderer.setVideoElement(video);
    renderer.draw();
    displayScaleRef.current = cam.scale;
  };

  // Init / teardown shared WebGL renderer (same module as export)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let renderer: Renderer;
    try {
      renderer = createRenderer(canvas);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return;
    }
    rendererRef.current = renderer;
    return () => {
      renderer.destroy();
      rendererRef.current = null;
    };
  }, []);

  // Resize backing store with DPR for crisp preview
  useEffect(() => {
    const renderer = rendererRef.current;
    const canvas = canvasRef.current;
    if (!renderer || !canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(2, Math.round(frameBox.width * dpr));
    const h = Math.max(2, Math.round(frameBox.height * dpr));
    renderer.resize(w, h);
    canvas.style.width = `${frameBox.width}px`;
    canvas.style.height = `${frameBox.height}px`;
    if (ready) drawAt(videoRef.current?.currentTime ?? currentTime);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- drawAt is stable via refs
  }, [frameBox.width, frameBox.height, ready]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !videoUrl) return;
    setError(null);
    setReady(false);
    v.src = videoUrl;
    v.load();
  }, [videoUrl]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = muted;
  }, [muted]);

  // Play / pause — flush media clock to React on pause (rVFC UI throttle is ~10 Hz)
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (playing) {
      void v.play().catch((e) => setError(String(e)));
    } else {
      v.pause();
      onTime(v.currentTime);
      drawAt(v.currentTime);
      setHudScale(displayScaleRef.current);
      onCameraScale?.(displayScaleRef.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  // Seek when scrubbing / stepping while paused
  useEffect(() => {
    if (playing) return;
    const v = videoRef.current;
    if (!v) return;
    if (Math.abs(v.currentTime - currentTime) > 0.04) {
      try {
        v.currentTime = currentTime;
      } catch {
        /* ignore seek race */
      }
    } else {
      drawAt(currentTime);
      setHudScale(displayScaleRef.current);
      onCameraScale?.(displayScaleRef.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTime, playing, cameraPath, style]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;

    const onMeta = () => {
      setReady(true);
      onDuration(Number.isFinite(v.duration) ? v.duration : durationSec);
      drawAt(v.currentTime);
      setHudScale(displayScaleRef.current);
    };
    const onErr = () => {
      setError(
        `Unable to load video stream (${videoUrl ?? "empty source"}). Verify screen.mp4 in the project folder.`,
      );
      setReady(false);
    };
    const onSeeked = () => {
      if (!playingRef.current) {
        drawAt(v.currentTime);
        setHudScale(displayScaleRef.current);
        onCameraScaleRef.current?.(displayScaleRef.current);
      }
    };
    const onEnded = () => {
      if (playingRef.current) onTogglePlay();
    };

    v.addEventListener("loadedmetadata", onMeta);
    v.addEventListener("error", onErr);
    v.addEventListener("seeked", onSeeked);
    v.addEventListener("ended", onEnded);
    return () => {
      v.removeEventListener("loadedmetadata", onMeta);
      v.removeEventListener("error", onErr);
      v.removeEventListener("seeked", onSeeked);
      v.removeEventListener("ended", onEnded);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoUrl, onDuration, durationSec, onTogglePlay]);

  // Frame-synced draw loop (rVFC) — camera updates every presented frame, not timeupdate
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !ready) return;

    let handle = 0;
    let cancelled = false;

    const tick = (_now: number, meta: VideoFrameCallbackMetadata) => {
      if (cancelled) return;
      const t = meta.mediaTime;
      drawAt(t);

      const now = performance.now();
      // Throttle React timeline/HUD pushes ~10 Hz to keep renders cheap
      if (now - lastUiPushRef.current >= 100) {
        lastUiPushRef.current = now;
        if (playingRef.current) {
          onTimeRef.current(t);
        }
        setHudScale(displayScaleRef.current);
        onCameraScaleRef.current?.(displayScaleRef.current);
      }

      handle = v.requestVideoFrameCallback(tick);
    };

    handle = v.requestVideoFrameCallback(tick);
    return () => {
      cancelled = true;
      v.cancelVideoFrameCallback(handle);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, videoUrl]);

  // Redraw when style/camera/cursor changes while paused
  useEffect(() => {
    if (playing || !ready) return;
    drawAt(currentTime);
    setHudScale(displayScaleRef.current);
    onCameraScale?.(displayScaleRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [style, cameraPath, cursorTimeline, ready]);

  const pad = style.padding;
  const focusPoint =
    selectedSegment && selectedSegment.focus !== "auto" ? selectedSegment.focus : null;
  const focusFrame = focusPoint ? contentToFrame(focusPoint.x, focusPoint.y, pad) : null;

  return (
    <div
      ref={stageRef}
      className="studio-stage-grid relative flex h-full min-h-[240px] w-full flex-col items-center justify-center overflow-hidden p-4 pb-16"
    >
      {focusPick ? (
        <div className="floating-hud animate-modal-enter pointer-events-none absolute top-3 left-3 z-10 flex items-center gap-2 rounded-full px-3 py-1 text-[11px] font-medium text-text-primary">
          <CrosshairSimple size={13} className="text-accent" />
          <span>Click canvas to set zoom target</span>
        </div>
      ) : (
        <div className="floating-hud pointer-events-none absolute top-3 left-3 z-10 flex items-center gap-2 rounded-full px-3 py-1 text-[11px] text-text-secondary">
          <span>
            <span className="font-medium text-text-primary">Scroll</span> seek
            {selectedSegment ? (
              <>
                {" "}
                · <span className="font-medium text-text-primary">Ctrl</span>+Scroll zoom
              </>
            ) : null}
          </span>
        </div>
      )}

      <div className="floating-hud pointer-events-none absolute top-3 right-3 z-10 flex items-center gap-2 rounded-full px-2.5 py-1 font-mono text-[11px] tabular-nums text-text-secondary">
        <span>{aspect === "source" ? `${sourceWidth}×${sourceHeight}` : aspect}</span>
        <span className="h-3 w-px bg-hairline-strong" />
        <span className={hudScale > 1.03 ? "font-semibold text-accent" : "text-text-primary"}>
          {hudScale.toFixed(2)}×
        </span>
      </div>

      <div
        className={`relative overflow-hidden rounded-xl border border-white/12 shadow-[0_24px_60px_rgba(0,0,0,0.65)] ${
          focusPick ? "cursor-crosshair ring-1 ring-accent/55" : ""
        }`}
        style={{
          width: frameBox.width,
          height: frameBox.height,
        }}
        onClick={(e) => {
          if (!focusPick || !onPickFocus) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const nx = (e.clientX - rect.left) / rect.width;
          const ny = (e.clientY - rect.top) / rect.height;
          const mapped = frameToContent(nx, ny, pad);
          if (!mapped) return;
          onPickFocus(mapped.x, mapped.y);
        }}
      >
        <canvas ref={canvasRef} className="relative z-[1] block h-full w-full" />

        {/* Full-size decode source behind canvas — must stay same-origin blob for WebGL */}
        <video
          ref={videoRef}
          className="pointer-events-none absolute inset-0 -z-0 h-full w-full opacity-0"
          playsInline
          preload="auto"
          muted={muted}
          controls={false}
        />

        {focusPick && focusFrame ? (
          <div
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
            style={{
              left: `${focusFrame.x * 100}%`,
              top: `${focusFrame.y * 100}%`,
            }}
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-full border border-accent bg-accent/20 shadow-[0_0_0_2px_rgba(14,16,21,0.75)]">
              <span className="h-1.5 w-1.5 rounded-full bg-white" />
            </div>
          </div>
        ) : null}

        {!ready && !error ? (
          <div className="skeleton-shimmer pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-canvas/75">
            <div className="h-7 w-7 rounded-full border-2 border-white/15 border-t-accent animate-spin" />
            <span className="text-[12px] font-medium text-text-secondary">
              Loading media preview…
            </span>
          </div>
        ) : null}

        {error ? (
          <div className="absolute inset-x-4 bottom-4 flex items-start gap-2.5 rounded-xl border border-record/35 bg-canvas/92 p-3 text-[12px] text-red-200 shadow-lg">
            <WarningCircle size={16} weight="fill" className="mt-0.5 shrink-0 text-record" />
            <span className="leading-snug">{error}</span>
          </div>
        ) : null}
      </div>

      <div className="floating-hud absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-full px-2 py-1.5">
        <button
          type="button"
          title="Previous frame (Left Arrow)"
          onClick={() => onStepFrame(-1)}
          className="fluid flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-text-secondary hover:bg-white/[0.08] hover:text-text-primary active:scale-95"
        >
          <SkipBack size={13} weight="fill" />
        </button>

        <button
          type="button"
          title={playing ? "Pause (Space)" : "Play (Space)"}
          onClick={onTogglePlay}
          className="fluid flex h-7 w-8 cursor-pointer items-center justify-center rounded-full bg-accent text-white shadow-sm hover:bg-accent-hover active:scale-95"
        >
          {playing ? <Pause size={13} weight="fill" /> : <Play size={13} weight="fill" />}
        </button>

        <button
          type="button"
          title="Next frame (Right Arrow)"
          onClick={() => onStepFrame(1)}
          className="fluid flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-text-secondary hover:bg-white/[0.08] hover:text-text-primary active:scale-95"
        >
          <SkipForward size={13} weight="fill" />
        </button>

        <span className="mx-1 h-4 w-px bg-hairline-strong" />

        <div className="flex items-center gap-1 px-1.5 font-mono text-[11px] tabular-nums">
          <span className="text-text-primary">{formatClock(currentTime)}</span>
          <span className="text-text-muted">/</span>
          <span className="text-text-muted">{formatClock(durationSec)}</span>
        </div>

        <span className="mx-1 h-4 w-px bg-hairline-strong" />

        <button
          type="button"
          title={muted ? "Unmute audio" : "Mute audio"}
          onClick={() => setMuted((m) => !m)}
          className="fluid flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-text-secondary hover:bg-white/[0.08] hover:text-text-primary active:scale-95"
        >
          {muted ? <SpeakerSlash size={14} weight="regular" /> : <SpeakerHigh size={14} weight="regular" />}
        </button>
      </div>
    </div>
  );
}
