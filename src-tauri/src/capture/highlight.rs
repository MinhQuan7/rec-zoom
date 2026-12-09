#![cfg(windows)]

//! Physical-monitor visual borders:
//! - Selection flash (`highlight_display`): brief accent border when picking a monitor.
//! - Recording frame (`RecordingBorder`): persistent click-through green border around
//!   the recorded monitor for the duration of a recording session, excluded from WGC capture.
//!
//! Never covers the desktop interior (uses four thin edge strips).

use crate::capture::windows::{monitor_bounds, monitor_by_id};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use windows::core::w;
use windows::Win32::Foundation::{COLORREF, HINSTANCE, HWND, LPARAM, LRESULT, RECT, WPARAM};
use windows::Win32::Graphics::Gdi::{
    BeginPaint, CreateSolidBrush, DeleteObject, EndPaint, FillRect, HGDIOBJ, PAINTSTRUCT,
};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, GetClientRect, PeekMessageW,
    RegisterClassExW, SetLayeredWindowAttributes, SetWindowDisplayAffinity, SetWindowPos,
    ShowWindow, TranslateMessage, CS_HREDRAW, CS_VREDRAW, LWA_ALPHA, MSG, PM_REMOVE,
    SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_SHOWWINDOW, SW_SHOWNOACTIVATE,
    WDA_EXCLUDEFROMCAPTURE, WM_DESTROY, WM_ERASEBKGND, WM_NCHITTEST, WM_PAINT, WNDCLASSEXW,
    WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TOPMOST, WS_EX_TRANSPARENT, WS_POPUP,
};

static HIGHLIGHT_RUNNING: AtomicBool = AtomicBool::new(false);

const BORDER_PX: i32 = 6;
/// Accent border in BGR (matches UI accent ~#5C8CFF).
const ACCENT_BGR: COLORREF = COLORREF(0x00FF8C5C);
/// Recording border in BGR (matches UI success green #22C55E).
const RECORDING_GREEN_BGR: COLORREF = COLORREF(0x005EC522);
const RECORDING_ALPHA_ACTIVE: u8 = 255;
const RECORDING_ALPHA_PAUSED: u8 = 128;
const HTTRANSPARENT_LRESULT: LRESULT = LRESULT(-1);

unsafe extern "system" fn paint_solid(hwnd: HWND, color: COLORREF) -> LRESULT {
    let mut ps = PAINTSTRUCT::default();
    let hdc = BeginPaint(hwnd, &mut ps);
    let brush = CreateSolidBrush(color);
    let mut rc = RECT::default();
    let _ = GetClientRect(hwnd, &mut rc);
    let _ = FillRect(hdc, &rc, brush);
    let _ = DeleteObject(HGDIOBJ(brush.0));
    let _ = EndPaint(hwnd, &ps);
    LRESULT(0)
}

unsafe extern "system" fn highlight_wnd_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    match msg {
        WM_ERASEBKGND => LRESULT(1),
        WM_NCHITTEST => HTTRANSPARENT_LRESULT,
        WM_PAINT => paint_solid(hwnd, ACCENT_BGR),
        WM_DESTROY => LRESULT(0),
        _ => DefWindowProcW(hwnd, msg, wparam, lparam),
    }
}

unsafe extern "system" fn recording_wnd_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    match msg {
        WM_ERASEBKGND => LRESULT(1),
        WM_NCHITTEST => HTTRANSPARENT_LRESULT,
        WM_PAINT => paint_solid(hwnd, RECORDING_GREEN_BGR),
        WM_DESTROY => LRESULT(0),
        _ => DefWindowProcW(hwnd, msg, wparam, lparam),
    }
}

fn recording_border_thickness(width: i32, height: i32) -> i32 {
    let min_dim = width.min(height).max(1) as f32;
    (min_dim / 240.0).round().clamp(4.0, 8.0) as i32
}

/// Persistent green recording border around the captured monitor.
/// Dropping this handle tears down the four overlay strip windows immediately.
pub struct RecordingBorder {
    stop: Arc<AtomicBool>,
    paused: Arc<AtomicBool>,
    thread: Option<std::thread::JoinHandle<()>>,
}

impl RecordingBorder {
    pub fn start(bounds: (i32, i32, i32, i32)) -> Self {
        let (left, top, width, height) = bounds;
        let stop = Arc::new(AtomicBool::new(false));
        let paused = Arc::new(AtomicBool::new(false));

        if width <= 0 || height <= 0 {
            return Self {
                stop,
                paused,
                thread: None,
            };
        }

        let stop_flag = stop.clone();
        let paused_flag = paused.clone();
        let thickness = recording_border_thickness(width, height);
        let thread = std::thread::spawn(move || {
            let _ = std::panic::catch_unwind(|| unsafe {
                run_recording_border_strips(
                    left,
                    top,
                    width,
                    height,
                    thickness,
                    &stop_flag,
                    &paused_flag,
                );
            });
        });

        Self {
            stop,
            paused,
            thread: Some(thread),
        }
    }

    pub fn set_paused(&self, is_paused: bool) {
        self.paused.store(is_paused, Ordering::SeqCst);
    }

    pub fn stop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(handle) = self.thread.take() {
            let _ = handle.join();
        }
    }
}

impl Drop for RecordingBorder {
    fn drop(&mut self) {
        self.stop();
    }
}

