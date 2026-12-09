# RecZoom Design Spec

**Date:** 2026-12-09  
**Status:** Approved  
**License:** MIT (open source)

## 1. Purpose

RecZoom is a lightweight Windows desktop screen recorder that automatically zooms smoothly toward user interactions (click, drag-select, typing) so viewers can follow the action without dizziness. After recording, an editor lets users tweak zoom tracks, background, padding, corner radius, and shadow, then export MP4 at 1080p / 2K / 4K.

## 2. Goals and Non-Goals

### Goals (MVP)
- Select display and aspect ratio before recording
- Record screen (no cursor in the raw capture) with precise interaction event log
- Auto-zoom from click / drag / typing; editable zoom timeline
- Smooth redrawn cursor with click ripple
- Editor: background, padding, rounded corners, soft shadow
- Export MP4 at 1080p / 2K / 4K (30 or 60 fps), quality Low / Standard / High
- Easy settings, global hotkey, one-click install (~10–15 MB installer)
- Keyboard events record timestamps only — never characters or key codes that reveal passwords

### Non-Goals (deferred, architecture must not block)
- Mic / system audio, webcam overlay, window or region capture, trim edits, macOS build, custom cursor bitmap capture

## 3. Platform and Stack

| Layer | Choice |
|-------|--------|
| Shell | Tauri 2 |
| Native | Rust (`windows-capture`, `windows` crate) |
| UI | React + TypeScript + Vite + Tailwind |
| State | Zustand |
| Preview/Export render | Shared WebGL2 renderer |
| Export encode | WebCodecs + mediabunny (demux/mux), no FFmpeg |
| Tests | Vitest (core TS), cargo test (Rust privacy) |
| Package | NSIS per-user + WebView2 bootstrapper |
| Update | tauri-plugin-updater (GitHub Releases) |

**OS:** Windows 10 1903+ / Windows 11. Capture module is OS-gated (`capture/windows.rs`) so macOS can be added later.

## 4. Core Principle

**Zoom is computed after recording.** Capture writes:
1. `screen.mp4` — full native resolution, cursor excluded via WGC
2. `events.json` — mouse move/down/up, key press markers, cursor shape changes, all QPC-synced

Editor generates zoom segments and a camera path, then preview and export share one WebGL2 renderer so what you see is what you get.

## 5. Project Layout On Disk

```
projects/<id>/
  project.json      # versioned schema
  screen.mp4        # raw capture
  events.json       # finalized events
  events.jsonl      # crash-safe mid-recording (deleted after finalize)
  output.mp4        # last export (optional)
```

### project.json (schema version 1)

```json
{
  "version": 1,
  "id": "uuid",
  "name": "Recording 2026-12-09",
  "createdAt": "ISO-8601",
  "durationMs": 0,
  "source": {
    "width": 1920,
    "height": 1080,
    "fps": 60,
    "displayId": "..."
  },
  "aspect": "16:9",
  "style": {
    "background": { "type": "gradient", "id": "aurora" },
    "padding": 0.08,
    "radius": 24,
    "shadow": 0.6,
    "cursorScale": 1.0
  },
  "zoom": {
    "segments": [],
    "params": { "defaultScale": 2.0, "leadIn": 0.8, "holdAfter": 1.5, "mergeGap": 2.5 }
  }
}
```

## 6. Capture (Rust)

- List displays with thumbnail PNG (base64 or bytes over IPC)
- `Windows.Graphics.Capture` with cursor excluded
- Encode H.264 via Media Foundation hardware encoder at native display resolution
- Start / pause / stop; control window uses `SetWindowDisplayAffinity(WDA_EXCLUDEFROMCAPTURE)`
- On crash mid-record, MP4 may lack `moov` — known risk; chunked/fMP4 deferred (`ponytail`)

## 7. Input Events (Rust)

