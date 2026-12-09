#![cfg(windows)]

use crate::input::clock::qpc_now;
use parking_lot::Mutex;
use serde::Serialize;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;
use windows_capture::capture::{Context, GraphicsCaptureApiHandler};
use windows_capture::encoder::{
    AudioSettingsBuilder, ContainerSettingsBuilder, VideoEncoder, VideoSettingsBuilder,
};
use windows_capture::frame::Frame;
use windows_capture::graphics_capture_api::InternalCaptureControl;
use windows_capture::monitor::Monitor;
use windows_capture::settings::{
    ColorFormat, CursorCaptureSettings, DirtyRegionSettings, DrawBorderSettings,
    MinimumUpdateIntervalSettings, SecondaryWindowSettings, Settings,
};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayInfo {
    pub id: String,
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub is_primary: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub thumbnail_png_base64: Option<String>,
}

pub fn list_displays() -> Result<Vec<DisplayInfo>, String> {
    let monitors = Monitor::enumerate().map_err(|e| e.to_string())?;
    let primary = Monitor::primary().ok();
    let mut out = Vec::new();
    for (i, m) in monitors.iter().enumerate() {
        let width = m.width().unwrap_or(0);
        let height = m.height().unwrap_or(0);
        let name = m
            .name()
            .or_else(|_| m.device_name())
            .unwrap_or_else(|_| format!("Display {}", i + 1));
        let is_primary = primary
            .as_ref()
            .map(|p| p.as_raw_hmonitor() == m.as_raw_hmonitor())
            .unwrap_or(i == 0);
        let id = format!("monitor-{}", i + 1);
        out.push(DisplayInfo {
            id,
            name,
            width,
            height,
            is_primary,
            thumbnail_png_base64: None, // ponytail: thumbnails when needed
        });
    }
    Ok(out)
}

pub fn monitor_by_id(id: &str) -> Result<Monitor, String> {
    let idx = id
        .strip_prefix("monitor-")
        .and_then(|s| s.parse::<usize>().ok())
        .ok_or_else(|| format!("bad display id {id}"))?;
    Monitor::from_index(idx).map_err(|e| e.to_string())
}

/// Approximate screen bounds for a monitor using Win32 MONITORINFO.
pub fn monitor_bounds(monitor: &Monitor) -> Result<(i32, i32, i32, i32), String> {
    use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, HMONITOR, MONITORINFO};
    unsafe {
        let mut info = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        let h = HMONITOR(monitor.as_raw_hmonitor());
        if !GetMonitorInfoW(h, &mut info).as_bool() {
            return Err("GetMonitorInfoW failed".into());
        }
        let r = info.rcMonitor;
        Ok((r.left, r.top, r.right - r.left, r.bottom - r.top))
    }
}

pub struct CaptureFlags {
    pub path: PathBuf,
    pub width: u32,
    pub height: u32,
    pub paused: Arc<AtomicBool>,
    pub first_frame_qpc: Arc<Mutex<Option<i64>>>,
    pub frame_count: Arc<Mutex<u64>>,
}

struct CaptureHandler {
    encoder: Option<VideoEncoder>,
    paused: Arc<AtomicBool>,
    first_frame_qpc: Arc<Mutex<Option<i64>>>,
    frame_count: Arc<Mutex<u64>>,
    stop_requested: Arc<AtomicBool>,
}

impl GraphicsCaptureApiHandler for CaptureHandler {
    type Flags = CaptureFlags;
    type Error = Box<dyn std::error::Error + Send + Sync>;

    fn new(ctx: Context<Self::Flags>) -> Result<Self, Self::Error> {
        let encoder = VideoEncoder::new(
            VideoSettingsBuilder::new(ctx.flags.width, ctx.flags.height),
            AudioSettingsBuilder::default().disabled(true),
            ContainerSettingsBuilder::default(),
            ctx.flags.path.clone(),
        )?;
        Ok(Self {
            encoder: Some(encoder),
            paused: ctx.flags.paused,
            first_frame_qpc: ctx.flags.first_frame_qpc,
            frame_count: ctx.flags.frame_count,
            stop_requested: Arc::new(AtomicBool::new(false)),
        })
    }

    fn on_frame_arrived(
        &mut self,
        frame: &mut Frame,
        capture_control: InternalCaptureControl,
    ) -> Result<(), Self::Error> {
        if self.stop_requested.load(Ordering::SeqCst) {
            if let Some(enc) = self.encoder.take() {
                enc.finish()?;
            }
            capture_control.stop();
            return Ok(());
        }
        {
            let mut first = self.first_frame_qpc.lock();
            if first.is_none() {
                *first = Some(qpc_now());
            }
        }
        if self.paused.load(Ordering::SeqCst) {
            return Ok(());
        }
        if let Some(enc) = self.encoder.as_mut() {
            enc.send_frame(frame)?;
            *self.frame_count.lock() += 1;
        }
        Ok(())
    }

    fn on_closed(&mut self) -> Result<(), Self::Error> {
        if let Some(enc) = self.encoder.take() {
            let _ = enc.finish();
        }
        Ok(())
    }
}

pub struct ActiveCapture {
    control: windows_capture::capture::CaptureControl<CaptureHandler, Box<dyn std::error::Error + Send + Sync>>,
    pub paused: Arc<AtomicBool>,
    pub first_frame_qpc: Arc<Mutex<Option<i64>>>,
    pub frame_count: Arc<Mutex<u64>>,
    stop_flag: Arc<AtomicBool>,
}

impl ActiveCapture {
    pub fn start(monitor: Monitor, output: PathBuf) -> Result<Self, String> {
        let width = monitor.width().map_err(|e| e.to_string())?;
        let height = monitor.height().map_err(|e| e.to_string())?;
        let paused = Arc::new(AtomicBool::new(false));
        let first_frame_qpc = Arc::new(Mutex::new(None));
        let frame_count = Arc::new(Mutex::new(0u64));
        let stop_flag = Arc::new(AtomicBool::new(false));

        let flags = CaptureFlags {
            path: output,
            width,
            height,
            paused: paused.clone(),
            first_frame_qpc: first_frame_qpc.clone(),
            frame_count: frame_count.clone(),
        };

        let settings = Settings::new(
            monitor,
            CursorCaptureSettings::WithoutCursor,
            DrawBorderSettings::Default,
            SecondaryWindowSettings::Default,
            MinimumUpdateIntervalSettings::Default,
            DirtyRegionSettings::Default,
            ColorFormat::Rgba8,
            flags,
        );

        let control = CaptureHandler::start_free_threaded(settings).map_err(|e| e.to_string())?;

        // Patch stop_flag into handler — start_free_threaded already constructed handler.
        // We stop via control.stop(); stop_flag kept for future.
        let _ = stop_flag;

        Ok(Self {
            control,
            paused,
            first_frame_qpc,
            frame_count,
            stop_flag: Arc::new(AtomicBool::new(false)),
        })
    }

    pub fn set_paused(&self, paused: bool) {
        self.paused.store(paused, Ordering::SeqCst);
    }

    pub fn stop(self) -> Result<(), String> {
        self.control.stop().map_err(|e| e.to_string())?;
        // Ensure encoder finalize by joining
        std::thread::sleep(Duration::from_millis(100));
        Ok(())
    }
}
