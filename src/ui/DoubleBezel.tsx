import type { ReactNode } from "react";

export function DoubleBezel({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-[1.75rem] border border-white/10 bg-white/5 p-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] ${className}`}
    >
      <div className="rounded-[calc(1.75rem-0.375rem)] bg-panel-raised/80 shadow-[inset_0_1px_1px_rgba(255,255,255,0.12)]">
        {children}
      </div>
    </div>
  );
}
