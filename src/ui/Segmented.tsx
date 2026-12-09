import type { ReactNode } from "react";

type Opt<T extends string> = {
  value: T;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  title?: string;
};

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  fullWidth = false,
  size = "md",
  disabled = false,
}: {
  value: T;
  options: Opt<T>[];
  onChange: (v: T) => void;
  fullWidth?: boolean;
  size?: "sm" | "md";
  disabled?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      className={`${
        fullWidth ? "grid w-full" : "inline-flex"
      } items-center gap-0.5 rounded-lg border border-hairline bg-canvas/80 p-0.5 shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)]`}
      style={
        fullWidth ? { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` } : undefined
      }
    >
      {options.map((o) => {
        const active = o.value === value;
        const isDisabled = disabled || o.disabled;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            title={o.title}
            disabled={isDisabled}
            onClick={() => onChange(o.value)}
            className={`fluid flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] font-medium active:scale-[0.98] disabled:pointer-events-none disabled:opacity-35 ${
              size === "sm" ? "h-6 px-2 text-[11px]" : "h-7 px-2.5 text-[12px]"
            } ${
              active
                ? "bg-panel-raised text-text-primary shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_1px_2px_rgba(0,0,0,0.4)] ring-1 ring-white/10"
                : "text-text-secondary hover:bg-white/[0.04] hover:text-text-primary"
            }`}
          >
            {o.icon ? <span className="shrink-0 opacity-80">{o.icon}</span> : null}
            <span>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
