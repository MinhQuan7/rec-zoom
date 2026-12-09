import type { ReactNode } from "react";

export function IslandButton({
  children,
  onClick,
  variant = "primary",
  icon,
  disabled,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "ghost" | "danger";
  icon?: ReactNode;
  disabled?: boolean;
}) {
  const base =
    "group fluid inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-[13px] font-medium active:scale-[0.98] disabled:opacity-40";
  const styles =
    variant === "primary"
      ? "bg-white text-black hover:bg-white/90"
      : variant === "danger"
        ? "bg-red-500/90 text-white hover:bg-red-400"
        : "bg-white/8 text-white hover:bg-white/12 border border-white/10";
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={`${base} ${styles}`}>
      <span>{children}</span>
      {icon ? (
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black/10 transition-transform duration-700 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:translate-x-0.5 group-hover:-translate-y-px group-hover:scale-105">
          {icon}
        </span>
      ) : null}
    </button>
  );
}
