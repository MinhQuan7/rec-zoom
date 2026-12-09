import type { ZoomSegment } from "../../core/project/schema";

export function Timeline({
  durationSec,
  currentTime,
  segments,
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
  selectedId: string | null;
  onSeek: (t: number) => void;
  onSelect: (id: string | null) => void;
  onChangeSegment: (s: ZoomSegment) => void;
  onAdd: () => void;
  onDelete: () => void;
  onRegenerate: () => void;
}) {
  const dur = Math.max(durationSec, 0.1);
  const pct = (t: number) => `${(t / dur) * 100}%`;

  return (
    <div className="border-t border-white/8 bg-panel/90 px-4 py-3 backdrop-blur-xl">
      <div className="mb-2 flex items-center justify-between">
        <div className="text-[10px] uppercase tracking-[0.2em] text-white/40">Timeline</div>
        <div className="flex gap-2">
          <button
            type="button"
            className="rounded-full border border-white/10 px-3 py-1 text-[11px] text-white/70 hover:bg-white/5"
            onClick={onAdd}
          >
            Add zoom
          </button>
          <button
            type="button"
            className="rounded-full border border-white/10 px-3 py-1 text-[11px] text-white/70 hover:bg-white/5"
            onClick={onDelete}
          >
            Delete
          </button>
          <button
            type="button"
            className="rounded-full border border-white/10 px-3 py-1 text-[11px] text-white/70 hover:bg-white/5"
            onClick={onRegenerate}
          >
            Regenerate auto
          </button>
        </div>
      </div>

      <div
        className="relative mb-2 h-8 cursor-pointer rounded-lg bg-black/40"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          onSeek(((e.clientX - rect.left) / rect.width) * dur);
        }}
      >
        <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-white/10" />
        <div
          className="absolute top-0 h-full w-0.5 bg-white"
          style={{ left: pct(currentTime) }}
        />
      </div>

      <div className="relative h-12 rounded-lg bg-black/50">
        <div className="absolute inset-x-2 top-1 text-[10px] text-white/30">Zoom track</div>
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
              className={`absolute top-5 h-6 cursor-ew-resize rounded-md border ${
                selected ? "border-white bg-accent/80" : "border-white/20 bg-accent/40"
              }`}
              style={{ left: `${left}%`, width: `${Math.max(width, 0.8)}%` }}
              onMouseDown={(e) => {
                e.stopPropagation();
                onSelect(s.id);
                const startX = e.clientX;
                const orig = { ...s };
                const parent = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
                const onMove = (ev: MouseEvent) => {
                  const dt = ((ev.clientX - startX) / parent.width) * dur;
                  const len = orig.end - orig.start;
                  let start = Math.max(0, orig.start + dt);
                  let end = start + len;
                  if (end > dur) {
                    end = dur;
                    start = end - len;
                  }
                  onChangeSegment({ ...orig, start, end, source: "user" });
                };
                const onUp = () => {
                  window.removeEventListener("mousemove", onMove);
                  window.removeEventListener("mouseup", onUp);
                };
                window.addEventListener("mousemove", onMove);
                window.addEventListener("mouseup", onUp);
              }}
            >
              <span className="px-1 text-[10px] text-white/90">{s.scale.toFixed(1)}x</span>
            </div>
          );
        })}
      </div>

      {selectedId ? (
        <div className="mt-2 flex items-center gap-3 text-[11px] text-white/60">
          <span>Scale</span>
          <input
            type="range"
            min={1.25}
            max={3}
            step={0.05}
            value={segments.find((s) => s.id === selectedId)?.scale ?? 2}
            onChange={(e) => {
              const seg = segments.find((s) => s.id === selectedId);
              if (!seg) return;
              onChangeSegment({ ...seg, scale: Number(e.target.value), source: "user" });
            }}
          />
          <span className="text-white/40">Click preview to set focus</span>
        </div>
      ) : null}
    </div>
  );
}
