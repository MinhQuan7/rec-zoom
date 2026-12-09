#![cfg(windows)]

//! Live display preview for the capture-source picker.
//! Persistent WGC session → downscaled JPEG frames emitted to the UI (~8 fps).

use crate::capture::windows::monitor_by_id;
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use image::{imageops::FilterType, ImageBuffer, Rgba};
use parking_lot::Mutex;
use serde::Serialize;
use std::io::Cursor;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use windows_capture::capture::{Context, GraphicsCaptureApiHandler};
use windows_capture::frame::Frame;
use windows_capture::graphics_capture_api::InternalCaptureControl;
use windows_capture::settings::{
    ColorFormat, CursorCaptureSettings, DirtyRegionSettings, DrawBorderSettings,
    MinimumUpdateIntervalSettings, SecondaryWindowSettings, Settings,
};

const PREVIEW_MAX_WIDTH: u32 = 960;
const PREVIEW_INTERVAL: Duration = Duration::from_millis(100); // ~10 fps
const PREVIEW_JPEG_QUALITY: u8 = 88;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LivePreviewFrame {
    pub display_id: String,
    pub jpeg_base64: String,
    pub width: u32,
    pub height: u32,
}

pub struct LivePreviewSession {
    stop: Arc<AtomicBool>,
    /// Kept so Drop / stop() can tear down the WGC thread.
    control: Option<
        windows_capture::capture::CaptureControl<
            PreviewHandler,
            Box<dyn std::error::Error + Send + Sync>,
        >,
    >,
}

impl LivePreviewSession {
    pub fn start(app: AppHandle, display_id: String) -> Result<Self, String> {
        let monitor = monitor_by_id(&display_id)?;
        let stop = Arc::new(AtomicBool::new(false));
        let flags = PreviewFlags {
            app,
            display_id,
            stop: stop.clone(),
            max_width: PREVIEW_MAX_WIDTH,
        };

        let settings = Settings::new(
            monitor,
            CursorCaptureSettings::WithoutCursor,
            DrawBorderSettings::WithoutBorder,
            SecondaryWindowSettings::Default,
            MinimumUpdateIntervalSettings::Custom(PREVIEW_INTERVAL),
            DirtyRegionSettings::Default,
            ColorFormat::Bgra8,
            flags,
        );

        let control = PreviewHandler::start_free_threaded(settings).map_err(|e| e.to_string())?;
        Ok(Self {
            stop,
            control: Some(control),
        })
    }

    pub fn stop(mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(control) = self.control.take() {
            let _ = control.stop();
        }
    }
}

impl Drop for LivePreviewSession {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(control) = self.control.take() {
            let _ = control.stop();
        }
    }
}

/// Replace the active preview session (stop previous first).
pub fn restart_preview(
    slot: &Mutex<Option<LivePreviewSession>>,
    app: AppHandle,
    display_id: String,
) -> Result<(), String> {
    stop_preview(slot);
    let session = LivePreviewSession::start(app, display_id)?;
    *slot.lock() = Some(session);
    Ok(())
}

pub fn stop_preview(slot: &Mutex<Option<LivePreviewSession>>) {
    if let Some(session) = slot.lock().take() {
        session.stop();
    }
}

pub struct PreviewFlags {
    app: AppHandle,
    display_id: String,
    stop: Arc<AtomicBool>,
    max_width: u32,
}

pub struct PreviewHandler {
    app: AppHandle,
    display_id: String,
    stop: Arc<AtomicBool>,
    max_width: u32,
    last_emit: Instant,
}

impl GraphicsCaptureApiHandler for PreviewHandler {
    type Flags = PreviewFlags;
    type Error = Box<dyn std::error::Error + Send + Sync>;

    fn new(ctx: Context<Self::Flags>) -> Result<Self, Self::Error> {
        Ok(Self {
            app: ctx.flags.app,
            display_id: ctx.flags.display_id,
            stop: ctx.flags.stop,
            max_width: ctx.flags.max_width,
            last_emit: Instant::now() - PREVIEW_INTERVAL,
        })
    }

    fn on_frame_arrived(
        &mut self,
        frame: &mut Frame,
        capture_control: InternalCaptureControl,
    ) -> Result<(), Self::Error> {
        if self.stop.load(Ordering::SeqCst) {
            capture_control.stop();
            return Ok(());
        }

        let now = Instant::now();
        if now.duration_since(self.last_emit) < PREVIEW_INTERVAL {
            return Ok(());
        }
        self.last_emit = now;

        let width = frame.width();
        let height = frame.height();
        if width < 2 || height < 2 {
            return Ok(());
        }

        let mut scratch = Vec::new();
        let mut frame_buf = frame.buffer()?;
        let bgra = frame_buf.as_nopadding_buffer(&mut scratch).to_vec();
        if let Some((jpeg, dw, dh)) = bgra_to_jpeg(&bgra, width, height, self.max_width) {
            let payload = LivePreviewFrame {
                display_id: self.display_id.clone(),
                jpeg_base64: B64.encode(jpeg),
                width: dw,
                height: dh,
            };
            let _ = self.app.emit("live-preview-frame", payload);
        }

        if self.stop.load(Ordering::SeqCst) {
            capture_control.stop();
        }
        Ok(())
    }

    fn on_closed(&mut self) -> Result<(), Self::Error> {
        Ok(())
    }
}

fn bgra_to_jpeg(bgra: &[u8], width: u32, height: u32, max_width: u32) -> Option<(Vec<u8>, u32, u32)> {
    let expected = (width as usize).checked_mul(height as usize)?.checked_mul(4)?;
    if bgra.len() < expected {
        return None;
    }

    let mut rgba = Vec::with_capacity(expected);
    for px in bgra[..expected].chunks_exact(4) {
        rgba.push(px[2]);
        rgba.push(px[1]);
        rgba.push(px[0]);
        rgba.push(255);
    }

    let img: ImageBuffer<Rgba<u8>, _> = ImageBuffer::from_raw(width, height, rgba)?;
    let scale = (max_width as f32 / width as f32).min(1.0);
    let dst_w = ((width as f32 * scale).round() as u32).max(2) & !1;
    let dst_h = ((height as f32 * scale).round() as u32).max(2) & !1;
    let scaled = if dst_w == width && dst_h == height {
        img
    } else {
        image::imageops::resize(&img, dst_w, dst_h, FilterType::Triangle)
    };

    let mut out = Cursor::new(Vec::new());
    let mut encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, PREVIEW_JPEG_QUALITY);
    encoder.encode_image(&scaled).ok()?;
    Some((out.into_inner(), dst_w, dst_h))
}
