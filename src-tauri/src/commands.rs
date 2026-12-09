use crate::project::schema::{new_project, ProjectV1, SourceInfo};
use crate::project::store::{
    canonicalize_under, ensure_projects_dir, load_project, project_dir, save_project, validate_id,
};
use parking_lot::Mutex;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Manager, State, WebviewUrl, WebviewWindowBuilder};

fn wait_for_stable_file(path: &Path, timeout_ms: u64) -> Result<(), String> {
    let steps = (timeout_ms / 100).max(1);
    let mut last_len = 0u64;
    let mut stable = 0u32;
    for _ in 0..steps {
        if path.exists() {
            let len = fs::metadata(path).map(|m| m.len()).unwrap_or(0);
            if len > 1024 && len == last_len {
                stable += 1;
                if stable >= 3 {
                    return Ok(());
                }
            } else {
                stable = 0;
                last_len = len;
            }
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    if path.exists() {
        let len = fs::metadata(path).map(|m| m.len()).unwrap_or(0);
        if len > 0 {
            return Ok(());
        }
    }
    Err(format!(
        "recording file not ready: {}",
        path.to_string_lossy()
    ))
}

#[cfg(windows)]
use crate::capture::{
    highlight_display, list_displays, monitor_bounds, monitor_by_id, restart_preview, stop_preview,
    ActiveCapture, LivePreviewSession, RecordingBorder,
};
#[cfg(windows)]
use crate::input::{clock::qpc_to_seconds, qpc_freq, qpc_now, HookSession};

pub struct AppState {
    pub projects_dir: PathBuf,
    #[cfg(windows)]
    pub session: Mutex<Option<RecordingSession>>,
    #[cfg(windows)]
    pub live_preview: Mutex<Option<LivePreviewSession>>,
}

#[cfg(windows)]
pub struct RecordingSession {
    pub project_id: String,
    pub project_path: PathBuf,
    pub capture: ActiveCapture,
    pub border: RecordingBorder,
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
                x: d.x,
                y: d.y,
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

#[tauri::command]
pub fn highlight_display_cmd(display_id: String) -> Result<(), String> {
    #[cfg(windows)]
    {
        highlight_display(&display_id)
    }
    #[cfg(not(windows))]
    {
        let _ = display_id;
        Err("highlight only supported on Windows".into())
    }
}

/// Start (or restart) a live WGC preview for the selected display.
/// Excludes the RecZoom window from capture so preview isn't a recursive mirror blur.
#[tauri::command]
pub fn start_live_preview(
    state: State<'_, Arc<AppState>>,
    app: AppHandle,
    display_id: String,
) -> Result<(), String> {
    #[cfg(windows)]
    {
        if state.session.lock().is_some() {
            return Ok(()); // never compete with an active recording session
        }
        // Hide this app from the feed — otherwise preview mirrors itself (looks blurred).
        let _ = set_app_capture_exclusion(&app, true);
        restart_preview(&state.live_preview, app, display_id)
    }
    #[cfg(not(windows))]
    {
        let _ = (state, app, display_id);
        Err("live preview only supported on Windows".into())
    }
}

#[tauri::command]
pub fn stop_live_preview(state: State<'_, Arc<AppState>>, app: AppHandle) -> Result<(), String> {
    #[cfg(windows)]
    {
        stop_preview(&state.live_preview);
        // Restore capture affinity unless a recording session still needs exclusion.
        if state.session.lock().is_none() {
            let _ = set_app_capture_exclusion(&app, false);
        }
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = (state, app);
        Ok(())
    }
}

#[cfg(windows)]
fn set_app_capture_exclusion(app: &AppHandle, exclude: bool) -> Result<(), String> {
    use windows::Win32::UI::WindowsAndMessaging::{
        SetWindowDisplayAffinity, WDA_EXCLUDEFROMCAPTURE, WDA_NONE,
    };
    let win = app
        .get_webview_window("main")
        .or_else(|| app.get_webview_window("recorder"))
        .ok_or("window not found")?;
    let hwnd = win.hwnd().map_err(|e| e.to_string())?;
    let affinity = if exclude {
        WDA_EXCLUDEFROMCAPTURE
    } else {
        WDA_NONE
    };
    unsafe {
        SetWindowDisplayAffinity(
            windows::Win32::Foundation::HWND(hwnd.0 as *mut _),
            affinity,
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayInfoDto {
    pub id: String,
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub x: i32,
    pub y: i32,
    pub is_primary: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub thumbnail_png_base64: Option<String>,
}

#[tauri::command]
pub fn start_recording(
    state: State<'_, Arc<AppState>>,
    app: AppHandle,
    display_id: String,
    fps: u32,
    project_id: String,
    aspect: Option<String>,
) -> Result<serde_json::Value, String> {
    #[cfg(windows)]
    {
        validate_id(&project_id)?;
        ensure_projects_dir(&state.projects_dir)?;
        // Release WGC preview before opening the recording capture session.
        stop_preview(&state.live_preview);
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

        let border = RecordingBorder::start(bounds);
        crate::icon::set_recording_window_icon(&app, true);

        *guard = Some(RecordingSession {
            project_id,
            project_path: dir.clone(),
            capture,
            border,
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
        let _ = (state, app, display_id, fps, project_id, aspect);
        Err("Windows only".into())
    }
}

#[tauri::command]
pub fn pause_recording(state: State<'_, Arc<AppState>>, app: AppHandle) -> Result<(), String> {
    #[cfg(windows)]
    {
        let mut guard = state.session.lock();
        let sess = guard.as_mut().ok_or("not recording")?;
        sess.capture.set_paused(true);
        sess.border.set_paused(true);
        sess.pause_started = Some(std::time::Instant::now());
        crate::icon::set_recording_window_icon(&app, false);
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = (state, app);
        Err("Windows only".into())
    }
}

#[tauri::command]
pub fn resume_recording(state: State<'_, Arc<AppState>>, app: AppHandle) -> Result<(), String> {
    #[cfg(windows)]
    {
        let mut guard = state.session.lock();
        let sess = guard.as_mut().ok_or("not recording")?;
        if let Some(p) = sess.pause_started.take() {
            sess.paused_accum += p.elapsed();
        }
        sess.capture.set_paused(false);
        sess.border.set_paused(false);
        crate::icon::set_recording_window_icon(&app, true);
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = (state, app);
        Err("Windows only".into())
    }
}

#[tauri::command]
pub fn stop_recording(
    state: State<'_, Arc<AppState>>,
    app: AppHandle,
) -> Result<StopResult, String> {
    #[cfg(windows)]
    {
        let mut guard = state.session.lock();
        let mut sess = guard.take().ok_or("not recording")?;
        sess.border.stop();
        crate::icon::set_recording_window_icon(&app, false);
        let mut events = if let Some(hooks) = sess.hooks {
            hooks.stop()?
        } else {
            vec![]
        };
        // Hooks count from `origin_qpc` (before capture/encoder spin-up); the MP4 counts
        // from the first encoded frame. Rebase or the cursor trails the picture.
        let freq = qpc_freq();
        let first_encoded = *sess.capture.first_encoded_ts.lock();
        let first_arrival = *sess.capture.first_frame_qpc.lock();
        let origin_sec = qpc_to_seconds(sess.origin_qpc, freq);
        let mut offset = first_encoded
            .map(|ts| ts as f64 / 10_000_000.0 - origin_sec)
            .filter(|o| o.is_finite() && (-1.0..30.0).contains(o));
        if offset.is_none() {
            offset = first_arrival.map(|q| qpc_to_seconds(q - sess.origin_qpc, freq));
        }
        let video_offset_sec = offset.unwrap_or(0.0);
        if video_offset_sec != 0.0 {
            for e in events.iter_mut() {
                e.shift_time(-video_offset_sec);
            }
        }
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
            "videoOffsetSec": video_offset_sec,
            "events": events,
        });
        fs::write(
            sess.project_path.join("events.json"),
            serde_json::to_string_pretty(&events_json).map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string())?;

        let video = sess.project_path.join("screen.mp4");
        wait_for_stable_file(&video, 8_000)?;
        // Return absolute filesystem path — frontend uses convertFileSrc().
        let video_path = video.to_string_lossy().into_owned();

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
        let _ = (state, app);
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
    Ok(serde_json::json!({
        "project": project,
        "events": events,
        "videoPath": video.to_string_lossy(),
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

/// Resolve an export destination path chosen by the user (Save dialog) or a
/// relative name under the projects directory.
///
/// Absolute paths are allowed only when they look like a concrete file the user
/// picked (`.mp4`, no `..` / NUL). Relative paths stay sandboxed under projects.
fn resolve_export_path(projects_dir: &Path, path: &str) -> Result<PathBuf, String> {
    if path.is_empty() || path.contains('\0') {
        return Err("invalid export path".into());
    }
    let candidate = PathBuf::from(path);
    if candidate.is_absolute() {
        let file_name = candidate
            .file_name()
            .and_then(|n| n.to_str())
            .ok_or("invalid export filename")?;
        if file_name.contains("..") || !file_name.to_ascii_lowercase().ends_with(".mp4") {
            return Err("export path must be an .mp4 file".into());
        }
        let parent = candidate.parent().ok_or("invalid export path")?;
        if !parent.exists() {
            return Err("export folder does not exist".into());
        }
        let parent = fs::canonicalize(parent).map_err(|e| e.to_string())?;
        return Ok(parent.join(file_name));
    }
    if path.contains("..") || path.contains('/') || path.contains('\\') {
        // Relative destinations must be a single filename under projects dir.
        return Err("relative export path must be a filename".into());
    }
    canonicalize_under(projects_dir, &projects_dir.join(path))
}

#[tauri::command]
pub fn write_export_file(
    state: State<'_, Arc<AppState>>,
    path: String,
    data: Vec<u8>,
) -> Result<(), String> {
    let path = resolve_export_path(&state.projects_dir, &path)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(&path, data).map_err(|e| e.to_string())
}

/// Toggle capture exclusion for the recorder control window.
///
/// `exclude=true` → `WDA_EXCLUDEFROMCAPTURE` (stay on desktop, omit from WGC).
/// `exclude=false` → `WDA_NONE` (restore normal compositing).
///
/// Apply only while recording — leaving affinity on from mount can make the
/// window vanish from the physical display on some Win11/DWM paths once WGC starts.
#[tauri::command]
pub fn set_capture_exclusion(
    window_label: String,
    exclude: bool,
    app: AppHandle,
) -> Result<(), String> {
    #[cfg(windows)]
    {
        use windows::Win32::UI::WindowsAndMessaging::{
            SetWindowDisplayAffinity, WDA_EXCLUDEFROMCAPTURE, WDA_NONE,
        };
        let win = app
            .get_webview_window(&window_label)
            .or_else(|| app.get_webview_window("main"))
            .or_else(|| app.get_webview_window("recorder"))
            .ok_or("window not found")?;
        let hwnd = win.hwnd().map_err(|e| e.to_string())?;
        let affinity = if exclude {
            WDA_EXCLUDEFROMCAPTURE
        } else {
            WDA_NONE
        };
        unsafe {
            SetWindowDisplayAffinity(
                windows::Win32::Foundation::HWND(hwnd.0 as *mut _),
                affinity,
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = (window_label, exclude, app);
        Ok(())
    }
}

/// Backward-compatible alias used by older frontend builds.
#[tauri::command]
pub fn exclude_from_capture(window_label: String, app: AppHandle) -> Result<(), String> {
    set_capture_exclusion(window_label, true, app)
}

#[tauri::command]
pub fn open_editor_window(app: AppHandle, project_id: String) -> Result<(), String> {
    validate_id(&project_id)?;
    // Prefer reusing the main window (avoids blank second webview).
    if let Some(main) = app
        .get_webview_window("main")
        .or_else(|| app.get_webview_window("recorder"))
    {
        // Frontend applyDefaultWindowLayout("editor") sets the harmonious size.
        let _ = main.set_title("RecZoom Editor");
        let _ = main.set_resizable(true);
        let _ = main.set_always_on_top(false);
        let _ = main.set_focus();
        return Ok(());
    }
    let url = WebviewUrl::App(format!("/?window=editor&project={project_id}").into());
    WebviewWindowBuilder::new(&app, "editor", url)
        .title("RecZoom Editor")
        .inner_size(1200.0, 760.0)
        .min_inner_size(720.0, 520.0)
        .resizable(true)
        .build()
        .map_err(|e| e.to_string())?;
    Ok(())
}
