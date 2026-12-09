export type CursorIconShape = "arrow" | "hand";

export type CursorSprite = {
  width: number;
  height: number;
  /** Normalized [0..1] hotspot UV aligned to the exact pointer tip. */
  hotspot: [number, number];
  /** Canvas or RGBA pixel buffer ready for WebGL texImage2D upload. */
  source: HTMLCanvasElement | OffscreenCanvas | Uint8Array;
};

const SPRITE_SIZE = 256;
const DESIGN_UNITS = 32;
const SCALE = SPRITE_SIZE / DESIGN_UNITS;

/**
 * Arrow cursor (moving state): sleek modern pointer with crisp tip at (8.0, 4.5).
 * Designed on a 32x32 virtual grid with generous margins for outline + drop shadow.
 */
export const ARROW_HOTSPOT: [number, number] = [8.0 / DESIGN_UNITS, 4.5 / DESIGN_UNITS];

/**
 * Hand cursor (clicking state): pointing hand with index fingertip at (13.0, 4.5).
 */
export const HAND_HOTSPOT: [number, number] = [13.0 / DESIGN_UNITS, 4.5 / DESIGN_UNITS];

function createCanvas2D(
  size: number,
): { canvas: HTMLCanvasElement | OffscreenCanvas; ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D } | null {
  if (typeof OffscreenCanvas !== "undefined") {
    try {
      const canvas = new OffscreenCanvas(size, size);
      const ctx = canvas.getContext("2d");
      if (ctx) return { canvas, ctx };
    } catch {
      // Fall through to HTMLCanvasElement
    }
  }
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (ctx) return { canvas, ctx };
  }
  return null;
}

function traceArrowPath(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D): void {
  ctx.beginPath();
  ctx.moveTo(8.0, 4.5);
  ctx.lineTo(21.4, 18.1);
  ctx.lineTo(15.6, 18.6);
  ctx.lineTo(18.8, 25.5);
  ctx.quadraticCurveTo(19.1, 26.2, 18.4, 26.5);
  ctx.lineTo(16.6, 27.3);
  ctx.quadraticCurveTo(15.9, 27.6, 15.6, 26.9);
  ctx.lineTo(12.4, 20.0);
  ctx.lineTo(8.0, 24.4);
  ctx.closePath();
}

function traceHandPath(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D): void {
  ctx.beginPath();
  // Start on left side of extended index finger, just below rounded tip
  ctx.moveTo(11.1, 6.4);
  // Rounded index fingertip centered at (13.0, 4.5), radius 1.9
  ctx.arc(13.0, 6.4, 1.9, Math.PI, 0, false);
  // Down right side of index finger into middle-finger valley
  ctx.lineTo(14.9, 12.1);

  // Middle finger curled top
  ctx.bezierCurveTo(14.9, 10.6, 18.2, 10.6, 18.2, 12.2);
  ctx.lineTo(18.2, 12.7);

  // Ring finger curled top
  ctx.bezierCurveTo(18.2, 11.2, 21.4, 11.3, 21.4, 13.0);
  ctx.lineTo(21.4, 13.5);

  // Pinky finger curled top
  ctx.bezierCurveTo(21.4, 12.1, 24.4, 12.4, 24.4, 14.3);

  // Outer right palm curving gently down to wrist
  ctx.bezierCurveTo(24.5, 18.5, 24.0, 22.8, 21.8, 25.8);
  ctx.quadraticCurveTo(20.9, 27.0, 19.3, 27.0);

  // Bottom wrist / heel of palm
  ctx.lineTo(13.2, 27.0);
  ctx.quadraticCurveTo(11.8, 27.0, 11.0, 25.8);

  // Outer lower-left palm up into extended thumb
  ctx.bezierCurveTo(9.7, 23.9, 8.2, 21.6, 6.9, 19.7);
  // Rounded thumb tip
  ctx.bezierCurveTo(5.9, 18.3, 6.9, 16.5, 8.6, 16.9);
  // Inner thumb crease back to index finger base
  ctx.bezierCurveTo(9.7, 17.2, 10.5, 18.1, 11.1, 18.8);

  // Up left side of index finger back to start
  ctx.lineTo(11.1, 6.4);
  ctx.closePath();
}

