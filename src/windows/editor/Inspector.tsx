import type { ReactNode } from "react";
import {
  CrosshairSimple,
  FrameCorners,
  MagnifyingGlassPlus,
  Palette,
  SlidersHorizontal,
  Trash,
} from "@phosphor-icons/react";
import type { AspectRatio, ProjectStyle, ZoomSegment } from "../../core/project/schema";
import { STUDIO_GRADIENTS, STUDIO_SOLIDS } from "../../core/render/backgrounds";
import { StudioSlider } from "../../ui/StudioSlider";

const ASPECT_OPTIONS: { value: AspectRatio; label: string; w: number; h: number }[] = [
  { value: "16:9", label: "16:9", w: 18, h: 10 },
  { value: "9:16", label: "9:16", w: 10, h: 17 },
  { value: "1:1", label: "1:1", w: 13, h: 13 },
  { value: "4:3", label: "4:3", w: 16, h: 12 },
  { value: "source", label: "Auto", w: 17, h: 11 },
];

export function Inspector({
  style,
  aspect,
  zoomDefault,
  selectedSegment,
  onStyle,
  onAspect,
  onZoomDefault,
  onUpdateSegment,
  onDeleteSegment,
  onStartPickFocus,
}: {
  style: ProjectStyle;
  aspect: AspectRatio;
  zoomDefault: number;
  selectedSegment: ZoomSegment | null;
  onStyle: (s: ProjectStyle) => void;
  onAspect: (a: AspectRatio) => void;
  onZoomDefault: (n: number) => void;
  onUpdateSegment: (seg: ZoomSegment) => void;
  onDeleteSegment: () => void;
  onStartPickFocus: () => void;
}) {
  return (
    <aside className="flex h-full flex-col bg-surface">
      {/* Dock Title Strip */}
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-hairline px-3.5">
        <div className="flex items-center gap-1.5 text-[12px] font-semibold tracking-[-0.01em] text-text-primary">
          <SlidersHorizontal size={14} weight="regular" className="text-text-muted" />
          <span>Inspector</span>
        </div>
        <span className="font-mono text-[10px] text-text-muted">Double-click value to reset</span>
      </div>

      {/* Scrollable Hairline-Divided Inspector Sections */}
      <div className="app-scroll-y flex-1 divide-y divide-hairline">
        {/* Contextual Selected Zoom Segment Section */}
        {selectedSegment ? (
          <section className="bg-accent/[0.06] px-3.5 py-3.5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <MagnifyingGlassPlus size={14} weight="fill" className="text-accent" />
                <span className="text-[12px] font-semibold text-text-primary">
                  Selected Zoom
                </span>
                <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                  {selectedSegment.source === "auto" ? "Auto" : "Manual"}
                </span>
              </div>
              <button
                type="button"
                title="Delete selected zoom (Delete)"
                onClick={onDeleteSegment}
                className="fluid flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-text-muted hover:bg-record/20 hover:text-red-300"
              >
                <Trash size={13} weight="regular" />
              </button>
            </div>

            <div className="space-y-3">
              <StudioSlider
                label="Zoom Scale"
                value={selectedSegment.scale}
                min={1.25}
                max={3.0}
                step={0.05}
                defaultValue={zoomDefault}
                format={(v) => `${v.toFixed(2)}×`}
                onChange={(scale) =>
                  onUpdateSegment({ ...selectedSegment, scale, source: "user" })
                }
              />

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-hairline bg-canvas/70 px-2.5 py-1.5">
                  <div className="text-[10px] text-text-muted">Start</div>
                  <div className="font-mono text-[12px] tabular-nums text-text-primary">
                    {selectedSegment.start.toFixed(2)}s
                  </div>
                </div>
                <div className="rounded-lg border border-hairline bg-canvas/70 px-2.5 py-1.5">
                  <div className="text-[10px] text-text-muted">End</div>
                  <div className="font-mono text-[12px] tabular-nums text-text-primary">
                    {selectedSegment.end.toFixed(2)}s
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <div className="text-[11px] text-text-secondary">
                  Focus:{" "}
                  <span className="font-mono text-text-primary">
                    {selectedSegment.focus === "auto"
                      ? "Follow cursor"
                      : `${Math.round(selectedSegment.focus.x * 100)}%, ${Math.round(selectedSegment.focus.y * 100)}%`}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={onStartPickFocus}
                    className="fluid inline-flex cursor-pointer items-center gap-1 rounded-md border border-hairline bg-panel-raised px-2 py-1 text-[11px] font-medium text-text-primary hover:border-accent/50 hover:bg-panel-hover"
                  >
                    <CrosshairSimple size={12} />
                    <span>Pick</span>
                  </button>
                  {selectedSegment.focus !== "auto" ? (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSegment({ ...selectedSegment, focus: "auto" })
                      }
                      className="fluid cursor-pointer rounded-md px-1.5 py-1 text-[11px] text-text-muted hover:bg-white/[0.06] hover:text-text-primary"
                    >
                      Auto
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          </section>
        ) : null}

        {/* Aspect Ratio Section */}
        <InspectorSection icon={<FrameCorners size={13} />} title="Canvas Ratio">
          <div className="grid grid-cols-5 gap-1.5">
            {ASPECT_OPTIONS.map((opt) => {
              const active = aspect === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onAspect(opt.value)}
                  className={`fluid flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border py-2 active:scale-[0.97] ${
                    active
                      ? "border-accent/70 bg-accent/14 text-text-primary"
                      : "border-hairline bg-panel/70 text-text-secondary hover:border-hairline-strong hover:bg-panel-raised hover:text-text-primary"
                  }`}
                >
                  <span
                    className={`rounded-[2px] border ${
                      active ? "border-accent bg-accent/25" : "border-white/25 bg-white/[0.04]"
                    }`}
                    style={{ width: opt.w, height: opt.h }}
                  />
                  <span className="font-mono text-[10px] font-medium">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </InspectorSection>

        {/* Background Surface Section */}
        <InspectorSection icon={<Palette size={13} />} title="Backdrop">
          <div className="space-y-3">
            <div>
              <div className="mb-1.5 text-[11px] text-text-muted">Studio Gradients</div>
              <div className="grid grid-cols-6 gap-1.5">
                {STUDIO_GRADIENTS.map((g) => {
                  const active =
                    style.background.type === "gradient" && style.background.id === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      title={g.label}
                      onClick={() =>
                        onStyle({ ...style, background: { type: "gradient", id: g.id } })
                      }
                      className={`fluid h-7 w-full cursor-pointer rounded-md border active:scale-95 ${
                        active
                          ? "border-white ring-2 ring-accent/70"
                          : "border-white/15 hover:border-white/40"
                      }`}
                      style={{ background: g.css }}
                    />
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-[11px] text-text-muted">Solid Matte</div>
              <div className="flex items-center gap-1.5">
                {STUDIO_SOLIDS.map((s) => {
                  const active =
                    style.background.type === "solid" &&
                    style.background.color.toLowerCase() === s.color.toLowerCase();
                  return (
                    <button
                      key={s.color}
                      type="button"
                      title={s.label}
                      onClick={() =>
                        onStyle({ ...style, background: { type: "solid", color: s.color } })
                      }
                      className={`fluid h-7 flex-1 cursor-pointer rounded-md border active:scale-95 ${
                        active
                          ? "border-white ring-2 ring-accent/70"
                          : "border-white/15 hover:border-white/40"
                      }`}
                      style={{ backgroundColor: s.color }}
                    />
                  );
                })}
                <label
                  title="Custom solid color"
                  className="fluid flex h-7 w-8 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-md border border-hairline-strong bg-panel-raised hover:border-white/35"
                >
                  <input
                    type="color"
                    className="h-9 w-9 cursor-pointer border-0 bg-transparent p-0"
                    value={style.background.type === "solid" ? style.background.color : "#0e1015"}
                    onChange={(e) =>
                      onStyle({ ...style, background: { type: "solid", color: e.target.value } })
                    }
                  />
                </label>
              </div>
            </div>
          </div>
        </InspectorSection>

        {/* Framing & Appearance Sliders */}
        <InspectorSection icon={<SlidersHorizontal size={13} />} title="Framing">
          <div className="space-y-3.5">
            <StudioSlider
              label="Inset Padding"
              value={style.padding}
              min={0.0}
              max={0.18}
              step={0.005}
              defaultValue={0.08}
              format={(v) => `${Math.round(v * 100)}%`}
              onChange={(padding) => onStyle({ ...style, padding })}
            />
            <StudioSlider
              label="Corner Radius"
              value={style.radius}
              min={0}
              max={48}
              step={1}
              defaultValue={24}
              format={(v) => `${Math.round(v)}px`}
              onChange={(radius) => onStyle({ ...style, radius })}
            />
            <StudioSlider
              label="Elevation Shadow"
              value={style.shadow}
              min={0}
              max={1}
              step={0.05}
              defaultValue={0.6}
              format={(v) => `${Math.round(v * 100)}%`}
              onChange={(shadow) => onStyle({ ...style, shadow })}
            />
            <StudioSlider
              label="Cursor Scale"
              value={style.cursorScale}
              min={0.5}
              max={2}
              step={0.05}
              defaultValue={1}
              format={(v) => `${v.toFixed(2)}×`}
              onChange={(cursorScale) => onStyle({ ...style, cursorScale })}
            />
          </div>
        </InspectorSection>

        {/* Camera Defaults Section */}
        <InspectorSection icon={<MagnifyingGlassPlus size={13} />} title="Camera Defaults">
          <StudioSlider
            label="Default Zoom"
            value={zoomDefault}
            min={1.25}
            max={3}
            step={0.05}
            defaultValue={2.0}
            format={(v) => `${v.toFixed(2)}×`}
            onChange={onZoomDefault}
          />
        </InspectorSection>
      </div>
    </aside>
  );
}

function InspectorSection({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="px-3.5 py-3.5">
      <div className="mb-3 flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.01em] text-text-secondary">
        <span className="text-text-muted">{icon}</span>
        <span>{title}</span>
      </div>
      {children}
    </section>
  );
}
