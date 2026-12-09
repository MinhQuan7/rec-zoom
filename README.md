# RecZoom

Open-source Windows screen recorder with smooth auto-zoom on click, drag, and typing. Edit zoom tracks, background, padding, and rounded corners, then export 1080p / 2K / 4K MP4.

## Why RecZoom

- **Zoom after capture** — raw video stays sharp; zoom is generated from an event log so it can start *before* a click and stay editable.
- **Anti-dizziness camera** — merges close actions (no zoom-out/in thrash), point-locked zoom, critically damped springs, slower zoom-out.
- **Privacy** — keyboard events store timestamps only. No characters, no virtual-key codes on disk.
- **Light installer** — Tauri 2 + WebView2, no FFmpeg bundle (~10–15 MB).

## Privacy & hooks

While recording, RecZoom installs low-level mouse/keyboard hooks (`WH_MOUSE_LL` / `WH_KEYBOARD_LL`) to timestamp interactions. Hooks are removed when recording stops.

Keyboard markers are `{ "t": <seconds>, "k": "key" }` only. Passwords typed during a recording are **not** written to the project. Antivirus products may flag global hooks; prefer a signed build when distributing.

## Requirements

- Windows 10 1903+ or Windows 11
- [Node.js](https://nodejs.org/) 20+
- [Rust](https://rustup.rs/) stable
- WebView2 (bootstrapper included in installer)

## Develop

```bash
npm install
npm test
npm run tauri:dev
```

## Build installer

```bash
npm run tauri:build
```

NSIS installer is per-user (no admin). Artifacts land in `src-tauri/target/release/bundle/nsis/`.

## Project layout

| Path | Role |
|------|------|
| `src/core/zoom` | Action extraction, segment merge, spring camera |
| `src/core/render` | Shared WebGL2 preview/export renderer |
| `src/core/export` | 1080p/2K/4K presets + WebCodecs export |
| `src-tauri/src/capture` | Windows.Graphics.Capture + MF encode |
| `src-tauri/src/input` | QPC-synced hooks, cursor shape, event writer |

## License

MIT — see [LICENSE](LICENSE).
"# rec-zoom" 
