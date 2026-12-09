#![cfg(windows)]

use windows::Win32::UI::WindowsAndMessaging::{
    GetCursorInfo, LoadCursorW, CURSORINFO, CURSORINFO_FLAGS, IDC_ARROW, IDC_CROSS, IDC_HAND,
    IDC_IBEAM, IDC_SIZEALL, IDC_WAIT,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CursorShape {
    Arrow,
    Ibeam,
    Hand,
    Cross,
    Size,
    Wait,
}

pub fn classify_cursor() -> CursorShape {
    unsafe {
        let mut info = CURSORINFO {
            cbSize: std::mem::size_of::<CURSORINFO>() as u32,
            flags: CURSORINFO_FLAGS(0),
            hCursor: Default::default(),
            ptScreenPos: Default::default(),
        };
        if GetCursorInfo(&mut info).is_err() {
            return CursorShape::Arrow;
        }
        let h = info.hCursor;
        let checks = [
            (IDC_ARROW, CursorShape::Arrow),
            (IDC_IBEAM, CursorShape::Ibeam),
            (IDC_HAND, CursorShape::Hand),
            (IDC_CROSS, CursorShape::Cross),
            (IDC_SIZEALL, CursorShape::Size),
            (IDC_WAIT, CursorShape::Wait),
        ];
        for (id, shape) in checks {
            if let Ok(std_h) = LoadCursorW(None, id) {
                if h == std_h {
                    return shape;
                }
            }
        }
        CursorShape::Arrow
    }
}