/// Flash a thin accent border around the physical monitor (~1s).
/// Uses four edge windows so the desktop center stays fully clear (no dim/blur).
pub fn highlight_display(display_id: &str) -> Result<(), String> {
    let monitor = monitor_by_id(display_id)?;
    let (left, top, width, height) = monitor_bounds(&monitor)?;
    if width <= 0 || height <= 0 {
        return Err("invalid monitor bounds".into());
    }
    if HIGHLIGHT_RUNNING.swap(true, Ordering::SeqCst) {
        return Ok(());
    }

    std::thread::spawn(move || {
        let _ = std::panic::catch_unwind(|| unsafe {
            show_border_strips(left, top, width, height, Duration::from_millis(1000));
        });
        HIGHLIGHT_RUNNING.store(false, Ordering::SeqCst);
    });
    Ok(())
}

unsafe fn create_strip_windows(
    class_name: windows::core::PCWSTR,
    window_title: windows::core::PCWSTR,
    wnd_proc: unsafe extern "system" fn(HWND, u32, WPARAM, LPARAM) -> LRESULT,
    left: i32,
    top: i32,
    width: i32,
    height: i32,
    thickness: i32,
    alpha: u8,
) -> Vec<HWND> {
    let hinstance: HINSTANCE = GetModuleHandleW(None)
        .map(|h| h.into())
        .unwrap_or_default();

    let wnd = WNDCLASSEXW {
        cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
        style: CS_HREDRAW | CS_VREDRAW,
        lpfnWndProc: Some(wnd_proc),
        hInstance: hinstance,
        lpszClassName: class_name,
        ..Default::default()
    };
    let _ = RegisterClassExW(&wnd);

    let b = thickness;
    // Four non-overlapping edge strips — nothing covers the monitor interior.
    let strips = [
        (left, top, width, b),                          // top
        (left, top + height - b, width, b),             // bottom
        (left, top + b, b, height - 2 * b),             // left
        (left + width - b, top + b, b, height - 2 * b), // right
    ];

    let topmost = HWND(-1isize as *mut core::ffi::c_void);
    let mut hwnds: Vec<HWND> = Vec::with_capacity(4);
    for (x, y, w, h) in strips {
        if w <= 0 || h <= 0 {
            continue;
        }
        let Ok(hwnd) = CreateWindowExW(
            WS_EX_TOPMOST
                | WS_EX_TOOLWINDOW
                | WS_EX_NOACTIVATE
                | WS_EX_TRANSPARENT
                | WS_EX_LAYERED,
            class_name,
            window_title,
            WS_POPUP,
            x,
            y,
            w,
            h,
            None,
            None,
            Some(hinstance),
            None,
        ) else {
            continue;
        };
        let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), alpha, LWA_ALPHA);
        // Keep border visible on screen but excluded from WGC recording / live preview.
        let _ = SetWindowDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE);
        let _ = SetWindowPos(
            hwnd,
            Some(topmost),
            x,
            y,
            w,
            h,
            SWP_NOACTIVATE | SWP_SHOWWINDOW,
        );
        let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
        hwnds.push(hwnd);
    }
    hwnds
}

unsafe fn show_border_strips(left: i32, top: i32, width: i32, height: i32, duration: Duration) {
    let hwnds = create_strip_windows(
        w!("RecZoomDisplayHighlightStrip"),
        w!("RecZoom Highlight"),
        highlight_wnd_proc,
        left,
        top,
        width,
        height,
        BORDER_PX,
        255,
    );

    let deadline = Instant::now() + duration;
    let mut msg = MSG::default();
    while Instant::now() < deadline {
        while PeekMessageW(&mut msg, None, 0, 0, PM_REMOVE).as_bool() {
            if msg.message == WM_DESTROY {
                break;
            }
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
        std::thread::sleep(Duration::from_millis(16));
    }
    for hwnd in hwnds {
        let _ = DestroyWindow(hwnd);
    }
}

unsafe fn run_recording_border_strips(
    left: i32,
    top: i32,
    width: i32,
    height: i32,
    thickness: i32,
    stop: &AtomicBool,
    paused: &AtomicBool,
) {
    let mut last_paused = paused.load(Ordering::SeqCst);
    let initial_alpha = if last_paused {
        RECORDING_ALPHA_PAUSED
    } else {
        RECORDING_ALPHA_ACTIVE
    };
    let hwnds = create_strip_windows(
        w!("RecZoomRecordingBorderStrip"),
        w!("RecZoom Recording Border"),
        recording_wnd_proc,
        left,
        top,
        width,
        height,
        thickness,
        initial_alpha,
    );

    let topmost = HWND(-1isize as *mut core::ffi::c_void);
    let mut last_z_refresh = Instant::now();
    let mut msg = MSG::default();

    while !stop.load(Ordering::SeqCst) {
        while PeekMessageW(&mut msg, None, 0, 0, PM_REMOVE).as_bool() {
            if msg.message == WM_DESTROY {
                break;
            }
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }

        let is_paused = paused.load(Ordering::SeqCst);
        if is_paused != last_paused {
            last_paused = is_paused;
            let alpha = if is_paused {
                RECORDING_ALPHA_PAUSED
            } else {
                RECORDING_ALPHA_ACTIVE
            };
            for &hwnd in &hwnds {
                let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), alpha, LWA_ALPHA);
            }
        }

        if last_z_refresh.elapsed() >= Duration::from_millis(500) {
            last_z_refresh = Instant::now();
            for &hwnd in &hwnds {
                let _ = SetWindowPos(
                    hwnd,
                    Some(topmost),
                    0,
                    0,
                    0,
                    0,
                    SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE,
                );
            }
        }

        std::thread::sleep(Duration::from_millis(16));
    }

    for hwnd in hwnds {
        let _ = DestroyWindow(hwnd);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn border_thickness_scales_with_monitor_resolution() {
        assert_eq!(recording_border_thickness(1280, 720), 4);
        assert_eq!(recording_border_thickness(1920, 1080), 5);
        assert_eq!(recording_border_thickness(2560, 1440), 6);
        assert_eq!(recording_border_thickness(3840, 2160), 8);
    }
}
