#[cfg(windows)]
pub mod windows;
#[cfg(windows)]
pub mod thumbnail;
#[cfg(windows)]
pub mod highlight;
#[cfg(windows)]
pub mod preview;
pub mod resolution;

#[cfg(windows)]
pub use windows::*;
#[cfg(windows)]
pub use highlight::{highlight_display, RecordingBorder};
#[cfg(windows)]
pub use preview::{restart_preview, stop_preview, LivePreviewSession};
pub use resolution::{bitrate_for, target_size, CaptureResolution};
