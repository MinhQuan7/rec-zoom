# RecZoom

Open-source Windows screen recorder with smooth auto-zoom on click, drag, and typing. Edit zoom tracks, background, padding, and rounded corners, then export 1080p / 2K / 4K MP4.

## Features

- **Zoom after capture** — raw video stays sharp; zoom is generated from an event log so it can start *before* a click and stay editable.
- **Anti-dizziness camera** — merges close actions, point-locked zoom, critically damped springs, slower zoom-out.
- **Capture resolution** — record at Native / 1440p / 1080p / 720p (downscale only).
- **Fast export** — WebCodecs + WebGL compose, streamed to disk (no giant in-memory buffer).
- **Privacy** — keyboard events store timestamps only. No characters or key codes on disk.
- **Light installer** — Tauri 2 + WebView2, no FFmpeg bundle.

## Requirements

- Windows 10 1903+ or Windows 11
- [Node.js](https://nodejs.org/) 20+
- [Rust](https://rustup.rs/) stable (`rustup default stable`)
- WebView2 (bundled with the installer; usually already present on Windows 11)

## Develop

```bash
git clone https://github.com/MinhQuan7/rec-zoom.git
cd rec-zoom
npm install
npm test
npm run tauri:dev
```

`tauri:dev` starts the Vite frontend and opens the RecZoom desktop window.

Useful scripts:

| Command | What it does |
|---------|----------------|
| `npm run dev` | Frontend only (browser / Vite) |
| `npm run tauri:dev` | Full desktop app (recommended) |
| `npm test` | Unit tests (Vitest) |
| `npm run build` | Frontend production build → `dist/` |

## Build installer

```bash
npm install
npm run tauri:build
```

NSIS installer is per-user (no admin). Output:

```text
src-tauri/target/release/bundle/nsis/
```

Tagged releases (`v*`) also build via GitHub Actions (`.github/workflows/release.yml`).

## Privacy & hooks

While recording, RecZoom installs low-level mouse/keyboard hooks (`WH_MOUSE_LL` / `WH_KEYBOARD_LL`) to timestamp interactions. Hooks are removed when recording stops.

Keyboard markers are `{ "t": <seconds>, "k": "key" }` only. Passwords typed during a recording are **not** written to the project. Antivirus products may flag global hooks; prefer a signed build when distributing.

Recordings are stored under:

```text
%APPDATA%\app.reczoom.desktop\projects\<id>\
```

## Project layout

| Path | Role |
|------|------|
| `src/core/zoom` | Action extraction, segment merge, spring camera |
| `src/core/render` | Shared WebGL2 preview/export renderer |
| `src/core/export` | Presets + WebCodecs / worker export pipeline |
| `src/core/capture` | Capture resolution helpers |
| `src-tauri/src/capture` | Windows.Graphics.Capture + encode |
| `src-tauri/src/input` | QPC-synced hooks, cursor shape, event writer |
| `src-tauri/vendor/windows-capture` | Patched crate (`input_size` for downscale) |

## Support

If RecZoom helps you, you can donate via the in-app **Donate** button (VietQR / TPBank).

## License

MIT — see [LICENSE](LICENSE).
