//! Capture resolution presets: downscale-only, preserve aspect ratio, even dims.

use serde::{Deserialize, Serialize};

/// User-facing capture resolution preset.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum CaptureResolution {
    #[default]
    Native,
    #[serde(rename = "1440p")]
    P1440,
    #[serde(rename = "1080p")]
    P1080,
    #[serde(rename = "720p")]
    P720,
}

impl CaptureResolution {
    /// Parse from frontend string (`"native" | "1440p" | "1080p" | "720p"`).
    pub fn parse(s: &str) -> Self {
        match s.trim().to_ascii_lowercase().as_str() {
            "1440p" => Self::P1440,
            "1080p" => Self::P1080,
            "720p" => Self::P720,
            _ => Self::Native,
        }
    }

    /// Short-edge target in pixels. `None` means keep native.
    pub fn short_edge_target(self) -> Option<u32> {
        match self {
            Self::Native => None,
            Self::P1440 => Some(1440),
            Self::P1080 => Some(1080),
            Self::P720 => Some(720),
        }
    }
}

/// Round down to even (H.264 prefers even dimensions).
fn even_floor(v: u32) -> u32 {
    v & !1
}

/// Compute output size for a native monitor size and a resolution preset.
///
/// Rules:
/// - Never upscale: if target short edge >= native short edge → native.
/// - Scale so the short edge matches the preset target; preserve aspect ratio.
/// - Round both edges down to even integers.
pub fn target_size(native_w: u32, native_h: u32, res: CaptureResolution) -> (u32, u32) {
    let native_w = native_w.max(2);
    let native_h = native_h.max(2);
    let Some(target_short) = res.short_edge_target() else {
        return (even_floor(native_w), even_floor(native_h));
    };

    let short = native_w.min(native_h);
    if target_short >= short {
        return (even_floor(native_w), even_floor(native_h));
    }

    let scale = target_short as f64 / short as f64;
    let out_w = even_floor(((native_w as f64) * scale).round().max(2.0) as u32);
    let out_h = even_floor(((native_h as f64) * scale).round().max(2.0) as u32);
    (out_w.max(2), out_h.max(2))
}

/// Bitrate in bits/sec from pixel count and fps (~0.12 bpp), clamped [8, 60] Mbps.
pub fn bitrate_for(width: u32, height: u32, fps: u32) -> u32 {
    let pixels = (width as u64).saturating_mul(height as u64);
    let fps = fps.max(1) as u64;
    // 0.12 bits per pixel per frame
    let raw = ((pixels.saturating_mul(fps) as f64) * 0.12) as u64;
    let clamped = raw.clamp(8_000_000, 60_000_000);
    clamped as u32
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn native_passthrough() {
        assert_eq!(target_size(3840, 2160, CaptureResolution::Native), (3840, 2160));
        assert_eq!(target_size(1921, 1081, CaptureResolution::Native), (1920, 1080));
    }

    #[test]
    fn never_upscale() {
        // 1080p monitor with 1440p preset stays native
        assert_eq!(target_size(1920, 1080, CaptureResolution::P1440), (1920, 1080));
        assert_eq!(target_size(1280, 720, CaptureResolution::P1080), (1280, 720));
    }

    #[test]
    fn four_k_to_1080p() {
        assert_eq!(target_size(3840, 2160, CaptureResolution::P1080), (1920, 1080));
    }

    #[test]
    fn four_k_to_720p() {
        assert_eq!(target_size(3840, 2160, CaptureResolution::P720), (1280, 720));
    }

    #[test]
    fn ultrawide_1080p() {
        // 3440×1440 → short edge 1080 → scale 1080/1440 = 0.75 → 2580×1080
        assert_eq!(target_size(3440, 1440, CaptureResolution::P1080), (2580, 1080));
    }

    #[test]
    fn portrait_1080p() {
        // 1080×1920 → short edge 1080 already → native (no upscale path; equal stays)
        assert_eq!(target_size(1080, 1920, CaptureResolution::P1080), (1080, 1920));
        // 1440×2560 → short 1440 → 1080 → scale 0.75 → 1080×1920
        assert_eq!(target_size(1440, 2560, CaptureResolution::P1080), (1080, 1920));
    }

    #[test]
    fn even_rounding() {
        // Odd native with native preset floors to even
        assert_eq!(target_size(1921, 1080, CaptureResolution::Native), (1920, 1080));
    }

    #[test]
    fn parse_variants() {
        assert_eq!(CaptureResolution::parse("native"), CaptureResolution::Native);
        assert_eq!(CaptureResolution::parse("1080p"), CaptureResolution::P1080);
        assert_eq!(CaptureResolution::parse("1440P"), CaptureResolution::P1440);
        assert_eq!(CaptureResolution::parse("720p"), CaptureResolution::P720);
        assert_eq!(CaptureResolution::parse("bogus"), CaptureResolution::Native);
    }

    #[test]
    fn bitrate_clamped() {
        let low = bitrate_for(640, 360, 30);
        assert_eq!(low, 8_000_000);
        let mid = bitrate_for(1920, 1080, 60);
        assert!(mid > 8_000_000 && mid < 60_000_000);
        // 3840×2160@60 ≈ 59.7 Mbps — under the cap
        let uhd60 = bitrate_for(3840, 2160, 60);
        assert!(uhd60 > 50_000_000 && uhd60 <= 60_000_000);
        // Force the upper clamp
        let high = bitrate_for(7680, 4320, 60);
        assert_eq!(high, 60_000_000);
    }
}
