//! App window / taskbar icon indicator for active recording sessions.
//! Composites a crisp top-right red recording dot onto the app icon while
//! recording and restores the clean default icon when paused or stopped.

use tauri::image::Image;
use tauri::{AppHandle, Manager};

const BASE_ICON_PNG: &[u8] = include_bytes!("../icons/128x128.png");

fn blend_pixel(dst: &mut [u8], src_r: u8, src_g: u8, src_b: u8, src_a: f32) {
    if src_a <= 0.0 {
        return;
    }
    let da = dst[3] as f32 / 255.0;
    let out_a = src_a + da * (1.0 - src_a);
    if out_a <= 0.0 {
        return;
    }
    let blend = |sc: u8, dc: u8| -> u8 {
        let val = (sc as f32 * src_a + dc as f32 * da * (1.0 - src_a)) / out_a;
        val.round().clamp(0.0, 255.0) as u8
    };
    dst[0] = blend(src_r, dst[0]);
    dst[1] = blend(src_g, dst[1]);
    dst[2] = blend(src_b, dst[2]);
    dst[3] = (out_a * 255.0).round().clamp(0.0, 255.0) as u8;
}

/// Draw an anti-aliased red recording dot with a white halo in the top-right corner.
pub fn overlay_recording_dot(rgba: &mut [u8], width: u32, height: u32) {
    if width == 0 || height == 0 || rgba.len() < (width as usize) * (height as usize) * 4 {
        return;
    }

    let size = width.min(height) as f32;
    let ring_radius = (size * 0.22).max(2.0);
    let dot_radius = (size * 0.175).max(1.5);
    let margin = (size * 0.015).max(1.0);

    let cx = width as f32 - ring_radius - margin;
    let cy = ring_radius + margin;

    let min_x = (cx - ring_radius - 1.5).floor().max(0.0) as u32;
    let max_x = (cx + ring_radius + 1.5).ceil().min((width - 1) as f32) as u32;
    let min_y = (cy - ring_radius - 1.5).floor().max(0.0) as u32;
    let max_y = (cy + ring_radius + 1.5).ceil().min((height - 1) as f32) as u32;

    for y in min_y..=max_y {
        let dy = (y as f32 + 0.5) - cy;
        for x in min_x..=max_x {
            let dx = (x as f32 + 0.5) - cx;
            let dist = (dx * dx + dy * dy).sqrt();
            if dist > ring_radius + 0.5 {
                continue;
            }
            let idx = ((y * width + x) * 4) as usize;
            let px = &mut rgba[idx..idx + 4];

            let ring_alpha = (ring_radius + 0.5 - dist).clamp(0.0, 1.0);
            blend_pixel(px, 255, 255, 255, ring_alpha);

            if dist <= dot_radius + 0.5 {
                let dot_alpha = (dot_radius + 0.5 - dist).clamp(0.0, 1.0);
                blend_pixel(px, 239, 51, 51, dot_alpha);
            }
        }
    }
}

fn decode_base_icon() -> Option<(Vec<u8>, u32, u32)> {
    let img = image::load_from_memory(BASE_ICON_PNG).ok()?.to_rgba8();
    let (w, h) = img.dimensions();
    Some((img.into_raw(), w, h))
}

fn build_window_icon(app: &AppHandle, recording: bool) -> Option<Image<'static>> {
    if !recording {
        if let Some(default_icon) = app.default_window_icon() {
            return Some(Image::new_owned(
                default_icon.rgba().to_vec(),
                default_icon.width(),
                default_icon.height(),
            ));
        }
        let (rgba, w, h) = decode_base_icon()?;
        return Some(Image::new_owned(rgba, w, h));
    }

    let (mut rgba, w, h) = decode_base_icon().or_else(|| {
        let icon = app.default_window_icon()?;
        Some((icon.rgba().to_vec(), icon.width(), icon.height()))
    })?;
    overlay_recording_dot(&mut rgba, w, h);
    Some(Image::new_owned(rgba, w, h))
}

/// Update every open app window icon (titlebar, taskbar, Alt+Tab) to show or hide
/// the top-right red recording dot.
pub fn set_recording_window_icon(app: &AppHandle, recording: bool) {
    let Some(icon) = build_window_icon(app, recording) else {
        return;
    };
    for (_, win) in app.webview_windows() {
        let _ = win.set_icon(icon.clone());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recording_dot_paints_top_right_red_and_preserves_bottom_left() {
        let w = 128u32;
        let h = 128u32;
        let mut rgba = vec![0u8; (w * h * 4) as usize];
        // Fill bottom-left pixel with a sentinel color.
        let bl = (((h - 10) * w + 10) * 4) as usize;
        rgba[bl..bl + 4].copy_from_slice(&[10, 20, 30, 255]);

        overlay_recording_dot(&mut rgba, w, h);

        // Center of the top-right dot should be opaque vivid red.
        let cx = (w as f32 - w as f32 * 0.22 - (w as f32 * 0.015).max(1.0)) as u32;
        let cy = (h as f32 * 0.22 + (h as f32 * 0.015).max(1.0)) as u32;
        let center_idx = ((cy * w + cx) * 4) as usize;
        assert_eq!(rgba[center_idx], 239);
        assert_eq!(rgba[center_idx + 1], 51);
        assert_eq!(rgba[center_idx + 2], 51);
        assert_eq!(rgba[center_idx + 3], 255);

        // Bottom-left pixel must be untouched.
        assert_eq!(&rgba[bl..bl + 4], &[10, 20, 30, 255]);
    }

    #[test]
    fn embedded_icon_decodes_and_overlays_cleanly() {
        let (mut rgba, w, h) = decode_base_icon().expect("embedded 128x128 icon decodes");
        assert_eq!((w, h), (128, 128));
        overlay_recording_dot(&mut rgba, w, h);
        // Spot check top-right region has red > blue and full alpha.
        let idx = ((29 * w + 98) * 4) as usize;
        assert!(rgba[idx] > 200);
        assert!(rgba[idx + 2] < 80);
        assert_eq!(rgba[idx + 3], 255);
    }
}
