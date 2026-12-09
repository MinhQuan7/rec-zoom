import { useEffect, useState } from "react";

/**
 * OBS-style "scale to window": fit design canvas into the available client area.
 * Shrinks on small windows, gently grows on large ones (capped).
 */
export function useFitScale(
  designWidth: number,
  designHeight: number,
  opts: { min?: number; max?: number; pad?: number } = {},
): number {
  const min = opts.min ?? 0.7;
  const max = opts.max ?? 1.35;
  const pad = opts.pad ?? 16;

  const [scale, setScale] = useState(1);

  useEffect(() => {
    const update = () => {
      const sx = (window.innerWidth - pad) / designWidth;
      const sy = (window.innerHeight - pad) / designHeight;
      const next = Math.min(max, Math.max(min, Math.min(sx, sy)));
      setScale(Number.isFinite(next) ? next : 1);
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [designWidth, designHeight, min, max, pad]);

  return scale;
}
