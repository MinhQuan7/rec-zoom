#[cfg(windows)]
pub mod clock;
#[cfg(windows)]
pub mod cursor;
#[cfg(windows)]
pub mod hooks;

#[cfg(windows)]
pub use clock::{qpc_freq, qpc_now};
#[cfg(windows)]
pub use hooks::HookSession;