function drawHandCreases(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D): void {
  ctx.save();
  ctx.strokeStyle = "#181B22";
  ctx.lineWidth = 1.05;
  ctx.lineCap = "round";

  // Finger separation creases
  ctx.beginPath();
  ctx.moveTo(14.9, 12.2);
  ctx.lineTo(14.9, 16.4);

  ctx.moveTo(18.2, 12.6);
  ctx.lineTo(18.2, 16.9);

  ctx.moveTo(21.4, 13.4);
  ctx.lineTo(21.3, 17.3);
  ctx.stroke();

  // Subtle vertical palm accents for clear hand readability at small scales
  ctx.strokeStyle = "rgba(24, 27, 34, 0.16)";
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(14.5, 21.0);
  ctx.lineTo(14.5, 23.6);

  ctx.moveTo(17.5, 21.0);
  ctx.lineTo(17.5, 23.6);

  ctx.moveTo(20.5, 21.0);
  ctx.lineTo(20.5, 23.6);
  ctx.stroke();
  ctx.restore();
}

function paintStyledShape(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  trace: (c: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D) => void,
  drawDetails?: (c: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D) => void,
): void {
  ctx.clearRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
  ctx.save();
  ctx.scale(SCALE, SCALE);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // 1. Soft elevated studio drop shadow + dark crisp outer contour
  ctx.save();
  ctx.shadowColor = "rgba(8, 10, 15, 0.42)";
  ctx.shadowBlur = 2.0 * SCALE;
  ctx.shadowOffsetX = 0.35 * SCALE;
  ctx.shadowOffsetY = 1.15 * SCALE;
  trace(ctx);
  ctx.fillStyle = "#111318";
  ctx.fill();
  ctx.strokeStyle = "#111318";
  ctx.lineWidth = 2.35;
  ctx.stroke();
  ctx.restore();

  // 2. Clean high-contrast crisp white body fill with subtle top-to-bottom sheen
  const bodyGrad = ctx.createLinearGradient(0, 4.5, 0, 27.5);
  bodyGrad.addColorStop(0, "#FFFFFF");
  bodyGrad.addColorStop(0.72, "#F8FAFC");
  bodyGrad.addColorStop(1, "#E8EEF5");

  trace(ctx);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // 3. Optional interior details (finger creases for the hand icon)
  if (drawDetails) {
    drawDetails(ctx);
  }

  // 4. Crisp hair-thin inner dark definition stroke for razor-sharp edge contrast
  trace(ctx);
  ctx.strokeStyle = "#111318";
  ctx.lineWidth = 0.55;
  ctx.stroke();

  ctx.restore();
}

/** Fallback pixel sprite when 2D canvas is unavailable (e.g., headless test environments). */
function fallbackPixels(shape: CursorIconShape): Uint8Array {
  const size = 32;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const on =
        shape === "hand"
          ? x >= 11 && x <= 22 && y >= 5 && y <= 26
          : x >= 8 && y >= 5 && y <= 24 && x <= 8 + (y - 5) * 0.72;
      if (on) {
        pixels[i] = 255;
        pixels[i + 1] = 255;
        pixels[i + 2] = 255;
        pixels[i + 3] = 255;
      }
    }
  }
  return pixels;
}

/**
 * Generates a high-resolution (256x256) anti-aliased cursor sprite with exact hotspot.
 * - "arrow": sleek pointer arrow for moving / hovering
 * - "hand": pointing hand icon for clicking
 */
export function createCursorSprite(shape: CursorIconShape): CursorSprite {
  const hotspot: [number, number] = shape === "hand" ? [...HAND_HOTSPOT] : [...ARROW_HOTSPOT];
  const surface = createCanvas2D(SPRITE_SIZE);
  if (!surface) {
    return {
      width: 32,
      height: 32,
      hotspot,
      source: fallbackPixels(shape),
    };
  }

  if (shape === "hand") {
    paintStyledShape(surface.ctx, traceHandPath, drawHandCreases);
  } else {
    paintStyledShape(surface.ctx, traceArrowPath);
  }

  return {
    width: SPRITE_SIZE,
    height: SPRITE_SIZE,
    hotspot,
    source: surface.canvas,
  };
}
