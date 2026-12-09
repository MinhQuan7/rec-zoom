import type { ReactNode } from "react";
import { useFitScale } from "../hooks/useFitScale";

/** Centers content and fit-scales so resizing keeps the panel readable; parent scrolls if needed. */
export function FitScale({
  children,
  designWidth,
  designHeight,
  className = "",
}: {
  children: ReactNode;
  designWidth: number;
  designHeight: number;
  className?: string;
}) {
  const scale = useFitScale(designWidth, designHeight);

  return (
    <div className={`app-scroll flex h-[100dvh] w-full items-start justify-center ${className}`}>
      <div
        style={{
          width: designWidth * scale,
          minHeight: designHeight * scale,
          marginTop: Math.max(8, (window.innerHeight - designHeight * scale) / 2),
          marginBottom: 16,
        }}
      >
        <div
          style={{
            width: designWidth,
            minHeight: designHeight,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