- Dedicated hook thread: `WH_MOUSE_LL` + `WH_KEYBOARD_LL`, message pump
- Callback only enqueues; writer thread appends `events.jsonl`
- Clock: `QueryPerformanceCounter`; event times relative to first WGC frame QPC (sub-ms sync)
- Coordinates normalized 0..1 in captured display space; Per-Monitor DPI Aware V2
- Mouse move downsampled ≤ 240 Hz
- Keyboard: store `{ "t": number, "k": "key" }` only — no `vkCode`, no char, no scan code in persisted schema
- Modifier-only keys (Ctrl/Shift/Alt/Win) ignored
- Hooks active only while recording
- Cursor shape: map `GetCursorInfo` handle to built-in SVG set (arrow, ibeam, hand, …); unknown → arrow

## 8. Auto-Zoom Algorithm (TypeScript `core/zoom`)

### Actions
- **Click:** down+up, movement < 6 px
- **Drag:** movement ≥ 6 px; focus bbox around drag path
- **Typing:** key markers within 1 s grouped; focus = nearest prior click/drag within 10 s, else cursor position

### Segments
- `start = firstAction - leadIn` (default 0.8 s); `end = lastAction + holdAfter` (1.5 s)
- Merge segments closer than `mergeGap` (2.5 s) — stay zoomed, pan between foci (anti-dizziness rule #1)
- Scale default 2.0; for large bbox `min(2.0, viewport/(bbox*1.4))`, clamped [1.25, 3.0]
- Segments shorter than 1.2 s extended or dropped if trivial
- User-edited segments (`source: "user"`) preserved on regenerate

### Camera (critically damped springs, fixed dt 1/240)
- Point-locked zoom: `center = F - (F - C0) / s` so focus stays screen-stable
- Log-space scale interpolation
- Zoom-in ~0.7 s; zoom-out slower ~1.0 s
- Pan deadzone: move focus only when cursor exits central 60%; soft spring + pan speed clamp
- Output: `Float32Array` camera samples per video frame

## 9. Renderer (WebGL2)

Single pass (or two): background → transformed video with SDF rounded rect + soft SDF shadow → cursor + ripple overlay.

Preview: `<video>` + `requestVideoFrameCallback`.  
Export: worker + `OffscreenCanvas` + same shaders + WebCodecs encode.

### Export presets
Short-edge based:
- 1080p → short edge 1080
- 2K → short edge 1440
- 4K → short edge 2160  
Both dimensions even. Bitrate scales with res/fps; quality Low/Standard/High multipliers. Probe `VideoEncoder.isConfigSupported` before enable. Warn if source shorter-edge < target.

## 10. UI Surfaces

**Recorder pill:** display picker, aspect, Record, 3-2-1 countdown, timer, Pause, Stop. Hotkey `Ctrl+Shift+R`. Ethereal Glass aesthetic (`#0A0A0B`, Geist, Phosphor Light, cubic-bezier(0.32,0.72,0,1)).

**Editor:** top bar (name, Export) · center preview · right inspector (background, padding, radius, shadow, aspect, cursor, zoom default) · bottom timeline (ruler, video track, zoom track editable).

**Export dialog:** 1080p / 2K / 4K segmented control, 30/60 fps, quality, pixel size + size estimate.

**Settings:** record FPS, default export res, quality, save folder, hotkeys, countdown, hide app while recording, advanced zoom knobs.

## 11. Security

- Minimal Tauri capabilities per window; strict CSP; no remote content
- Asset protocol limited to projects directory; path canonicalize + allowlist on IPC
- No key content in logs; hooks only while recording
- Signed updater payloads

## 12. Success Criteria

- Click zoom completes before the click lands on screen (~0.1 s lead)
- Rapid clicks within 2.5 s do not zoom out then in
- Zoom-out never overshoots; no visible bounce
- Exported frame matches preview at same timestamp
- `events.json` contains no character or virtual-key fields
- Installer installs without admin; first launch records and exports on a mid-range Win11 laptop

## 13. Risks

| Risk | Mitigation |
|------|------------|
| Crash corrupts MP4 | Document; fMP4 later |
| AV flags LL hooks | Code sign; README privacy section |
| Typing zoom misses caret | Use last click; UIA later |
| Weak GPU for 4K | Disable preset via isConfigSupported |
