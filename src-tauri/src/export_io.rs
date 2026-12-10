//! Streaming export file I/O — raw binary IPC chunks with seek/write.

use crate::commands::AppState;
use parking_lot::Mutex;
use std::collections::HashMap;
use std::fs::{self, File, OpenOptions};
use std::io::{Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Arc;
use tauri::ipc::{InvokeBody, Request};
use tauri::State;

pub struct ExportHandle {
    pub path: PathBuf,
    pub file: File,
}

pub struct ExportHandleStore {
    pub handles: Mutex<HashMap<u32, ExportHandle>>,
    pub next_id: AtomicU32,
}

impl Default for ExportHandleStore {
    fn default() -> Self {
        Self {
            handles: Mutex::new(HashMap::new()),
            next_id: AtomicU32::new(1),
        }
    }
}

/// Resolve an export destination path chosen by the user (Save dialog) or a
/// relative name under the projects directory.
pub fn resolve_export_path(projects_dir: &Path, path: &str) -> Result<PathBuf, String> {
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
        return Err("relative export path must be a filename".into());
    }
    crate::project::store::canonicalize_under(projects_dir, &projects_dir.join(path))
}

#[tauri::command]
pub fn begin_export_file(
    state: State<'_, Arc<AppState>>,
    path: String,
) -> Result<u32, String> {
    let path = resolve_export_path(&state.projects_dir, &path)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let file = OpenOptions::new()
        .create(true)
        .write(true)
        .truncate(true)
        .open(&path)
        .map_err(|e| e.to_string())?;
    let id = state.export_io.next_id.fetch_add(1, Ordering::Relaxed);
    state
        .export_io
        .handles
        .lock()
        .insert(id, ExportHandle { path, file });
    Ok(id)
}

#[tauri::command]
pub fn write_export_chunk(
    state: State<'_, Arc<AppState>>,
    request: Request<'_>,
) -> Result<(), String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("write_export_chunk expects a raw body".into());
    };
    let headers = request.headers();
    let handle: u32 = headers
        .get("x-handle")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.parse().ok())
        .ok_or("missing x-handle header")?;
    let offset: u64 = headers
        .get("x-offset")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.parse().ok())
        .ok_or("missing x-offset header")?;

    let mut guard = state.export_io.handles.lock();
    let h = guard
        .get_mut(&handle)
        .ok_or_else(|| format!("unknown export handle {handle}"))?;
    h.file
        .seek(SeekFrom::Start(offset))
        .map_err(|e| e.to_string())?;
    h.file.write_all(bytes).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn finish_export_file(
    state: State<'_, Arc<AppState>>,
    handle: u32,
) -> Result<(), String> {
    let mut guard = state.export_io.handles.lock();
    let mut h = guard
        .remove(&handle)
        .ok_or_else(|| format!("unknown export handle {handle}"))?;
    h.file.flush().map_err(|e| e.to_string())?;
    h.file.sync_all().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn abort_export_file(
    state: State<'_, Arc<AppState>>,
    handle: u32,
) -> Result<(), String> {
    let mut guard = state.export_io.handles.lock();
    let Some(h) = guard.remove(&handle) else {
        return Ok(());
    };
    drop(h.file);
    let _ = fs::remove_file(&h.path);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::env;

    #[test]
    fn resolve_rejects_path_escape() {
        let root = env::temp_dir().join("reczoom-export-test-root");
        let _ = fs::create_dir_all(&root);
        assert!(resolve_export_path(&root, "../x.mp4").is_err());
        assert!(resolve_export_path(&root, "a/b.mp4").is_err());
        assert!(resolve_export_path(&root, "ok.mp4").is_ok());
    }

    #[test]
    fn resolve_absolute_requires_mp4() {
        let root = env::temp_dir().join("reczoom-export-test-root");
        let _ = fs::create_dir_all(&root);
        let bad = root.join("clip.mov");
        assert!(resolve_export_path(&root, bad.to_str().unwrap()).is_err());
        let good = root.join("clip.mp4");
        assert!(resolve_export_path(&root, good.to_str().unwrap()).is_ok());
    }
}

/// Legacy write used by browser/dev fallbacks — still accepts JSON Vec\<u8\>.
#[tauri::command]
pub fn write_export_file(
    state: State<'_, Arc<AppState>>,
    path: String,
    data: Vec<u8>,
    append: Option<bool>,
) -> Result<(), String> {
    let path = resolve_export_path(&state.projects_dir, &path)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let append = append.unwrap_or(false);
    let mut file = OpenOptions::new()
        .create(true)
        .write(true)
        .append(append)
        .truncate(!append)
        .open(&path)
        .map_err(|e| e.to_string())?;
    file.write_all(&data).map_err(|e| e.to_string())?;
    file.flush().map_err(|e| e.to_string())
}
