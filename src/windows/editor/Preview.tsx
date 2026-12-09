import { useEffect, useRef } from "react";
import { createRenderer, type Renderer } from "../../core/render/renderer";
import { readCamera, type CursorSample } from "../../core/zoom/camera";
import type { ProjectStyle, ZoomSegment, ZoomParams } from "../../core/project/schema";
import { simulateCamera } from "../../core/zoom/camera";

type Props = {
  videoUrl: string | null;
  style: ProjectStyle;
  segments: ZoomSegment[];
  params: ZoomParams;
  cursor: CursorSample[];
  durationSec: number;
  fps: number;
  playing: boolean;
  currentTime: number;
  onTime: (t: number) => void;
  onDuration: (d: number) => void;
  focusPick?: boolean;
  onPickFocus?: (x: number, y: number) => void;
};

export function Preview({
  videoUrl,
  style,
  segments,
  params,
  cursor,
  durationSec,
  fps,
  playing,
  currentTime,
  onTime,
  onDuration,
  focusPick,
  onPickFocus,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const rendererRef = useRef<Renderer | null>(null);
  const pathRef = useRef<Float32Array | null>(null);
  const raf = useRef(0);

  useEffect(() => {
    if (!canvasRef.current) return;
    const r = createRenderer(canvasRef.current);
    rendererRef.current = r;
    const ro = new ResizeObserver(() => {
      const parent = canvasRef.current?.parentElement;
      if (!parent || !canvasRef.current) return;
      const w = parent.clientWidth;
      const h = parent.clientHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      r.resize(w * dpr, h * dpr);
      canvasRef.current.style.width = `${w}px`;
      canvasRef.current.style.height = `${h}px`;
      drawOnce();
    });
    ro.observe(canvasRef.current.parentElement!);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf.current);
      r.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    pathRef.current = simulateCamera(segments, cursor, Math.max(durationSec, 0.1), fps, params);
  }, [segments, cursor, durationSec, fps, params]);

  useEffect(() => {
    const v = videoRef.current;
    const r = rendererRef.current;
    if (!v || !r) return;
    r.setVideoElement(v);
    r.setStyle(style);
  }, [style, videoUrl]);

  const drawOnce = () => {
    const v = videoRef.current;
    const r = rendererRef.current;
    const path = pathRef.current;
    if (!v || !r || !path) return;
    const frame = Math.floor(v.currentTime * fps);
    r.setCamera(readCamera(path, frame));
    let last = { x: 0.5, y: 0.5 };
    for (const c of cursor) {
      if (c.t > v.currentTime) break;
      last = c;
    }
    r.setCursor({ x: last.x, y: last.y, scale: 1, shape: "arrow", ripple: -1 });
    r.draw();
  };

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (Math.abs(v.currentTime - currentTime) > 0.05) {
      v.currentTime = currentTime;
    }
    if (playing) {
      void v.play();
    } else {
      v.pause();
      drawOnce();
    }
  }, [playing, currentTime]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;

    const onMeta = () => onDuration(v.duration || durationSec);
    v.addEventListener("loadedmetadata", onMeta);

    let handle = 0;
    const tick = (_now: number, meta?: VideoFrameCallbackMetadata) => {
      if (meta) onTime(meta.mediaTime);
      else onTime(v.currentTime);
      drawOnce();
      if ("requestVideoFrameCallback" in v) {
        handle = v.requestVideoFrameCallback(tick);
      } else {
        raf.current = requestAnimationFrame(() => tick(performance.now()));
      }
    };
    if ("requestVideoFrameCallback" in v) {
      handle = v.requestVideoFrameCallback(tick);
    } else {
      raf.current = requestAnimationFrame(() => tick(performance.now()));
    }
    return () => {
      v.removeEventListener("loadedmetadata", onMeta);
      if ("cancelVideoFrameCallback" in v && handle) {
        v.cancelVideoFrameCallback(handle);
      }
      cancelAnimationFrame(raf.current);
    };
  }, [videoUrl, onDuration, onTime, durationSec]);

  return (
    <div
      className="relative h-full w-full overflow-hidden rounded-[1.25rem] bg-black/40"
      onClick={(e) => {
        if (!focusPick || !onPickFocus || !canvasRef.current) return;
        const rect = canvasRef.current.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width;
        const y = (e.clientY - rect.top) / rect.height;
        // Map through padding roughly
        onPickFocus(Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y)));
      }}
    >
      <video ref={videoRef} src={videoUrl ?? undefined} className="hidden" playsInline preload="auto" />
      <canvas ref={canvasRef} className="h-full w-full" />
    </div>
  );
}
