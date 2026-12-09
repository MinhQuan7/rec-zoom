import { invoke } from "@tauri-apps/api/core";
import type { DisplayInfo } from "../store/appStore";
import type { ProjectV1 } from "../core/project/schema";
import type { InputEvent } from "../core/events/types";

const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function listDisplays(): Promise<DisplayInfo[]> {
  if (!isTauri()) {
    return [
      {
        id: "mock-0",
        name: "Display 1 (mock)",
        width: 1920,
        height: 1080,
        isPrimary: true,
      },
    ];
  }
  return invoke<DisplayInfo[]>("list_displays_cmd");
}

export async function startRecording(args: {
  displayId: string;
  fps: number;
  projectId: string;
  aspect?: string;
}): Promise<{ projectPath: string }> {
  if (!isTauri()) return { projectPath: `projects/${args.projectId}` };
  return invoke("start_recording", {
    displayId: args.displayId,
    fps: args.fps,
    projectId: args.projectId,
    aspect: args.aspect,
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
}> {
  return invoke("load_project_cmd", { id });
}

export async function saveProject(project: ProjectV1): Promise<void> {
  if (!isTauri()) return;
  return invoke("save_project_cmd", { project });
}

export async function getProjectsDir(): Promise<string> {
  if (!isTauri()) return "projects";
  return invoke("get_projects_dir");
}

export async function excludeFromCapture(windowLabel: string): Promise<void> {
  if (!isTauri()) return;
  return invoke("exclude_from_capture", { windowLabel });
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

export async function writeExportFile(path: string, data: Uint8Array): Promise<void> {
  if (!isTauri()) {
    // Browser fallback: download
    const blob = new Blob([data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer], {
      type: "video/mp4",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = path.split(/[/\\]/).pop() || "export.mp4";
    a.click();
    return;
  }
  return invoke("write_export_file", { path, data: Array.from(data) });
}
