import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CheckCircle } from "@phosphor-icons/react";
import { listen } from "@tauri-apps/api/event";
import type { DisplayInfo } from "../../store/appStore";
import { startLivePreview, stopLivePreview } from "../../lib/tauri";

type Props = {
  displays: DisplayInfo[];
  selected: DisplayInfo | null;
  selectedId: string | null;
  fps: number;
  disabled?: boolean;
  /** When true, stop live WGC preview (recording / countdown). */
  previewActive?: boolean;
  onSelect: (id: string) => void;
};

type LiveFrame = {
  displayId: string;
  jpegBase64: string;
  width: number;
  height: number;
};

/**
 * Stacked source picker: live screen preview on top, display options below.
 */
export function CaptureSourcePreview({
  displays,
  selected,
  selectedId,
  fps,
  disabled,
  previewActive = true,
  onSelect,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const optionsRef = useRef<HTMLDivElement>(null);
  const [previewBox, setPreviewBox] = useState({ w: 0, h: 0 });
  const [liveSrc, setLiveSrc] = useState<string | null>(null);
  const liveForId = useRef<string | null>(null);
  const blobUrlRef = useRef<string | null>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const measure = () => {
      const rootH = root.clientHeight;
      const rootW = root.clientWidth;
      const optionsH = optionsRef.current?.offsetHeight ?? 88;
      const gap = 8;
      const availH = Math.max(64, rootH - optionsH - gap);
      const byWidth = rootW;
      const byHeight = availH * (16 / 9);
      const w = Math.max(1, Math.min(byWidth, byHeight));
      const h = w * (9 / 16);
      setPreviewBox((prev) =>
        Math.abs(prev.w - w) < 0.5 && Math.abs(prev.h - h) < 0.5 ? prev : { w, h },
      );
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    if (optionsRef.current) ro.observe(optionsRef.current);
    return () => ro.disconnect();
  }, [displays.length]);

  // Live WGC preview session — selected display only, while idle.
  useEffect(() => {
    if (!previewActive || !selectedId || disabled) {
      void stopLivePreview().catch(() => undefined);
      return;
    }
    liveForId.current = selectedId;
    void startLivePreview(selectedId).catch(() => undefined);
    return () => {
      void stopLivePreview().catch(() => undefined);
    };
  }, [selectedId, previewActive, disabled]);

  // Subscribe to JPEG frames; revoke previous blob URLs to avoid leaks.
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;

    void (async () => {
      try {
        unlisten = await listen<LiveFrame>("live-preview-frame", (event) => {
          if (cancelled) return;
          const frame = event.payload;
          if (!frame?.jpegBase64) return;
          if (liveForId.current && frame.displayId !== liveForId.current) return;

          const binary = atob(frame.jpegBase64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
          const blob = new Blob([bytes], { type: "image/jpeg" });
          const url = URL.createObjectURL(blob);
          if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
          blobUrlRef.current = url;
          setLiveSrc(url);
        });
      } catch {
        /* browser / mock — no live stream */
      }
    })();

    return () => {
      cancelled = true;
      unlisten?.();
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };
  }, []);

  // Clear live frame when switching displays so we don't flash the wrong monitor.
  useEffect(() => {
    setLiveSrc(null);
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
  }, [selectedId]);

  const bounds = layoutBounds(displays);
  const showMap = displays.length > 1 && bounds;
  const fallbackThumb = selected?.thumbnailPngBase64
    ? `data:image/png;base64,${selected.thumbnailPngBase64}`
    : null;
  const previewSrc = liveSrc ?? fallbackThumb;

  return (
    <div ref={rootRef} className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <div
          className="relative overflow-hidden rounded-xl border-2 border-selection/85 bg-canvas shadow-[0_0_0_1px_rgba(46,168,125,0.22),0_0_18px_rgba(46,168,125,0.08)]"
          style={{
            width: previewBox.w > 0 ? previewBox.w : "100%",
            height: previewBox.h > 0 ? previewBox.h : undefined,
            aspectRatio: previewBox.h > 0 ? undefined : "16 / 9",
            maxWidth: "100%",
          }}
        >
          {previewSrc ? (
            <img
              src={previewSrc}
              alt={selected?.name ?? "Display preview"}
              className="h-full w-full object-contain bg-black"
              draggable={false}
              style={{ imageRendering: "auto" }}
            />
          ) : (
            <div className="studio-stage-grid flex h-full min-h-[64px] w-full items-center justify-center">
              <div className="h-6 w-11 rounded-[3px] border border-accent/55 bg-accent/15" />
            </div>
          )}

          {selected ? (
            <div className="absolute left-1.5 top-1.5 flex max-w-[85%] items-center gap-1.5 truncate rounded-md bg-[#0e1015] px-1.5 py-0.5 text-[10px] font-medium text-text-primary ring-1 ring-selection/25">
              {liveSrc ? (
                <span className="inline-flex items-center gap-1 text-success">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-success" />
                  LIVE
                </span>
              ) : null}
              <span className="truncate">
                {selected.isPrimary ? "Primary · " : ""}
                {selected.name}
              </span>
            </div>
          ) : null}

          {selected ? (
            <div className="absolute bottom-1.5 right-1.5 rounded bg-[#0e1015] px-1 py-px font-mono text-[9px] tabular-nums text-text-muted ring-1 ring-white/10">
              {selected.width}×{selected.height}
            </div>
          ) : null}

          {showMap && bounds ? (
            <div className="absolute bottom-1.5 left-1.5 rounded-md border border-hairline bg-[#0e1015] p-1">
              <div
                className="relative"
                style={{
                  width: Math.min(96, previewBox.w * 0.28 || 72),
                  aspectRatio: `${bounds.w} / ${Math.max(1, bounds.h)}`,
                }}
              >
                {displays.map((d) => {
                  const active = d.id === selectedId;
                  const x = d.x ?? 0;
                  const y = d.y ?? 0;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      disabled={disabled}
                      title={d.name}
                      onClick={() => onSelect(d.id)}
                      className={`absolute overflow-hidden rounded-[2px] ${
                        active
                          ? "border border-selection bg-selection/30"
                          : "border border-hairline-strong bg-panel/90 hover:border-selection/45"
                      }`}
                      style={{
                        left: `${((x - bounds.minX) / bounds.w) * 100}%`,
                        top: `${((y - bounds.minY) / bounds.h) * 100}%`,
                        width: `${(d.width / bounds.w) * 100}%`,
                        height: `${(d.height / bounds.h) * 100}%`,
                      }}
                    />
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <div
        ref={optionsRef}
        className={`grid shrink-0 gap-1.5 ${
          displays.length === 1 ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2"
        }`}
      >
        {displays.map((d) => {
          const active = d.id === selectedId;
          return (
            <button
              key={d.id}
              type="button"
              disabled={disabled}
              onClick={() => onSelect(d.id)}
              className={`fluid flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left active:scale-[0.99] disabled:pointer-events-none disabled:opacity-60 ${
                active
                  ? "border-selection/70 bg-panel-raised shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                  : "border-hairline bg-panel/75 hover:border-hairline-strong hover:bg-panel"
              }`}
            >
              <div
                className={`relative h-8 w-[48px] shrink-0 overflow-hidden rounded-md border ${
                  active ? "border-selection/65" : "border-hairline"
                }`}
              >
                {d.thumbnailPngBase64 ? (
                  <img
                    src={`data:image/png;base64,${d.thumbnailPngBase64}`}
                    alt=""
                    className="h-full w-full object-cover"
                    draggable={false}
                  />
                ) : (
                  <div className="studio-stage-grid h-full w-full" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-[12px] font-medium text-text-primary">
                    {d.name}
                  </span>
                  {d.isPrimary ? (
                    <span className="shrink-0 rounded bg-white/[0.06] px-1 py-px text-[9px] text-text-muted ring-1 ring-white/10">
                      Main
                    </span>
                  ) : null}
                </div>
                <div className="mt-0.5 font-mono text-[10px] tabular-nums text-text-muted">
                  {d.width}×{d.height}
                  <span className="text-white/20"> · </span>
                  {fps} FPS
                </div>
              </div>
              {active ? (
                <CheckCircle size={14} weight="fill" className="shrink-0 text-selection" />
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function layoutBounds(displays: DisplayInfo[]): {
  minX: number;
  minY: number;
  w: number;
  h: number;
} | null {
  if (displays.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const d of displays) {
    const x = d.x ?? 0;
    const y = d.y ?? 0;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + d.width);
    maxY = Math.max(maxY, y + d.height);
  }
  const w = maxX - minX;
  const h = maxY - minY;
  if (w <= 0 || h <= 0) return null;
  return { minX, minY, w, h };
}
