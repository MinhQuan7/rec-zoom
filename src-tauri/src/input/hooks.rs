#![cfg(windows)]

use crate::input::clock::{qpc_freq, qpc_now, qpc_to_seconds};
use crate::input::cursor::{classify_cursor, CursorShape};
use crossbeam_channel::{Receiver, Sender};
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use std::fs::OpenOptions;
use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Arc;
use std::thread::JoinHandle;
use windows::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
use windows::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, DispatchMessageW, GetMessageW, SetWindowsHookExW, TranslateMessage,
    UnhookWindowsHookEx, HHOOK, KBDLLHOOKSTRUCT, MSG, MSLLHOOKSTRUCT, WH_KEYBOARD_LL, WH_MOUSE_LL,
    WM_KEYDOWN, WM_LBUTTONDOWN, WM_LBUTTONUP, WM_MBUTTONDOWN, WM_MBUTTONUP, WM_MOUSEMOVE,
    WM_RBUTTONDOWN, WM_RBUTTONUP, WM_SYSKEYDOWN,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "k")]
pub enum InputEvent {
    #[serde(rename = "move")]
    Move { t: f64, x: f64, y: f64 },
    #[serde(rename = "down")]
    Down {
        t: f64,
        button: String,
        x: f64,
        y: f64,
    },
    #[serde(rename = "up")]
    Up {
        t: f64,
        button: String,
        x: f64,
        y: f64,
    },
    /// Privacy: never serialize vkCode / char — only a marker.
    #[serde(rename = "key")]
    Key { t: f64 },
    #[serde(rename = "cursor")]
    Cursor { t: f64, shape: CursorShape },
}

impl InputEvent {
    /// Rebase onto another clock origin (e.g. the first encoded video frame).
    pub fn shift_time(&mut self, delta: f64) {
        match self {
            InputEvent::Move { t, .. }
            | InputEvent::Down { t, .. }
            | InputEvent::Up { t, .. }
            | InputEvent::Key { t }
            | InputEvent::Cursor { t, .. } => *t += delta,
        }
    }
}

struct HookShared {
    tx: Sender<InputEvent>,
    origin_qpc: i64,
    freq: i64,
    // capture display bounds in screen coords
    left: i32,
    top: i32,
    width: i32,
    height: i32,
    last_move_qpc: Mutex<i64>,
    last_shape: Mutex<CursorShape>,
}

static HOOKS_ALIVE: AtomicBool = AtomicBool::new(false);
static SHARED: Mutex<Option<Arc<HookShared>>> = Mutex::new(None);
// Store raw handles as isize so static Mutex stays Send+Sync.
static MOUSE_HOOK: Mutex<Option<isize>> = Mutex::new(None);
static KEY_HOOK: Mutex<Option<isize>> = Mutex::new(None);
static HOOK_THREAD_ID: AtomicU32 = AtomicU32::new(0);

fn rel_t(shared: &HookShared) -> f64 {
    qpc_to_seconds(qpc_now() - shared.origin_qpc, shared.freq)
}

fn norm_xy(shared: &HookShared, sx: i32, sy: i32) -> (f64, f64) {
    let x = (sx - shared.left) as f64 / shared.width.max(1) as f64;
    let y = (sy - shared.top) as f64 / shared.height.max(1) as f64;
    (x.clamp(0.0, 1.0), y.clamp(0.0, 1.0))
}

