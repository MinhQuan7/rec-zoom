import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowsClockwise,
  Desktop,
  GearSix,
  Pause,
  Play,
  Record,
  Stop,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { BrandMark } from "../../ui/BrandMark";
import { DonateButton } from "../../ui/DonateButton";
import { Segmented } from "../../ui/Segmented";
import { IslandButton } from "../../ui/IslandButton";
import { useAppStore } from "../../store/appStore";
import type { AspectRatio } from "../../core/project/schema";
import { cursorPathFromEvents } from "../../core/zoom/cursorTrack";
import { persistSettings } from "../../lib/settingsStore";
import {
  closeApp,
  highlightDisplay,
  listDisplays,
  openEditorWindow,
  pauseRecording,
  prepareEditorWindow,
  resumeRecording,
  setCaptureExclusion,
  setRecorderMinimized,
  startRecording,
  stopRecording,
  toPlayableMediaUrl,
} from "../../lib/tauri";
import { CaptureSourcePreview } from "./CaptureSourcePreview";

function formatTimecode(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const tenths = Math.floor((ms % 1000) / 100);
  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
}

function formatHotkeyShort(hotkey: string): string {
  return hotkey
    .replace("CommandOrControl", "Ctrl")
    .replace("Control", "Ctrl")
    .replace(/\+/g, " + ");
}

