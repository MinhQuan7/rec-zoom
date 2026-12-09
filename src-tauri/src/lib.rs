mod capture;
mod commands;
mod icon;
mod input;
mod project;

use commands::AppState;
use project::store::{ensure_projects_dir, projects_root};
use std::sync::Arc;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            let app_data = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("rec-zoom"));
            let root = projects_root(&app_data);
            ensure_projects_dir(&root).ok();
            #[cfg(windows)]
            let state = Arc::new(AppState {
                projects_dir: root,
                session: parking_lot::Mutex::new(None),
                live_preview: parking_lot::Mutex::new(None),
            });
            #[cfg(not(windows))]
            let state = Arc::new(AppState {
                projects_dir: root,
            });
            app.manage(state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_projects_dir,
            commands::list_displays_cmd,
            commands::highlight_display_cmd,
            commands::start_live_preview,
            commands::stop_live_preview,
            commands::start_recording,
            commands::pause_recording,
            commands::resume_recording,
            commands::stop_recording,
            commands::load_project_cmd,
            commands::save_project_cmd,
            commands::write_export_file,
            commands::exclude_from_capture,
            commands::set_capture_exclusion,
            commands::open_editor_window,
        ])
        .run(tauri::generate_context!())
        .expect("error while running RecZoom");
}