unsafe extern "system" fn mouse_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code >= 0 {
        if let Some(shared) = SHARED.lock().clone() {
            let info = *(lparam.0 as *const MSLLHOOKSTRUCT);
            let (x, y) = norm_xy(&shared, info.pt.x, info.pt.y);
            let t = rel_t(&shared);
            let msg = wparam.0 as u32;
            match msg {
                WM_MOUSEMOVE => {
                    let now = qpc_now();
                    let mut last = shared.last_move_qpc.lock();
                    // ~240 Hz max
                    if now - *last >= shared.freq / 240 {
                        *last = now;
                        let _ = shared.tx.try_send(InputEvent::Move { t, x, y });
                        let shape = classify_cursor();
                        let mut prev = shared.last_shape.lock();
                        if *prev != shape {
                            *prev = shape;
                            let _ = shared.tx.try_send(InputEvent::Cursor { t, shape });
                        }
                    }
                }
                WM_LBUTTONDOWN => {
                    let _ = shared.tx.try_send(InputEvent::Down {
                        t,
                        button: "left".into(),
                        x,
                        y,
                    });
                }
                WM_LBUTTONUP => {
                    let _ = shared.tx.try_send(InputEvent::Up {
                        t,
                        button: "left".into(),
                        x,
                        y,
                    });
                }
                WM_RBUTTONDOWN => {
                    let _ = shared.tx.try_send(InputEvent::Down {
                        t,
                        button: "right".into(),
                        x,
                        y,
                    });
                }
                WM_RBUTTONUP => {
                    let _ = shared.tx.try_send(InputEvent::Up {
                        t,
                        button: "right".into(),
                        x,
                        y,
                    });
                }
                WM_MBUTTONDOWN => {
                    let _ = shared.tx.try_send(InputEvent::Down {
                        t,
                        button: "middle".into(),
                        x,
                        y,
                    });
                }
                WM_MBUTTONUP => {
                    let _ = shared.tx.try_send(InputEvent::Up {
                        t,
                        button: "middle".into(),
                        x,
                        y,
                    });
                }
                _ => {}
            }
        }
    }
    unsafe { CallNextHookEx(None, code, wparam, lparam) }
}

unsafe extern "system" fn key_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code >= 0 {
        if let Some(shared) = SHARED.lock().clone() {
            let msg = wparam.0 as u32;
            if msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN {
                let info = *(lparam.0 as *const KBDLLHOOKSTRUCT);
                // Read vkCode only to filter modifiers — NEVER persist it.
                let vk = info.vkCode;
                let is_modifier = matches!(vk, 0x10 | 0x11 | 0x12 | 0x5B | 0x5C | 0xA0..=0xA5);
                if !is_modifier {
                    let t = rel_t(&shared);
                    let _ = shared.tx.try_send(InputEvent::Key { t });
                }
            }
        }
    }
    unsafe { CallNextHookEx(None, code, wparam, lparam) }
}

pub struct HookSession {
    stop: Arc<AtomicBool>,
    hook_thread: Option<JoinHandle<()>>,
    writer_thread: Option<JoinHandle<()>>,
    rx_done: Receiver<()>,
    jsonl_path: PathBuf,
}

