export function BrandMark({
  recording = false,
  size = 20,
}: {
  recording?: boolean;
  size?: number;
}) {
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center rounded-md border border-white/12 bg-gradient-to-tr from-[#0d0d10] via-[#17171d] to-[#2b2b34] shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]"
      style={{ width: size + 8, height: size + 8 }}
      aria-hidden="true"
    >
      <img
        src="/logo-mark.png"
        alt=""
        width={size + 2}
        height={size + 2}
        draggable={false}
        className="pointer-events-none select-none object-contain"
      />
      {recording ? (
        <span className="pointer-events-none absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-record ring-2 ring-surface animate-rec-pulse" />
      ) : null}
    </span>
  );
}
