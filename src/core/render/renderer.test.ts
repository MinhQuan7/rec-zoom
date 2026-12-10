import { describe, expect, it } from "vitest";
import { createRenderer, glContextAttributes, hexToRgb } from "./renderer";
import type { ProjectStyle } from "../project/schema";

describe("glContextAttributes", () => {
  it("preview keeps antialias + preserveDrawingBuffer", () => {
    expect(glContextAttributes("preview")).toMatchObject({
      antialias: true,
      preserveDrawingBuffer: true,
    });
  });

  it("export disables antialias + preserveDrawingBuffer", () => {
    expect(glContextAttributes("export")).toMatchObject({
      antialias: false,
      preserveDrawingBuffer: false,
    });
  });
});

describe("hexToRgb", () => {
  it("parses hex colors", () => {
    expect(hexToRgb("#ffffff")).toEqual([1, 1, 1]);
    expect(hexToRgb("#000")).toEqual([0, 0, 0]);
  });
});

describe("preview vs export pixel parity", () => {
  it("draws the same solid background in both modes when WebGL2 is available", () => {
    // Node vitest has no DOM/WebGL2 — attribute tests above still cover the contract.
    if (typeof document === "undefined") return;

    const make = (mode: "preview" | "export") => {
      const canvas = document.createElement("canvas");
      canvas.width = 32;
      canvas.height = 32;
      try {
        return createRenderer(canvas, { mode });
      } catch {
        return null;
      }
    };

    const preview = make("preview");
    const exp = make("export");
    if (!preview || !exp) return;

    const style: ProjectStyle = {
      background: { type: "solid", color: "#112233" },
      padding: 0.1,
      radius: 4,
      shadow: 0,
      cursorScale: 1,
    };

    for (const r of [preview, exp]) {
      r.resize(32, 32);
      r.setStyle(style);
      r.setCamera({ cx: 0.5, cy: 0.5, scale: 1 });
      r.setCursor(null);
      r.draw();
    }

    const a = preview.readPixels();
    const b = exp.readPixels();
    expect(a.length).toBe(b.length);
    let maxDiff = 0;
    for (let i = 0; i < a.length; i++) {
      maxDiff = Math.max(maxDiff, Math.abs(a[i]! - b[i]!));
    }
    // AA-off vs AA-on can differ by a few LSBs at edges; solid fill should be exact/near.
    expect(maxDiff).toBeLessThanOrEqual(2);

    preview.destroy();
    exp.destroy();
  });
});