impl HookSession {
    pub fn start(
        origin_qpc: i64,
        bounds: (i32, i32, i32, i32),
        jsonl_path: PathBuf,
    ) -> Result<Self, String> {
        if HOOKS_ALIVE.swap(true, Ordering::SeqCst) {
            return Err("hooks already active".into());
        }
        let (tx, rx) = crossbeam_channel::bounded::<InputEvent>(4096);
        let (done_tx, done_rx) = crossbeam_channel::bounded(1);
        let (left, top, width, height) = bounds;
        let shared = Arc::new(HookShared {
            tx,
            origin_qpc,
            freq: qpc_freq(),
            left,
            top,
            width,
            height,
            last_move_qpc: Mutex::new(0),
            last_shape: Mutex::new(CursorShape::Arrow),
        });
        *SHARED.lock() = Some(shared);

        let stop = Arc::new(AtomicBool::new(false));
        let stop_w = stop.clone();
        let path = jsonl_path.clone();
        let writer_thread = std::thread::spawn(move || {
            let mut file = OpenOptions::new()
                .create(true)
                .append(true)
                .open(&path)
                .ok();
            while !stop_w.load(Ordering::SeqCst) {
                match rx.recv_timeout(std::time::Duration::from_millis(50)) {
                    Ok(ev) => {
                        if let Ok(line) = serde_json::to_string(&ev) {
                            if let Some(f) = file.as_mut() {
                                let _ = writeln!(f, "{line}");
                                let _ = f.flush();
                            }
                        }
                    }
                    Err(_) => {}
                }
            }
            // drain
            while let Ok(ev) = rx.try_recv() {
                if let Ok(line) = serde_json::to_string(&ev) {
                    if let Some(f) = file.as_mut() {
                        let _ = writeln!(f, "{line}");
                    }
                }
            }
            let _ = done_tx.send(());
        });

        let stop_h = stop.clone();
        let hook_thread = std::thread::spawn(move || unsafe {
            use windows::Win32::System::Threading::GetCurrentThreadId;
            HOOK_THREAD_ID.store(GetCurrentThreadId(), Ordering::SeqCst);
            let mouse = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_proc), None, 0)
                .ok()
                .map(|h| h.0 as isize);
            let key = SetWindowsHookExW(WH_KEYBOARD_LL, Some(key_proc), None, 0)
                .ok()
                .map(|h| h.0 as isize);
            *MOUSE_HOOK.lock() = mouse;
            *KEY_HOOK.lock() = key;
            let mut msg = MSG::default();
            while !stop_h.load(Ordering::SeqCst) {
                let ok = GetMessageW(&mut msg, None, 0, 0);
                if ok.0 == 0 || ok.0 == -1 {
                    break;
                }
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
            if let Some(h) = MOUSE_HOOK.lock().take() {
                let _ = UnhookWindowsHookEx(HHOOK(h as *mut _));
            }
            if let Some(h) = KEY_HOOK.lock().take() {
                let _ = UnhookWindowsHookEx(HHOOK(h as *mut _));
            }
            *SHARED.lock() = None;
            HOOK_THREAD_ID.store(0, Ordering::SeqCst);
            HOOKS_ALIVE.store(false, Ordering::SeqCst);
        });

        Ok(Self {
            stop,
            hook_thread: Some(hook_thread),
            writer_thread: Some(writer_thread),
            rx_done: done_rx,
            jsonl_path,
        })
    }

    pub fn stop(mut self) -> Result<Vec<InputEvent>, String> {
        self.stop.store(true, Ordering::SeqCst);
        unsafe {
            use windows::Win32::UI::WindowsAndMessaging::PostThreadMessageW;
            let id = HOOK_THREAD_ID.load(Ordering::SeqCst);
            if id != 0 {
                let _ = PostThreadMessageW(id, 0x0012 /* WM_QUIT */, WPARAM(0), LPARAM(0));
            }
        }
        if let Some(t) = self.hook_thread.take() {
            let _ = t.join();
        }
        let _ = self.rx_done.recv_timeout(std::time::Duration::from_secs(2));
        if let Some(t) = self.writer_thread.take() {
            let _ = t.join();
        }
        load_jsonl(&self.jsonl_path)
    }
}

pub fn load_jsonl(path: &PathBuf) -> Result<Vec<InputEvent>, String> {
    let text = std::fs::read_to_string(path).unwrap_or_default();
    let mut out = Vec::new();
    for line in text.lines() {
        if line.trim().is_empty() {
            continue;
        }
        let owned = line.to_string();
        let ev: InputEvent =
            serde_json::from_str(&owned).map_err(|e| format!("bad event line: {e}"))?;
        out.push(ev);
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn key_event_json_has_no_vk_or_char() {
        let ev = InputEvent::Key { t: 1.5 };
        let s = serde_json::to_string(&ev).unwrap();
        assert!(s.contains(r#""k":"key""#));
        assert!(!s.contains("vk"));
        assert!(!s.contains("char"));
        assert!(!s.contains("vkCode"));
        let v: serde_json::Value = serde_json::from_str(&s).unwrap();
        let obj = v.as_object().unwrap();
        assert_eq!(obj.len(), 2);
        assert!(obj.contains_key("t"));
        assert!(obj.contains_key("k"));
    }
}
