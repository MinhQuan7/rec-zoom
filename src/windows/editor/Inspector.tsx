import type { ProjectStyle, AspectRatio } from "../../core/project/schema";
import { Segmented } from "../../ui/Segmented";
import { DoubleBezel } from "../../ui/DoubleBezel";

const GRADIENTS = ["aurora", "sunset", "mint", "mono"];

export function Inspector({
  style,
  aspect,
  onStyle,
  onAspect,
  zoomDefault,
  onZoomDefault,
}: {
  style: ProjectStyle;
  aspect: AspectRatio;
  onStyle: (s: ProjectStyle) => void;
  onAspect: (a: AspectRatio) => void;
  zoomDefault: number;
  onZoomDefault: (n: number) => void;
}) {
  return (
    <div className="flex h-full flex-col gap-3 overflow-auto p-3">
      <div className="text-[10px] uppercase tracking-[0.2em] text-white/40">Inspector</div>

      <DoubleBezel>
        <div className="space-y-3 p-4">
          <div className="text-xs text-white/70">Background</div>
          <div className="flex flex-wrap gap-2">
            {GRADIENTS.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => onStyle({ ...style, background: { type: "gradient", id } })}
                className={`h-8 w-8 rounded-full border ${
                  style.background.type === "gradient" && style.background.id === id
                    ? "border-white"
                    : "border-white/20"
                }`}
                style={{
                  background:
                    id === "aurora"
                      ? "linear-gradient(135deg,#5b8def,#b26bff)"
                      : id === "sunset"
                        ? "linear-gradient(135deg,#ff7a59,#7c5cff)"
                        : id === "mint"
                          ? "linear-gradient(135deg,#3dcfb0,#5b8def)"
                          : "linear-gradient(135deg,#1a1a1e,#2a2a32)",
                }}
              />
            ))}
            <button
              type="button"
              className="rounded-full border border-white/15 px-2 text-[11px] text-white/70"
              onClick={() =>
                onStyle({ ...style, background: { type: "solid", color: "#0A0A0B" } })
              }
            >
              Solid
            </button>
          </div>
        </div>
      </DoubleBezel>

      <DoubleBezel>
        <div className="space-y-3 p-4">
          <Slider
            label="Padding"
            value={style.padding}
            min={0.02}
            max={0.18}
            step={0.005}
            onChange={(padding) => onStyle({ ...style, padding })}
          />
          <Slider
            label="Corner radius"
            value={style.radius}
            min={0}
            max={48}
            step={1}
            onChange={(radius) => onStyle({ ...style, radius })}
          />
          <Slider
            label="Shadow"
            value={style.shadow}
            min={0}
            max={1}
            step={0.05}
            onChange={(shadow) => onStyle({ ...style, shadow })}
          />
          <Slider
            label="Cursor size"
            value={style.cursorScale}
            min={0.5}
            max={2}
            step={0.05}
            onChange={(cursorScale) => onStyle({ ...style, cursorScale })}
          />
          <Slider
            label="Default zoom"
            value={zoomDefault}
            min={1.25}
            max={3}
            step={0.05}
            onChange={onZoomDefault}
          />
        </div>
      </DoubleBezel>

      <DoubleBezel>
        <div className="space-y-3 p-4">
          <div className="text-xs text-white/70">Aspect</div>
          <Segmented<AspectRatio>
            value={aspect}
            onChange={onAspect}
            options={[
              { value: "16:9", label: "16:9" },
              { value: "9:16", label: "9:16" },
              { value: "1:1", label: "1:1" },
              { value: "4:3", label: "4:3" },
              { value: "source", label: "Src" },
            ]}
          />
        </div>
      </DoubleBezel>
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (n: number) => void;
}) {
  return (
    <label className="block">
      <div className="mb-1 flex justify-between text-[11px] text-white/55">
        <span>{label}</span>
        <span className="font-mono text-white/80">{value.toFixed(2)}</span>
      </div>
      <input
        type="range"
        className="w-full accent-white"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}
