import { useMemo, useRef } from "react";
import {
  MagnifyingGlassPlus,
  MonitorPlay,
  Plus,
  Sparkle,
  Trash,
} from "@phosphor-icons/react";
import type { ZoomSegment } from "../../core/project/schema";
import type { InputEvent } from "../../core/events/types";

function formatRulerTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function Timeline({
  durationSec,
  currentTime,
  segments,
  events,
  sourceLabel,
  selectedId,
  onSeek,
  onSelect,
  onChangeSegment,
  onAdd,
  onDelete,
  onRegenerate,
}: {
  durationSec: number;
  currentTime: number;
  segments: ZoomSegment[];
  events: InputEvent[];
  sourceLabel: string;
  selectedId: string | null;
  onSeek: (t: number) => void;
  onSelect: (id: string | null) => void;
  onChangeSegment: (s: ZoomSegment) => void;
  onAdd: () => void;
  onDelete: () => void;
  onRegenerate: () => void;
}) {
  const tracksAreaRef = useRef<HTMLDivElement>(null);
  const dur = Math.max(durationSec, 0.1);
  const playheadPct = Math.min(100, Math.max(0, (currentTime / dur) * 100));

  const ticks = useMemo(() => {
    const step =
      dur <= 10 ? 1 : dur <= 30 ? 5 : dur <= 120 ? 10 : dur <= 300 ? 30 : 60;
    const out: number[] = [];
    for (let t = 0; t <= dur; t += step) out.push(t);
    return out;
  }, [dur]);

  // Extract click markers for subtle activity hints on the screen clip track
  const clickTimes = useMemo(() => {
    const clicks: number[] = [];
    for (const e of events) {
      if (e.k === "down") {
        const sec = e.t;
        if (sec >= 0 && sec <= dur) clicks.push(sec);
      }
    }
    return clicks.slice(0, 120);
  }, [events, dur]);

  const startScrub = (clientX: number, el: HTMLElement) => {
    const seekAt = (x: number) => {
      const rect = el.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (x - rect.left) / rect.width));
      onSeek(ratio * dur);
    };
    seekAt(clientX);

    const onMove = (ev: MouseEvent) => seekAt(ev.clientX);
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startDragSegment = (
    e: React.MouseEvent,
    seg: ZoomSegment,
    mode: "move" | "trim-start" | "trim-end",
  ) => {
    e.stopPropagation();
    onSelect(seg.id);
    const trackEl = tracksAreaRef.current;
    if (!trackEl) return;
    const rect = trackEl.getBoundingClientRect();
    const startX = e.clientX;
    const orig = { ...seg };
    const minLen = 0.35;

    const onMove = (ev: MouseEvent) => {
      const dt = ((ev.clientX - startX) / rect.width) * dur;
      if (mode === "move") {
        const len = orig.end - orig.start;
        let start = Math.max(0, orig.start + dt);
        let end = start + len;
        if (end > dur) {
          end = dur;
          start = Math.max(0, end - len);
        }
        onChangeSegment({ ...orig, start, end, source: "user" });
      } else if (mode === "trim-start") {
        const start = Math.max(0, Math.min(orig.end - minLen, orig.start + dt));
        onChangeSegment({ ...orig, start, source: "user" });
      } else {
        const end = Math.min(dur, Math.max(orig.start + minLen, orig.end + dt));
        onChangeSegment({ ...orig, end, source: "user" });
      }
    };

    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  return (
    <section className="flex flex-col border-t border-hairline bg-surface">
      {/* Timeline Toolbar */}
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-hairline px-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onAdd}
            className="fluid inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-hairline bg-panel-raised px-2 text-[11px] font-medium text-text-primary hover:border-hairline-strong hover:bg-panel-hover active:scale-[0.98]"
          >
            <Plus size={12} weight="bold" className="text-accent" />
            <span>Add Zoom</span>
          </button>

          <button
            type="button"
            onClick={onRegenerate}
            title="Regenerate auto-zoom keyframes from recorded clicks"
            className="fluid inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-hairline bg-panel px-2 text-[11px] font-medium text-text-secondary hover:border-hairline-strong hover:bg-panel-raised hover:text-text-primary active:scale-[0.98]"
          >
            <Sparkle size={12} weight="regular" />
            <span>Auto-Zoom</span>
          </button>

          <button
            type="button"
            disabled={!selectedId}
            onClick={onDelete}
            title="Delete selected zoom segment (Delete)"
            className="fluid inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-transparent px-2 text-[11px] font-medium text-text-secondary hover:border-record/30 hover:bg-record/12 hover:text-red-300 disabled:pointer-events-none disabled:opacity-35"
          >
            <Trash size={12} weight="regular" />
            <span>Delete</span>
          </button>
        </div>

        <div className="hidden items-center gap-3 text-[11px] text-text-muted md:flex">
          <span className="inline-flex items-center gap-1">
            <kbd className="kbd">Space</kbd>
            <span>Play</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <kbd className="kbd">←</kbd>
            <kbd className="kbd">→</kbd>
            <span>Frame</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <kbd className="kbd">Del</kbd>
            <span>Remove</span>
          </span>
        </div>
      </div>

      {/* Tracks Grid: Left Header Rail + Scrubbable Multi-Track Lane */}
      <div className="grid grid-cols-[88px_minmax(0,1fr)] bg-canvas/80">
        {/* Left Track Headers */}
        <div className="flex flex-col border-r border-hairline bg-surface/90">
          <div className="flex h-6 items-center border-b border-hairline px-2.5 font-mono text-[10px] text-text-muted">
            TIME
          </div>
          <div className="flex h-9 items-center gap-1.5 border-b border-hairline px-2.5 text-[11px] font-medium text-text-secondary">
            <MonitorPlay size={13} className="shrink-0 text-text-muted" />
            <span className="truncate">Screen</span>
          </div>
          <div className="flex h-11 items-center gap-1.5 px-2.5 text-[11px] font-medium text-text-secondary">
            <MagnifyingGlassPlus size={13} className="shrink-0 text-accent" />
            <span className="truncate">Zoom</span>
          </div>
        </div>

        {/* Right Interactive Timeline Lanes */}
        <div ref={tracksAreaRef} className="relative select-none overflow-hidden">
          {/* Timecode Ruler */}
          <div
            className="relative h-6 cursor-ew-resize border-b border-hairline bg-surface/50"
            onMouseDown={(e) => startScrub(e.clientX, e.currentTarget)}
          >
            {ticks.map((t) => {
              const leftPct = (t / dur) * 100;
              return (
                <div
                  key={t}
                  className="pointer-events-none absolute top-0 flex h-full flex-col justify-end"
                  style={{ left: `${leftPct}%` }}
                >
                  <span className="pl-1 font-mono text-[9px] tabular-nums text-text-muted">
                    {formatRulerTime(t)}
                  </span>
                  <span className="h-1.5 w-px bg-white/20" />
                </div>
              );
            })}
          </div>

          {/* Screen Clip Track */}
          <div
            className="relative flex h-9 cursor-pointer items-center border-b border-hairline px-1 py-1.5"
            onMouseDown={(e) => {
              onSelect(null);
              startScrub(e.clientX, e.currentTarget);
            }}
          >
            <div className="relative flex h-full w-full items-center overflow-hidden rounded-md border border-white/10 bg-panel-raised/90 px-2.5">
              <span className="truncate font-mono text-[10px] text-text-secondary">
                {sourceLabel}
              </span>
              {/* Subtle click-event markers along clip bottom */}
              {clickTimes.map((t, i) => (
                <span
                  key={i}
                  className="pointer-events-none absolute bottom-0.5 h-1.5 w-0.5 rounded-full bg-accent/55"
                  style={{ left: `${(t / dur) * 100}%` }}
                />
              ))}
            </div>
          </div>

          {/* Zoom Segments Track */}
          <div
            className="relative h-11 bg-canvas/50 px-1 py-1.5"
            onClick={() => onSelect(null)}
          >
            {segments.length === 0 ? (
              <div className="pointer-events-none flex h-full items-center px-2 text-[11px] text-text-muted">
                No zoom keyframes — click Add Zoom or Auto-Zoom
              </div>
            ) : null}

            {segments.map((s) => {
              const left = (s.start / dur) * 100;
              const width = ((s.end - s.start) / dur) * 100;
              const selected = s.id === selectedId;
              return (
                <div
                  key={s.id}
                  role="button"
                  tabIndex={0}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect(s.id);
                  }}
                  onMouseDown={(e) => startDragSegment(e, s, "move")}
                  className={`group fluid absolute top-1.5 bottom-1.5 flex cursor-grab items-center overflow-hidden rounded-md border active:cursor-grabbing ${
                    selected
                      ? "z-10 border-accent bg-accent/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] ring-1 ring-accent/60"
                      : "border-accent/40 bg-accent/16 hover:border-accent/70 hover:bg-accent/24"
                  }`}
                  style={{
                    left: `${left}%`,
                    width: `${Math.max(width, 1.4)}%`,
                  }}
                >
                  {/* Left trim handle */}
                  <div
                    title="Drag to trim start"
                    onMouseDown={(e) => startDragSegment(e, s, "trim-start")}
                    className="flex h-full w-2 shrink-0 cursor-ew-resize items-center justify-center hover:bg-white/20"
                  >
                    <span
                      className={`h-3 w-0.5 rounded-full ${
                        selected ? "bg-white/90" : "bg-white/35 group-hover:bg-white/75"
                      }`}
                    />
                  </div>

                  {/* Center label */}
                  <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden px-1">
                    <span className="truncate font-mono text-[10px] font-semibold tabular-nums text-white">
                      {s.scale.toFixed(1)}×
                    </span>
                    <span className="hidden truncate text-[9px] text-emerald-200/75 sm:inline">
                      {s.source === "auto" ? "Auto" : "Manual"}
                    </span>
                  </div>

                  {/* Right trim handle */}
                  <div
                    title="Drag to trim end"
                    onMouseDown={(e) => startDragSegment(e, s, "trim-end")}
                    className="flex h-full w-2 shrink-0 cursor-ew-resize items-center justify-center hover:bg-white/20"
                  >
                    <span
                      className={`h-3 w-0.5 rounded-full ${
                        selected ? "bg-white/90" : "bg-white/35 group-hover:bg-white/75"
                      }`}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Continuous Playhead Needle + Machined Top Cap */}
          <div
            className="pointer-events-none absolute top-0 bottom-0 z-20 -translate-x-1/2"
            style={{ left: `${playheadPct}%` }}
          >
            <div className="mx-auto h-2.5 w-2.5 rounded-b-[3px] bg-accent shadow-[0_1px_4px_rgba(0,0,0,0.65)] ring-1 ring-white/50" />
            <div className="mx-auto h-full w-[1.5px] bg-white/90 shadow-[0_0_6px_rgba(46,168,125,0.65)]" />
          </div>
        </div>
      </div>
    </section>
  );
}
