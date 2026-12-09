use crate::project::schema::{new_project, ProjectV1, SourceInfo};
use crate::project::store::{
    canonicalize_under, ensure_projects_dir, load_project, project_dir, save_project, validate_id,
};
use parking_lot::Mutex;
use serde::Serialize;
use std::fs;
use std::path::PathBuf;
use std::sync::Arc;
use tauri::{AppHandle, Manager, State, WebviewUrl, WebviewWindowBuilder};

#[cfg(windows)]
use crate::capture::{list_displays, monitor_bounds, monitor_by_id, ActiveCapture};
#[cfg(windows)]
use crate::input::{qpc_now, HookSession};

pub struct AppState {
    pub projects_dir: PathBuf,
    #[cfg(windows)]
    pub session: Mutex<Option<RecordingSession>>,
}

#[cfg(windows)]
pub struct RecordingSession {
    pub project_id: String,
    pub project_path: PathBuf,
    pub capture: ActiveCapture,
    pub hooks: Option<HookSession>,
    pub started_wall: std::time::Instant,
    pub paused_accum: std::time::Duration,
    pub pause_started: Option<std::time::Instant>,
    pub display_id: String,
    pub width: u32,
    pub height: u32,
    pub fps: u32,
    pub aspect: String,
    pub origin_qpc: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StopResult {
    pub project: ProjectV1,
    pub events: Vec<serde_json::Value>,
    pub video_path: String,
}

#[tauri::command]
pub fn get_projects_dir(state: State<'_, Arc<AppState>>) -> String {
    state.projects_dir.to_string_lossy().into_owned()
}

#[tauri::command]
pub fn list_displays_cmd() -> Result<Vec<DisplayInfoDto>, String> {
    #[cfg(windows)]
    {
        let list = list_displays()?;
        Ok(list
            .into_iter()
            .map(|d| DisplayInfoDto {
                id: d.id,
                name: d.name,
                width: d.width,
                height: d.height,
                is_primary: d.is_primary,
                thumbnail_png_base64: d.thumbnail_png_base64,
            })
            .collect())
    }
    #[cfg(not(windows))]
    {
        Err("capture only supported on Windows".into())
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayInfoDto {
    pub id: String,
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub is_primary: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub thumbnail_png_base64: Option<String>,
}

#[tauri::command]
pub fn start_recording(
    state: State<'_, Arc<AppState>>,
    display_id: String,
    fps: u32,
    project_id: String,
    aspect: Option<String>,
) -> Result<serde_json::Value, String> {
    #[cfg(windows)]
    {
        validate_id(&project_id)?;
        ensure_projects_dir(&state.projects_dir)?;
        let mut guard = state.session.lock();
        if guard.is_some() {
            return Err("already recording".into());
        }
        let monitor = monitor_by_id(&display_id)?;
        let width = monitor.width().map_err(|e| e.to_string())?;
        let height = monitor.height().map_err(|e| e.to_string())?;
        let bounds = monitor_bounds(&monitor)?;
        let dir = project_dir(&state.projects_dir, &project_id)?;
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let video_path = dir.join("screen.mp4");
        let jsonl_path = dir.join("events.jsonl");
        let _ = fs::remove_file(&jsonl_path);

        let origin_qpc = qpc_now();
        let capture = ActiveCapture::start(monitor, video_path)?;
        // Prefer first-frame QPC when available; start hooks with recording origin for now
        let hooks = HookSession::start(origin_qpc, bounds, jsonl_path)?;

        let project = new_project(
            project_id.clone(),
            format!("Recording {}", chrono::Local::now().format("%Y-%m-%d %H:%M")),
            SourceInfo {
                width,
                height,
                fps: fps.max(1),
                display_id: display_id.clone(),
            },
            aspect.unwrap_or_else(|| "16:9".into()),
        );
        save_project(&dir, &project)?;

        *guard = Some(RecordingSession {
            project_id,
            project_path: dir.clone(),
            capture,
            hooks: Some(hooks),
            started_wall: std::time::Instant::now(),
            paused_accum: std::time::Duration::ZERO,
            pause_started: None,
            display_id,
            width,
            height,
            fps: fps.max(1),
            aspect: project.aspect.clone(),
            origin_qpc,
        });

        Ok(serde_json::json!({ "projectPath": dir.to_string_lossy() }))
    }
    #[cfg(not(windows))]
    {
        let _ = (state, display_id, fps, project_id, aspect);
        Err("Windows only".into())
    }
}

#[tauri::command]
pub fn pause_recording(state: State<'_, Arc<AppState>>) -> Result<(), String> {
    #[cfg(windows)]
    {
        let mut guard = state.session.lock();
        let sess = guard.as_mut().ok_or("not recording")?;
        sess.capture.set_paused(true);
        sess.pause_started = Some(std::time::Instant::now());
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = state;
        Err("Windows only".into())
    }
}

#[tauri::command]
pub fn resume_recording(state: State<'_, Arc<AppState>>) -> Result<(), String> {
    #[cfg(windows)]
    {
        let mut guard = state.session.lock();
        let sess = guard.as_mut().ok_or("not recording")?;
        if let Some(p) = sess.pause_started.take() {
            sess.paused_accum += p.elapsed();
        }
        sess.capture.set_paused(false);
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = state;
        Err("Windows only".into())
    }
}

#[tauri::command]
pub fn stop_recording(state: State<'_, Arc<AppState>>) -> Result<StopResult, String> {
    #[cfg(windows)]
    {
        let mut guard = state.session.lock();
        let sess = guard.take().ok_or("not recording")?;
        let events = if let Some(hooks) = sess.hooks {
            hooks.stop()?
        } else {
            vec![]
        };
        // If first frame QPC available, events are already relative to recording start —
        // optional rebasis skipped for MVP (sub-frame offset).
        let _ = sess.capture.first_frame_qpc.lock().clone();
        sess.capture.stop()?;

        let mut elapsed = sess.started_wall.elapsed();
        if let Some(p) = sess.pause_started {
            elapsed = elapsed.saturating_sub(p.elapsed());
        }
        elapsed = elapsed.saturating_sub(sess.paused_accum);

        let mut project = load_project(&sess.project_path)?;
        project.duration_ms = elapsed.as_millis() as u64;
        save_project(&sess.project_path, &project)?;

        // Finalize events.json
        let events_json = serde_json::json!({
            "version": 1,
            "startedAtQpc": sess.origin_qpc,
            "events": events,
        });
        fs::write(
            sess.project_path.join("events.json"),
            serde_json::to_string_pretty(&events_json).map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string())?;

        let video = sess.project_path.join("screen.mp4");
        let video_path = format!("asset://localhost/{}", video.to_string_lossy().replace('\\', "/"));

        let event_values: Vec<serde_json::Value> = events
            .iter()
            .filter_map(|e| serde_json::to_value(e).ok())
            .collect();

        Ok(StopResult {
            project,
            events: event_values,
            video_path,
        })
    }
    #[cfg(not(windows))]
    {
        let _ = state;
        Err("Windows only".into())
    }
}

#[tauri::command]
pub fn load_project_cmd(
    state: State<'_, Arc<AppState>>,
    id: String,
) -> Result<serde_json::Value, String> {
    validate_id(&id)?;
    let dir = project_dir(&state.projects_dir, &id)?;
    let project = load_project(&dir)?;
    let events_path = dir.join("events.json");
    let events = if events_path.exists() {
        let v: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(events_path).map_err(|e| e.to_string())?)
                .map_err(|e| e.to_string())?;
        v.get("events").cloned().unwrap_or(serde_json::json!([]))
    } else {
        serde_json::json!([])
    };
    let video = dir.join("screen.mp4");
    let video_url = format!("asset://localhost/{}", video.to_string_lossy().replace('\\', "/"));
    Ok(serde_json::json!({
        "project": project,
        "events": events,
        "videoUrl": video_url,
    }))
}

#[tauri::command]
pub fn save_project_cmd(
    state: State<'_, Arc<AppState>>,
    project: ProjectV1,
) -> Result<(), String> {
    validate_id(&project.id)?;
    let dir = project_dir(&state.projects_dir, &project.id)?;
    save_project(&dir, &project)
}

#[tauri::command]
pub fn write_export_file(
    state: State<'_, Arc<AppState>>,
    path: String,
    data: Vec<u8>,
) -> Result<(), String> {
    // Only allow writing under projects dir; path is filename or relative
    let candidate = if PathBuf::from(&path).is_absolute() {
        PathBuf::from(&path)
    } else {
        state.projects_dir.join(&path)
    };
    let path = canonicalize_under(&state.projects_dir, &candidate)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(&path, data).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn exclude_from_capture(window_label: String, app: AppHandle) -> Result<(), String> {
    #[cfg(windows)]
    {
        use windows::Win32::UI::WindowsAndMessaging::{
            SetWindowDisplayAffinity, WDA_EXCLUDEFROMCAPTURE,
        };
        let win = app
            .get_webview_window(&window_label)
            .ok_or("window not found")?;
        let hwnd = win.hwnd().map_err(|e| e.to_string())?;
        unsafe {
            SetWindowDisplayAffinity(
                windows::Win32::Foundation::HWND(hwnd.0 as *mut _),
                WDA_EXCLUDEFROMCAPTURE,
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = (window_label, app);
        Ok(())
    }
}

#[tauri::command]
pub fn open_editor_window(app: AppHandle, project_id: String) -> Result<(), String> {
    validate_id(&project_id)?;
    if let Some(w) = app.get_webview_window("editor") {
        let _ = w.set_focus();
        return Ok(());
    }
    let url = WebviewUrl::App(format!("index.html?window=editor&project={project_id}").into());
    WebviewWindowBuilder::new(&app, "editor", url)
        .title("RecZoom Editor")
        .inner_size(1280.0, 800.0)
        .build()
        .map_err(|e| e.to_string())?;
    Ok(())
}
