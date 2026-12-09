import type { ReactNode } from "react";

/**
 * Machined double-bezel container with concentric corner radii (16px outer / 12px inner)
 * and subtle top edge refraction.
 */
export function DoubleBezel({
  children,
  className = "",
  innerClassName = "",
}: {
  children: ReactNode;
  className?: string;
  innerClassName?: string;
}) {
  return (
    <div
      className={`rounded-2xl border border-hairline bg-surface/90 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_12px_32px_rgba(0,0,0,0.35)] ${className}`}
    >
      <div
        className={`rounded-[12px] border border-white/[0.045] bg-panel shadow-[inset_0_1px_0_rgba(255,255,255,0.055)] ${innerClassName}`}
      >
        {children}
      </div>
    </div>
  );
}
