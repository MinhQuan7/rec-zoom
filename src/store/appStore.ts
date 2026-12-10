import { create } from "zustand";
import {
  DEFAULT_ZOOM_PARAMS,
  type AspectRatio,
  type ExportPreset,
  type ExportQuality,
  type ProjectV1,
  type ZoomParams,
} from "../core/project/schema";
import type { RecordResolution } from "../core/capture/resolution";
import type { InputEvent } from "../core/events/types";
import type { CursorSample } from "../core/zoom/camera";

export type { RecordResolution };

export type DisplayInfo = {
  id: string;
  name: string;
  width: number;
  height: number;
  /** Virtual-desktop origin X (may be negative). */
  x?: number;
  /** Virtual-desktop origin Y (may be negative). */
  y?: number;
  isPrimary: boolean;
  thumbnailPngBase64?: string;
};

export type AppSettings = {
  recordFps: 30 | 60;
  /** Capture encode size: native or short-edge preset (downscale only). */
  recordResolution: RecordResolution;
  defaultExportPreset: ExportPreset;
  defaultExportFps: 30 | 60;
  defaultQuality: ExportQuality;
  projectsDir: string;
  hotkey: string;
  countdown: number;
  hideAppWhileRecording: boolean;
  zoomParams: ZoomParams;
};

const defaultSettings: AppSettings = {
  recordFps: 60,
  recordResolution: "native",
  defaultExportPreset: "1080p",
  defaultExportFps: 60,
  defaultQuality: "standard",
  projectsDir: "",
  hotkey: "CommandOrControl+Shift+R",
  countdown: 3,
  // Minimize on Start Recording so the studio isn't closed by accident
  // mid-capture. Restore from taskbar (or Pause restores controls).
  hideAppWhileRecording: true,
  zoomParams: { ...DEFAULT_ZOOM_PARAMS },
};

type RecState = "idle" | "countdown" | "recording" | "paused";

type AppState = {
  settings: AppSettings;
  setSettings: (p: Partial<AppSettings>) => void;
  displays: DisplayInfo[];
  setDisplays: (d: DisplayInfo[]) => void;
  selectedDisplayId: string | null;
  setSelectedDisplayId: (id: string | null) => void;
  aspect: AspectRatio;
  setAspect: (a: AspectRatio) => void;
  recState: RecState;
  setRecState: (s: RecState) => void;
  elapsedMs: number;
  setElapsedMs: (n: number) => void;
  project: ProjectV1 | null;
  setProject: (p: ProjectV1 | null) => void;
  events: InputEvent[];
  setEvents: (e: InputEvent[]) => void;
  cursorPath: CursorSample[];
  setCursorPath: (c: CursorSample[]) => void;
  videoUrl: string | null;
  setVideoUrl: (u: string | null) => void;
  selectedSegmentId: string | null;
  setSelectedSegmentId: (id: string | null) => void;
};

export const useAppStore = create<AppState>((set) => ({
  settings: defaultSettings,
  setSettings: (p) => set((s) => ({ settings: { ...s.settings, ...p } })),
  displays: [],
  setDisplays: (d) => set({ displays: d }),
  selectedDisplayId: null,
  setSelectedDisplayId: (id) => set({ selectedDisplayId: id }),
  aspect: "16:9",
  setAspect: (a) => set({ aspect: a }),
  recState: "idle",
  setRecState: (recState) => set({ recState }),
  elapsedMs: 0,
  setElapsedMs: (elapsedMs) => set({ elapsedMs }),
  project: null,
  setProject: (project) => set({ project }),
  events: [],
  setEvents: (events) => set({ events }),
  cursorPath: [],
  setCursorPath: (cursorPath) => set({ cursorPath }),
  videoUrl: null,
  setVideoUrl: (videoUrl) => set({ videoUrl }),
  selectedSegmentId: null,
  setSelectedSegmentId: (selectedSegmentId) => set({ selectedSegmentId }),
}));
