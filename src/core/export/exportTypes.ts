import type { InputEvent } from "../events/types";
import type {
  ExportPreset,
  ExportQuality,
  ProjectStyle,
  ZoomParams,
  ZoomSegment,
} from "../project/schema";
import type { CursorSample } from "../zoom/camera";

export type ExportOptions = {
  video: HTMLVideoElement;
  /** Absolute or relative .mp4 destination (Tauri). When omitted, returns a Blob. */
  outputPath?: string;
  width: number;
  height: number;
  fps: 30 | 60;
  preset: ExportPreset;
  quality: ExportQuality;
  durationSec: number;
  style: ProjectStyle;
  segments: ZoomSegment[];
  params: ZoomParams;
  cursor: CursorSample[];
  events?: InputEvent[];
  signal?: AbortSignal;
  onProgress?: (ratio: number) => void;
};

export type ExportResult = { path?: string; blob?: Blob };