export function RecorderPill({
  onOpenSettings,
  onOpenEditor,
}: {
  onOpenSettings: () => void;
  onOpenEditor: () => void;
}) {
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
    setSettings,
    setProject,
    setEvents,
    setVideoUrl,
    setCursorPath,
  } = useAppStore();

  const [count, setCount] = useState<number | null>(null);
  const [loadingDisplays, setLoadingDisplays] = useState(true);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const startedAt = useRef<number>(0);
  const accumulated = useRef(0);
  const countdownCancelRef = useRef(false);

  const refreshDisplays = useCallback(async () => {
    setLoadingDisplays(true);
    try {
      const list = await listDisplays();
      setDisplays(list);
      const currentId = useAppStore.getState().selectedDisplayId;
      const currentValid = list.some((x) => x.id === currentId);
      if (!currentValid) {
        const primary = list.find((x) => x.isPrimary) ?? list[0];
        if (primary) {
          setSelectedDisplayId(primary.id);
          void highlightDisplay(primary.id).catch(() => {
            /* best-effort */
          });
        } else {
          setSelectedDisplayId(null);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoadingDisplays(false);
    }
  }, [setDisplays, setSelectedDisplayId]);

  useEffect(() => {
    void refreshDisplays();
  }, [refreshDisplays]);

  /**
   * Keep the studio usable while recording:
   * - hideAppWhileRecording → minimize (taskbar click restores; clean video)
   * - otherwise → WDA exclude only for the live session (controls stay on screen)
   * Never leave affinity set after stop — that was making the window "disappear".
   */
  const applyRecordingWindowPolicy = useCallback(
    async (active: boolean) => {
      try {
        if (settings.hideAppWhileRecording) {
          if (!active) {
            // Clear any leftover affinity before restoring.
            await setCaptureExclusion(false).catch(() => undefined);
          }
          await setRecorderMinimized(active);
          return;
        }
        await setCaptureExclusion(active);
      } catch {
        /* best-effort — recording itself must not fail because of window policy */
      }
    },
    [settings.hideAppWhileRecording],
  );

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, []);

  const startTimer = () => {
    startedAt.current = performance.now();
    timerRef.current = window.setInterval(() => {
      setElapsedMs(accumulated.current + (performance.now() - startedAt.current));
    }, 100);
  };

  const stopTimer = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
    accumulated.current = 0;
    setElapsedMs(0);
  };

  const cancelCountdown = () => {
    countdownCancelRef.current = true;
    setCount(null);
    setRecState("idle");
  };

  const beginRecord = async () => {
    if (!selectedDisplayId) return;
    setError(null);
    countdownCancelRef.current = false;
    const projectId = crypto.randomUUID();

    if (settings.countdown > 0) {
      setRecState("countdown");
      for (let i = settings.countdown; i > 0; i--) {
        if (countdownCancelRef.current) return;
        setCount(i);
        await new Promise((r) => setTimeout(r, 1000));
        if (countdownCancelRef.current) return;
      }
      setCount(null);
    }

    try {
      await startRecording({
        displayId: selectedDisplayId,
        fps: settings.recordFps,
        projectId,
        aspect,
      });
      setRecState("recording");
      accumulated.current = 0;
      startTimer();
      await applyRecordingWindowPolicy(true);
    } catch (e) {
      setRecState("idle");
      await applyRecordingWindowPolicy(false);
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const onPause = async () => {
    if (recState === "recording") {
      accumulated.current += performance.now() - startedAt.current;
      if (timerRef.current) window.clearInterval(timerRef.current);
      await pauseRecording();
      setRecState("paused");
      // Bring controls back while paused so Stop/Resume stay reachable.
      if (settings.hideAppWhileRecording) {
        await setRecorderMinimized(false).catch(() => undefined);
      }
    } else if (recState === "paused") {
      await resumeRecording();
      setRecState("recording");
      startTimer();
      if (settings.hideAppWhileRecording) {
        await setRecorderMinimized(true).catch(() => undefined);
      }
    }
  };

  const onStop = async () => {
    setStopping(true);
    setError(null);
    try {
      await applyRecordingWindowPolicy(false);
      const result = await stopRecording();
      stopTimer();
      setRecState("idle");
      setProject(result.project);
      setEvents(result.events);
      setCursorPath(cursorPathFromEvents(result.events));
      const media = await toPlayableMediaUrl(result.videoPath);
      setVideoUrl(media.url);
      await prepareEditorWindow();
      await openEditorWindow(result.project.id);
      onOpenEditor();
    } catch (e) {
      stopTimer();
      setRecState("idle");
      await applyRecordingWindowPolicy(false);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setStopping(false);
    }
  };

  const selectedDisplay = displays.find((d) => d.id === selectedDisplayId) ?? null;
  const isLocked = recState !== "idle";
  const isLive = recState === "recording" || recState === "paused";

  const selectDisplay = useCallback(
    (id: string) => {
      setSelectedDisplayId(id);
      void highlightDisplay(id).catch(() => {
        /* highlight is best-effort */
      });
    },
    [setSelectedDisplayId],
  );

  return (
    <div className="flex h-[100dvh] w-full flex-col bg-canvas text-text-primary">
      {/* Top Studio Command Bar */}
      <header className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-hairline bg-surface px-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <BrandMark recording={recState === "recording"} size={16} />
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-semibold tracking-[-0.015em] text-text-primary">
              RecZoom
            </span>
            <span className="h-3.5 w-px bg-hairline-strong" />
            <StatusBadge state={recState} count={count} stopping={stopping} />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <DonateButton disabled={isLocked} />
          <span className="h-3.5 w-px bg-hairline" />
          <div className="flex items-center gap-1">
            <button
              type="button"
              title="Refresh displays"
              disabled={isLocked || loadingDisplays}
              onClick={() => void refreshDisplays()}
              className="fluid flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-text-secondary hover:bg-white/[0.06] hover:text-text-primary disabled:pointer-events-none disabled:opacity-35"
            >
              <ArrowsClockwise
                size={14}
                weight="regular"
                className={loadingDisplays ? "animate-spin" : ""}
              />
            </button>
            <button
              type="button"
              title="Studio settings"
              disabled={isLocked}
              onClick={onOpenSettings}
              className="fluid flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-text-secondary hover:bg-white/[0.06] hover:text-text-primary disabled:pointer-events-none disabled:opacity-35"
            >
              <GearSix size={15} weight="regular" />
            </button>
            <button
              type="button"
              title="Close RecZoom"
              onClick={() => void closeApp()}
              className="fluid flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-text-secondary hover:bg-record/85 hover:text-white"
            >
              <X size={14} weight="bold" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Capture Deck — overflow hidden so preview auto-scales instead of scrolling */}
      <main className="relative flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden p-3.5">
        {/* Countdown Overlay */}
        {recState === "countdown" && count !== null ? (
          <div className="animate-modal-enter absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-canvas/90 backdrop-blur-md">
            <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-accent/40 bg-panel shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
              <span className="font-mono text-4xl font-semibold tabular-nums text-text-primary">
                {count}
              </span>
            </div>
            <div className="text-[12px] text-text-secondary">
              Starting capture on{" "}
              <span className="font-medium text-text-primary">
                {selectedDisplay?.name ?? "Display"}
              </span>
            </div>
            <IslandButton variant="ghost" size="sm" onClick={cancelCountdown}>
              Cancel
            </IslandButton>
          </div>
        ) : null}

        {/* Source Display Deck — flex-1 so preview can shrink to fit */}
        <section className="flex min-h-0 flex-1 flex-col gap-1.5">
          <div className="flex shrink-0 items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-text-secondary">
              <Desktop size={13} weight="regular" className="text-text-muted" />
              <span>Capture Source</span>
            </div>
            <span className="font-mono text-[11px] tabular-nums text-text-muted">
              {displays.length} {displays.length === 1 ? "display" : "displays"}
            </span>
          </div>

          {loadingDisplays ? (
            <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="skeleton-shimmer h-full min-h-[76px] rounded-xl border border-hairline" />
              <div className="skeleton-shimmer hidden h-full min-h-[76px] rounded-xl border border-hairline sm:block" />
            </div>
          ) : displays.length === 0 ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-hairline-strong bg-surface/70 px-3.5 py-4">
              <div className="text-[12px] text-text-secondary">
                No active displays detected. Connect a monitor and rescan.
              </div>
              <IslandButton
                variant="ghost"
                size="sm"
                onClick={() => void refreshDisplays()}
                icon={<ArrowsClockwise size={13} />}
              >
                Scan
              </IslandButton>
            </div>
          ) : (
            <CaptureSourcePreview
              displays={displays}
              selected={selectedDisplay}
              selectedId={selectedDisplayId}
              fps={settings.recordFps}
              disabled={isLocked}
              previewActive={recState === "idle"}
              onSelect={selectDisplay}
            />
          )}
        </section>

        {/* Framing & Capture Settings Bar */}
        <section className="panel-bevel flex shrink-0 flex-wrap items-center justify-between gap-2.5 rounded-xl bg-surface/90 px-3 py-2">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className="text-[11px] font-medium text-text-muted">Canvas Ratio</span>
            <Segmented<AspectRatio>
              value={aspect}
              onChange={setAspect}
              disabled={isLocked}
              size="sm"
              options={[
                { value: "16:9", label: "16:9" },
                { value: "9:16", label: "9:16" },
                { value: "1:1", label: "1:1" },
                { value: "4:3", label: "4:3" },
                { value: "source", label: "Source" },
              ]}
            />
          </div>

          <div className="flex shrink-0 flex-col gap-1.5">
            <span className="text-[11px] font-medium text-text-muted">Capture Rate</span>
            <Segmented<"30" | "60">
              value={String(settings.recordFps) as "30" | "60"}
              disabled={isLocked}
              size="sm"
              onChange={(v) => {
                setSettings({ recordFps: Number(v) as 30 | 60 });
                void persistSettings();
              }}
              options={[
                { value: "30", label: "30 FPS" },
                { value: "60", label: "60 FPS" },
              ]}
            />
          </div>
        </section>

        {/* Inline Error Alert */}
        {error ? (
          <div className="flex shrink-0 items-start justify-between gap-2 rounded-lg border border-record/35 bg-record/10 px-3 py-2 text-[12px] text-red-200">
            <div className="flex items-start gap-2">
              <WarningCircle size={15} weight="fill" className="mt-0.5 shrink-0 text-record" />
              <span className="leading-snug">{error}</span>
            </div>
            <button
              type="button"
              onClick={() => setError(null)}
              className="shrink-0 cursor-pointer text-red-200/70 hover:text-white"
            >
              <X size={13} />
            </button>
          </div>
        ) : null}
      </main>

      {/* Bottom Transport & Telemetry Bar (OBS Studio-inspired) */}
      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-hairline bg-surface px-3.5 py-2.5">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 rounded-lg border border-hairline bg-canvas/85 px-2.5 py-1.5">
            <span
              className={`h-2 w-2 rounded-full ${
                recState === "recording"
                  ? "bg-record animate-rec-pulse"
                  : recState === "paused"
                    ? "bg-warning"
                    : "bg-success/80"
              }`}
            />
            <span
              className={`font-mono text-[15px] font-semibold tracking-tight tabular-nums ${
                recState === "recording"
                  ? "text-white"
                  : recState === "paused"
                    ? "text-amber-300"
                    : "text-text-secondary"
              }`}
            >
              {formatTimecode(elapsedMs)}
            </span>
          </div>

          <div className="hidden flex-col text-[11px] sm:flex">
            <span className="text-text-secondary">
              {selectedDisplay
                ? `${selectedDisplay.width}×${selectedDisplay.height}`
                : "No source"}
            </span>
            <span className="font-mono text-[10px] text-text-muted">
              {isLive
                ? `Auto-zoom tracking active`
                : `${formatHotkeyShort(settings.hotkey)}`}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {recState === "idle" || recState === "countdown" ? (
            <IslandButton
              variant="danger"
              disabled={recState === "countdown" || !selectedDisplayId}
              onClick={() => void beginRecord()}
              icon={<Record size={14} weight="fill" />}
            >
              Start Recording
            </IslandButton>
          ) : (
            <>
              <IslandButton
                variant="ghost"
                disabled={stopping}
                onClick={() => void onPause()}
                icon={
                  recState === "paused" ? (
                    <Play size={13} weight="fill" />
                  ) : (
                    <Pause size={13} weight="fill" />
                  )
                }
              >
                {recState === "paused" ? "Resume" : "Pause"}
              </IslandButton>
              <IslandButton
                variant="primary"
                disabled={stopping}
                onClick={() => void onStop()}
                icon={<Stop size={13} weight="fill" />}
              >
                {stopping ? "Finalizing…" : "Stop & Edit"}
              </IslandButton>
            </>
          )}
        </div>
      </footer>
    </div>
  );
}

function StatusBadge({
  state,
  count,
  stopping,
}: {
  state: "idle" | "countdown" | "recording" | "paused";
  count: number | null;
  stopping: boolean;
}) {
  if (stopping) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/35 bg-accent/12 px-2 py-0.5 text-[11px] font-medium text-blue-300">
        Processing
      </span>
    );
  }
  if (state === "recording") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-record/40 bg-record/15 px-2 py-0.5 text-[11px] font-medium text-red-300">
        <span className="h-1.5 w-1.5 rounded-full bg-record animate-rec-pulse" />
        Live Recording
      </span>
    );
  }
  if (state === "paused") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-warning/40 bg-warning/15 px-2 py-0.5 text-[11px] font-medium text-amber-300">
        Paused
      </span>
    );
  }
  if (state === "countdown") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/15 px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-blue-300">
        Starting in {count ?? "…"}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-text-muted">
      Studio Capture
    </span>
  );
}
