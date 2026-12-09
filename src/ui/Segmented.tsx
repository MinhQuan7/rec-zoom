type Opt<T extends string> = { value: T; label: string; disabled?: boolean; title?: string };

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Opt<T>[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex rounded-full border border-white/10 bg-black/40 p-1">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            title={o.title}
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
            className={`fluid rounded-full px-3 py-1.5 text-[12px] font-medium tracking-wide ${
              active
                ? "bg-white text-black"
                : "text-white/60 hover:text-white disabled:opacity-30"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
