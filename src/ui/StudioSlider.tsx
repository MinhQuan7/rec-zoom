import type { CSSProperties } from "react";

export function StudioSlider({
  label,
  value,
  min,
  max,
  step,
  defaultValue,
  format,
  onChange,
  disabled = false,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  defaultValue?: number;
  format?: (v: number) => string;
  onChange: (n: number) => void;
  disabled?: boolean;
}) {
  const clamped = Math.min(max, Math.max(min, value));
  const pct = max > min ? ((clamped - min) / (max - min)) * 100 : 0;
  const formatted = format ? format(value) : value.toFixed(2);

  return (
    <label className="group block select-none">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span
          className="text-[12px] font-medium text-text-secondary transition-colors group-hover:text-text-primary"
          title={defaultValue !== undefined ? "Double-click value to reset" : undefined}
        >
          {label}
        </span>
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled || defaultValue === undefined}
          onDoubleClick={() => {
            if (defaultValue !== undefined) onChange(defaultValue);
          }}
          title={defaultValue !== undefined ? "Double-click to reset" : undefined}
          className="rounded bg-canvas/70 px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-text-primary ring-1 ring-hairline transition-colors enabled:cursor-pointer enabled:hover:ring-hairline-strong"
        >
          {formatted}
        </button>
      </div>
      <input
        type="range"
        disabled={disabled}
        className="studio-slider disabled:opacity-40"
        style={{ "--fill-pct": `${pct}%` } as CSSProperties}
        min={min}
        max={max}
        step={step}
        value={clamped}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}
