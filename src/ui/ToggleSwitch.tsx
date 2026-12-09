export function ToggleSwitch({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      {label || description ? (
        <div className="min-w-0">
          {label ? <div className="text-[13px] font-medium text-text-primary">{label}</div> : null}
          {description ? (
            <div className="mt-0.5 text-[11px] leading-snug text-text-muted">{description}</div>
          ) : null}
        </div>
      ) : null}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`fluid relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:pointer-events-none disabled:opacity-40 ${
          checked
            ? "border-accent/60 bg-accent"
            : "border-hairline-strong bg-canvas/90 hover:border-white/25"
        }`}
      >
        <span
          className={`fluid block h-3.5 w-3.5 rounded-full bg-white shadow-sm ${
            checked ? "translate-x-4" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
}
