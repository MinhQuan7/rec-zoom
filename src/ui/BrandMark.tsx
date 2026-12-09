export function BrandMark({
  recording = false,
  size = 20,
}: {
  recording?: boolean;
  size?: number;
}) {
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center rounded-md border border-white/12 bg-panel-raised shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]"
      style={{ width: size + 8, height: size + 8 }}
      aria-hidden="true"
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 20 20"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M3.5 6.5V5C3.5 4.17 4.17 3.5 5 3.5H6.5M13.5 3.5H15C15.83 3.5 16.5 4.17 16.5 5V6.5M16.5 13.5V15C16.5 15.83 15.83 16.5 15 16.5H13.5M6.5 16.5H5C4.17 16.5 3.5 15.83 3.5 15V13.5"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          className="text-text-secondary"
        />
        <circle
          cx="10"
          cy="10"
          r="3.2"
          className={recording ? "fill-record animate-rec-pulse" : "fill-accent"}
        />
      </svg>
      {recording ? (
        <span className="pointer-events-none absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-record ring-2 ring-surface animate-rec-pulse" />
      ) : null}
    </span>
  );
}
