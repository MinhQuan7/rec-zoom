#![cfg(windows)]

//! Static thumbnails for the display list chips.
//! Uses GDI only — live preview owns the WGC session for the selected monitor.

use crate::capture::windows::monitor_bounds;
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use image::{ImageBuffer, ImageFormat, Rgba};
use std::io::Cursor;
use windows::Win32::Foundation::HWND;
use windows::Win32::Graphics::Gdi::{
    BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC, GetDIBits,
    ReleaseDC, SelectObject, SetBrushOrgEx, SetStretchBltMode, StretchBlt, BITMAPINFO,
    BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HALFTONE, HGDIOBJ, SRCCOPY,
};
use windows_capture::monitor::Monitor;

/// Grab a scaled PNG thumbnail of a monitor (max width ~360px) as base64.
pub fn capture_monitor_thumbnail(monitor: &Monitor, max_width: u32) -> Option<String> {
    let (left, top, width, height) = monitor_bounds(monitor).ok()?;
    if width <= 0 || height <= 0 {
        return None;
    }

    let src_w = width as u32;
    let src_h = height as u32;
    let scale = (max_width as f32 / src_w as f32).min(1.0);
    let dst_w = ((src_w as f32 * scale).round() as u32).max(2) & !1;
    let dst_h = ((src_h as f32 * scale).round() as u32).max(2) & !1;

    unsafe {
        let screen = Some(HWND::default());
        let hdc_screen = GetDC(screen);
        if hdc_screen.is_invalid() {
            return None;
        }
        let hdc_mem = CreateCompatibleDC(Some(hdc_screen));
        if hdc_mem.is_invalid() {
            ReleaseDC(screen, hdc_screen);
            return None;
        }
        let hbmp = CreateCompatibleBitmap(hdc_screen, dst_w as i32, dst_h as i32);
        if hbmp.is_invalid() {
            let _ = DeleteDC(hdc_mem);
            ReleaseDC(screen, hdc_screen);
            return None;
        }
        let old = SelectObject(hdc_mem, HGDIOBJ(hbmp.0));

        let _ = SetStretchBltMode(hdc_mem, HALFTONE);
        let _ = SetBrushOrgEx(hdc_mem, 0, 0, None);

        let stretched = StretchBlt(
            hdc_mem,
            0,
            0,
            dst_w as i32,
            dst_h as i32,
            Some(hdc_screen),
            left,
            top,
            width,
            height,
            SRCCOPY,
        )
        .as_bool();

        let ok = stretched
            || BitBlt(
                hdc_mem,
                0,
                0,
                dst_w as i32,
                dst_h as i32,
                Some(hdc_screen),
                left,
                top,
                SRCCOPY,
            )
            .is_ok();

        if !ok {
            SelectObject(hdc_mem, old);
            let _ = DeleteObject(HGDIOBJ(hbmp.0));
            let _ = DeleteDC(hdc_mem);
            ReleaseDC(screen, hdc_screen);
            return None;
        }

        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: dst_w as i32,
                biHeight: -(dst_h as i32),
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut buf = vec![0u8; (dst_w * dst_h * 4) as usize];
        let rows = GetDIBits(
            hdc_mem,
            hbmp,
            0,
            dst_h,
            Some(buf.as_mut_ptr() as *mut _),
            &mut bmi,
            DIB_RGB_COLORS,
        );

        SelectObject(hdc_mem, old);
        let _ = DeleteObject(HGDIOBJ(hbmp.0));
        let _ = DeleteDC(hdc_mem);
        ReleaseDC(screen, hdc_screen);

        if rows == 0 {
            return None;
        }

        for px in buf.chunks_exact_mut(4) {
            px.swap(0, 2);
            px[3] = 255;
        }

        let img: ImageBuffer<Rgba<u8>, _> = ImageBuffer::from_raw(dst_w, dst_h, buf)?;
        let mut png = Cursor::new(Vec::new());
        img.write_to(&mut png, ImageFormat::Png).ok()?;
        Some(B64.encode(png.into_inner()))
    }
}
