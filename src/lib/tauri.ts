import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { DisplayInfo } from "../store/appStore";
import type { ProjectV1 } from "../core/project/schema";
import type { InputEvent } from "../core/events/types";
import { applyDefaultWindowLayout } from "./windowLayout";

const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export function toAssetUrl(filePath: string): string {
  if (!filePath) return "";
  if (
    filePath.startsWith("http") ||
    filePath.startsWith("asset:") ||
    filePath.startsWith("blob:") ||
    filePath.startsWith("https://asset.localhost") ||
    filePath.startsWith("http://asset.localhost")
  ) {
    return filePath;
  }
  if (!isTauri()) return filePath;
  const normalized = filePath.replace(/\\/g, "/");
  return convertFileSrc(normalized);
}

/**
 * WebGL `texImage2D(HTMLVideoElement)` requires a same-origin (or CORS-clean) source.
 * Tauri `asset://` / `asset.localhost` plays in <video> but taints WebGL uploads → black frames.
 * Fetch into a blob: URL so preview + export share one playable origin.
 */
export async function toPlayableMediaUrl(filePath: string): Promise<{
  url: string;
  revoke: () => void;
}> {
  const src = toAssetUrl(filePath);
  if (!src) return { url: "", revoke: () => {} };
  if (src.startsWith("blob:") || !isTauri()) {
    return { url: src, revoke: () => {} };
  }
  const res = await fetch(src);
  if (!res.ok) {
    throw new Error(`Failed to load media (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  return { url, revoke: () => URL.revokeObjectURL(url) };
}

export async function listDisplays(): Promise<DisplayInfo[]> {
  if (!isTauri()) {
    return [
      {
        id: "mock-0",
        name: "Display 1 (mock)",
        width: 1920,
        height: 1080,
        x: 0,
        y: 0,
        isPrimary: true,
      },
      {
        id: "mock-1",
        name: "Display 2 (mock)",
        width: 2560,
        height: 1440,
        x: 1920,
        y: 0,
        isPrimary: false,
      },
    ];
  }
  return invoke<DisplayInfo[]>("list_displays_cmd");
}

/** Flash a thin border on the physical monitor so the user can confirm the source. */
export async function highlightDisplay(displayId: string): Promise<void> {
  if (!isTauri()) return;
  return invoke("highlight_display_cmd", { displayId });
}

/** Start live WGC preview for a display (emits `live-preview-frame` events). */
export async function startLivePreview(displayId: string): Promise<void> {
  if (!isTauri()) return;
  return invoke("start_live_preview", { displayId });
}

export async function stopLivePreview(): Promise<void> {
  if (!isTauri()) return;
  return invoke("stop_live_preview", {});
}

export async function startRecording(args: {
  displayId: string;
  fps: number;
  projectId: string;
  aspect?: string;
  resolution?: string;
}): Promise<{ projectPath: string }> {
  if (!isTauri()) return { projectPath: `projects/${args.projectId}` };
  return invoke("start_recording", {
    displayId: args.displayId,
    fps: args.fps,
    projectId: args.projectId,
    aspect: args.aspect,
    resolution: args.resolution ?? "native",
  });
}

export async function stopRecording(): Promise<{
  project: ProjectV1;
  events: InputEvent[];
  videoPath: string;
}> {
  if (!isTauri()) {
    throw new Error("Recording requires the desktop app");
  }
  return invoke("stop_recording");
}

export async function pauseRecording(): Promise<void> {
  if (!isTauri()) return;
  return invoke("pause_recording");
}

export async function resumeRecording(): Promise<void> {
  if (!isTauri()) return;
  return invoke("resume_recording");
}

export async function loadProject(id: string): Promise<{
  project: ProjectV1;
  events: InputEvent[];
  videoUrl: string;
  revokeVideoUrl: () => void;
}> {
  const data = await invoke<{
    project: ProjectV1;
    events: InputEvent[];
    videoPath: string;
  }>("load_project_cmd", { id });
  const media = await toPlayableMediaUrl(data.videoPath);
  return {
    project: data.project,
    events: data.events,
    videoUrl: media.url,
    revokeVideoUrl: media.revoke,
  };
}

export async function saveProject(project: ProjectV1): Promise<void> {
  if (!isTauri()) return;
  return invoke("save_project_cmd", { project });
}

export async function getProjectsDir(): Promise<string> {
  if (!isTauri()) return "projects";
  return invoke("get_projects_dir");
}

/** Exclude (or restore) the control window from screen capture. Only call while recording. */
export async function setCaptureExclusion(
  exclude: boolean,
  windowLabel = "main",
): Promise<void> {
  if (!isTauri()) return;
  return invoke("set_capture_exclusion", { windowLabel, exclude });
}

/** @deprecated Prefer setCaptureExclusion — kept for compatibility. */
export async function excludeFromCapture(windowLabel = "main"): Promise<void> {
  return setCaptureExclusion(true, windowLabel);
}

/** Minimize / restore the recorder while a session is live. */
export async function setRecorderMinimized(minimized: boolean): Promise<void> {
  if (!isTauri()) return;
  const win = getCurrentWindow();
  if (minimized) {
    await win.minimize();
    return;
  }
  await win.unminimize();
  await win.show();
  await win.setFocus();
}

export async function openEditorWindow(projectId: string): Promise<void> {
  if (!isTauri()) {
    const url = new URL(window.location.href);
    url.searchParams.set("window", "editor");
    url.searchParams.set("project", projectId);
    window.location.href = url.toString();
    return;
  }
  return invoke("open_editor_window", { projectId });
}

export async function prepareEditorWindow(): Promise<void> {
  await applyDefaultWindowLayout("editor");
}

export async function prepareRecorderWindow(): Promise<void> {
  await applyDefaultWindowLayout("recorder");
}

export async function prepareSettingsWindow(): Promise<void> {
  await applyDefaultWindowLayout("settings");
}

export async function closeApp(): Promise<void> {
  if (!isTauri()) {
    window.close();
    return;
  }
  const win = getCurrentWindow();
  await win.close();
}

/** Suggest a safe default MP4 filename from a project/display name. */
export function suggestExportFilename(name: string, preset: string): string {
  const base = name
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  const stem = base || "export";
  return `${stem}-${preset}.mp4`;
}

/** Native Save dialog for choosing the export destination. Returns null if cancelled. */
export async function pickExportSavePath(defaultPath?: string): Promise<string | null> {
  if (!isTauri()) {
    // Browser/dev fallback: keep a filename only; download uses that name later.
    const suggested = defaultPath?.split(/[/\\]/).pop() || "export.mp4";
    const next = window.prompt("Export filename", suggested);
    return next && next.trim() ? next.trim() : null;
  }
  const { save } = await import("@tauri-apps/plugin-dialog");
  return save({
    title: "Save exported video",
    defaultPath: defaultPath || "export.mp4",
    filters: [{ name: "MP4 Video", extensions: ["mp4"] }],
  });
}

/**
 * Persist an exported MP4 via raw binary IPC (seek/write chunks).
 * Prefer `runExport({ outputPath })` which streams during mux; this helper
 * remains for callers that already hold a full buffer.
 */
export async function writeExportFile(
  path: string,
  data: Uint8Array,
  onProgress?: (ratio: number) => void,
): Promise<void> {
  if (!isTauri()) {
    const blob = new Blob(
      [data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer],
      { type: "video/mp4" },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = path.split(/[/\\]/).pop() || "export.mp4";
    a.click();
    URL.revokeObjectURL(a.href);
    onProgress?.(1);
    return;
  }

  const { beginDiskWriter } = await import("../core/export/diskTarget");
  const writer = await beginDiskWriter(path);
  try {
    const CHUNK = 8 * 1024 * 1024;
    if (data.byteLength === 0) {
      await writer.finish();
      onProgress?.(1);
      return;
    }
    for (let offset = 0; offset < data.byteLength; offset += CHUNK) {
      const end = Math.min(offset + CHUNK, data.byteLength);
      await writer.writeChunk(data.subarray(offset, end), offset);
      onProgress?.(end / data.byteLength);
    }
    await writer.finish();
  } catch (e) {
    await writer.abort().catch(() => undefined);
    throw e;
  }
}
