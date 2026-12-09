import type { InputEvent } from "../events/types";

export type AspectRatio = "16:9" | "9:16" | "1:1" | "4:3" | "source";

export type BackgroundStyle =
  | { type: "solid"; color: string }
  | { type: "gradient"; id: string }
  | { type: "image"; path: string; blur: number };

export type ZoomFocus = "auto" | { x: number; y: number };

export type ZoomSegment = {
  id: string;
  start: number;
  end: number;
  scale: number;
  focus: ZoomFocus;
  source: "auto" | "user";
};

export type ZoomParams = {
  defaultScale: number;
  leadIn: number;
  holdAfter: number;
  mergeGap: number;
  minScale: number;
  maxScale: number;
  minDuration: number;
  zoomInSec: number;
  zoomOutSec: number;
  deadzone: number;
};

export const DEFAULT_ZOOM_PARAMS: ZoomParams = {
  defaultScale: 2.0,
  leadIn: 0.8,
  holdAfter: 1.5,
  mergeGap: 2.5,
  minScale: 1.25,
  maxScale: 3.0,
  minDuration: 1.2,
  zoomInSec: 0.7,
  zoomOutSec: 1.0,
  deadzone: 0.6,
};

export type ProjectStyle = {
  background: BackgroundStyle;
  padding: number;
  radius: number;
  shadow: number;
  cursorScale: number;
};

export type ExportPreset = "1080p" | "2k" | "4k";
export type ExportQuality = "low" | "standard" | "high";

export type ProjectV1 = {
  version: 1;
  id: string;
  name: string;
  createdAt: string;
  durationMs: number;
  source: {
    width: number;
    height: number;
    fps: number;
    displayId: string;
  };
  aspect: AspectRatio;
  style: ProjectStyle;
  zoom: {
    segments: ZoomSegment[];
    params: ZoomParams;
  };
  exportDefaults?: {
    preset: ExportPreset;
    fps: 30 | 60;
    quality: ExportQuality;
  };
};

export type ProjectBundle = {
  project: ProjectV1;
  events: InputEvent[];
  videoPath: string;
};

export function createEmptyProject(
  partial: Pick<ProjectV1, "id" | "name" | "source" | "aspect"> & {
    durationMs?: number;
  },
): ProjectV1 {
  return {
    version: 1,
    id: partial.id,
    name: partial.name,
    createdAt: new Date().toISOString(),
    durationMs: partial.durationMs ?? 0,
    source: partial.source,
    aspect: partial.aspect,
    style: {
      background: { type: "gradient", id: "aurora" },
      padding: 0.08,
      radius: 24,
      shadow: 0.6,
      cursorScale: 1,
    },
    zoom: {
      segments: [],
      params: { ...DEFAULT_ZOOM_PARAMS },
    },
    exportDefaults: {
      preset: "1080p",
      fps: 60,
      quality: "standard",
    },
  };
}

export function aspectToRatio(aspect: AspectRatio, sourceW: number, sourceH: number): number {
  switch (aspect) {
    case "16:9":
      return 16 / 9;
    case "9:16":
      return 9 / 16;
    case "1:1":
      return 1;
    case "4:3":
      return 4 / 3;
    case "source":
      return sourceW / sourceH;
  }
}
