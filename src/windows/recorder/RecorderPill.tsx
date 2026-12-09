import { useEffect, useRef, useState } from "react";
import { Pause, Play, Record, Square, GearSix } from "@phosphor-icons/react";
import { DoubleBezel } from "../../ui/DoubleBezel";
import { Segmented } from "../../ui/Segmented";
import { IslandButton } from "../../ui/IslandButton";
import { useAppStore } from "../../store/appStore";
import type { AspectRatio } from "../../core/project/schema";
import {
  excludeFromCapture,
  listDisplays,
  openEditorWindow,
  pauseRecording,
  resumeRecording,
  startRecording,
  stopRecording,
} from "../../lib/tauri";

function formatTime(ms: number): string {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

export function RecorderPill({ onOpenSettings }: { onOpenSettings: () => void }) {
  const {
    displays,
    setDisplays,
    selectedDisplayId,
    setSelectedDisplayId,
    aspect,
    setAspect,
    recState,
    setRecState,
    elapsedMs,
    setElapsedMs,
    settings,
    setProject,
    setEvents,
    setVideoUrl,
    setCursorPath,
  } = useAppStore();

  const [count, setCount] = useState<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const startedAt = useRef<number>(0);
  const accumulated = useRef(0);

  useEffect(() => {
    void (async () => {
      await excludeFromCapture("recorder");
      const d = await listDisplays();
      setDisplays(d);
      const primary = d.find((x) => x.isPrimary) ?? d[0];
      if (primary) setSelectedDisplayId(primary.id);
    })();
  }, [setDisplays, setSelectedDisplayId]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, []);

  const startTimer = () => {
    startedAt.current = performance.now();
    timerRef.current = window.setInterval(() => {
      setElapsedMs(accumulated.current + (performance.now() - startedAt.current));
    }, 200);
  };

  const stopTimer = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
    accumulated.current = 0;
    setElapsedMs(0);
  };

  const beginRecord = async () => {
    if (!selectedDisplayId) return;
    const projectId = crypto.randomUUID();
    setRecState("countdown");
    for (let i = settings.countdown; i > 0; i--) {
      setCount(i);
      await new Promise((r) => setTimeout(r, 1000));
    }
    setCount(null);
    await startRecording({
      displayId: selectedDisplayId,
      fps: settings.recordFps,
      projectId,
      aspect,
    });
    setRecState("recording");
    accumulated.current = 0;
    startTimer();
  };

  const onPause = async () => {
    if (recState === "recording") {
      accumulated.current += performance.now() - startedAt.current;
      if (timerRef.current) window.clearInterval(timerRef.current);
      await pauseRecording();
      setRecState("paused");
    } else if (recState === "paused") {
      await resumeRecording();
      setRecState("recording");
      startTimer();
    }
  };

  const onStop = async () => {
    try {
      const result = await stopRecording();
      stopTimer();
      setRecState("idle");
      setProject(result.project);
      setEvents(result.events);
      setCursorPath(
        result.events
          .filter((e) => e.k === "move" || e.k === "down" || e.k === "up")
          .map((e) => ({
            t: e.t,
            x: "x" in e ? e.x : 0.5,
            y: "y" in e ? e.y : 0.5,
          })),
      );
      // asset protocol URL from backend path
      setVideoUrl(result.videoPath);
      await openEditorWindow(result.project.id);
    } catch (e) {
      stopTimer();
      setRecState("idle");
      console.error(e);
      alert(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-transparent p-6">
      <DoubleBezel className="min-w-[420px] shadow-[0_30px_80px_rgba(0,0,0,0.55)]">
        <div className="flex flex-col gap-4 px-5 py-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[10px] uppercase tracking-[0.2em] text-white/40">RecZoom</div>
              <div className="text-sm text-white/80">Screen recording with auto zoom</div>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="fluid rounded-full border border-white/10 bg-white/5 p-2 text-white/70 hover:text-white"
            >
              <GearSix size={16} weight="light" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="text-[11px] uppercase tracking-wider text-white/40">Display</label>
            <select
              className="rounded-full border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-white outline-none"
              value={selectedDisplayId ?? ""}
              onChange={(e) => setSelectedDisplayId(e.target.value)}
              disabled={recState !== "idle"}
            >
              {displays.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.width}×{d.height})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[11px] uppercase tracking-wider text-white/40">Aspect</span>
            <Segmented<AspectRatio>
              value={aspect}
              onChange={setAspect}
              options={[
                { value: "16:9", label: "16:9" },
                { value: "9:16", label: "9:16" },
                { value: "1:1", label: "1:1" },
                { value: "4:3", label: "4:3" },
                { value: "source", label: "Source" },
              ]}
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="font-mono text-lg tabular-nums text-white/90">
              {count !== null ? (
                <span className="text-accent">{count}</span>
              ) : (
                formatTime(elapsedMs)
              )}
            </div>
            <div className="flex items-center gap-2">
              {recState === "idle" || recState === "countdown" ? (
                <IslandButton
                  variant="danger"
                  disabled={recState === "countdown" || !selectedDisplayId}
                  onClick={() => void beginRecord()}
                  icon={<Record size={14} weight="fill" />}
                >
                  Record
                </IslandButton>
              ) : (
                <>
                  <IslandButton
                    variant="ghost"
                    onClick={() => void onPause()}
                    icon={
                      recState === "paused" ? (
                        <Play size={14} weight="fill" />
                      ) : (
                        <Pause size={14} weight="fill" />
                      )
                    }
                  >
                    {recState === "paused" ? "Resume" : "Pause"}
                  </IslandButton>
                  <IslandButton
                    variant="primary"
                    onClick={() => void onStop()}
                    icon={<Square size={12} weight="fill" />}
                  >
                    Stop
                  </IslandButton>
                </>
              )}
            </div>
          </div>
        </div>
      </DoubleBezel>
    </div>
  );
}
