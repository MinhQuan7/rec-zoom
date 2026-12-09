import type { ReactNode } from "react";

type Variant = "primary" | "danger" | "ghost" | "subtle";
type Size = "sm" | "md";

export function IslandButton({
  children,
  onClick,
  variant = "primary",
  size = "md",
  icon,
  trailing,
  disabled,
  title,
  className = "",
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
  trailing?: ReactNode;
  disabled?: boolean;
  title?: string;
  className?: string;
}) {
  const sizeClass =
    size === "sm"
      ? "h-8 px-3 text-[12px] gap-1.5 rounded-lg"
      : "h-9 px-3.5 text-[13px] gap-2 rounded-lg";

  const variantClass =
    variant === "primary"
      ? "bg-accent text-white border border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_1px_2px_rgba(0,0,0,0.35)] hover:bg-accent-hover"
      : variant === "danger"
        ? "bg-record text-white border border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_1px_2px_rgba(0,0,0,0.35)] hover:bg-record-hover"
        : variant === "subtle"
          ? "bg-transparent text-text-secondary border border-transparent hover:bg-white/[0.06] hover:text-text-primary"
          : "bg-panel-raised text-text-primary border border-hairline shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] hover:bg-panel-hover hover:border-hairline-strong";

  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`group fluid inline-flex shrink-0 cursor-pointer items-center justify-center whitespace-nowrap font-medium tracking-[-0.01em] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${sizeClass} ${variantClass} ${className}`}
    >
      {icon ? (
        <span className="flex shrink-0 items-center justify-center transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105">
          {icon}
        </span>
      ) : null}
      <span>{children}</span>
      {trailing ? <span className="ml-0.5 flex shrink-0 items-center">{trailing}</span> : null}
    </button>
  );
}
