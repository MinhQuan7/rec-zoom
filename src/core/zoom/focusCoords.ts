/** Map composition-frame UV → content/video UV (padding inset). */
export function frameToContent(
  nx: number,
  ny: number,
  pad: number,
): { x: number; y: number } | null {
  const span = 1 - 2 * pad;
  if (span <= 1e-6) return null;
  const x = (nx - pad) / span;
  const y = (ny - pad) / span;
  if (x < 0 || x > 1 || y < 0 || y > 1) return null;
  return { x, y };
}

/** Map content/video UV → composition-frame UV for overlays. */
export function contentToFrame(cx: number, cy: number, pad: number): { x: number; y: number } {
  const span = 1 - 2 * pad;
  return { x: pad + cx * span, y: pad + cy * span };
}
