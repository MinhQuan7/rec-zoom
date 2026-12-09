# RecZoom Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native in this session — user requested full implementation). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a Windows Tauri 2 app that records the screen, logs interaction events without key content, auto-zooms smoothly in an editable editor, and exports 1080p/2K/4K MP4.

**Architecture:** Rust captures via WGC + MF and logs QPC-synced events; TypeScript `core/` generates zoom segments and camera paths; one WebGL2 renderer drives preview and export (WebCodecs + mediabunny).

**Tech Stack:** Tauri 2, Rust, React, TypeScript, Vite, Tailwind, Zustand, Vitest, windows-capture, mediabunny

**Spec:** `docs/superpowers/specs/2026-12-09-rec-zoom-design.md`

## Global Constraints

- Windows 10 1903+ / Windows 11 first; capture code OS-gated
- MIT license; no FFmpeg dependency
- Persisted keyboard events must never include characters or vkCodes
- Preview and export must share the same renderer module
- Export resolutions: short-edge 1080 / 1440 / 2160; even dimensions
- Animate only `transform`/`opacity`; Geist font, no Inter/Roboto
- YAGNI: no mic/webcam/window-capture/trim in MVP

## Review Focus

- Events vs first-frame QPC desync → clicks zoom at wrong place — covered in input + zoom tests with synthetic relative times
- Two actions < 2.5s apart must not zoom-out — covered in `generate.test.ts`
- Camera scale must not overshoot target — covered in `camera.test.ts`
- IPC path escape outside projects dir — covered in Rust path allowlist tests
- 4K portrait unsupported on GPU must disable preset — covered in export probe UI path

## File Structure

```
package.json, vite.config.ts, tsconfig.json, tailwind.config.js, index.html
src/
  main.tsx, App.tsx, styles.css
  core/
    events/types.ts
    zoom/actions.ts, generate.ts, camera.ts, + *.test.ts
    render/renderer.ts, shaders/main.frag.glsl, shaders/main.vert.glsl
    export/presets.ts, export.worker.ts
    project/schema.ts
  windows/recorder/RecorderPill.tsx
  windows/editor/Editor.tsx, Preview.tsx, Inspector.tsx, Timeline.tsx, ExportDialog.tsx
  windows/settings/Settings.tsx
  ui/ (Button, Segmented, DoubleBezel, tokens)
  store/appStore.ts
src-tauri/
  Cargo.toml, tauri.conf.json, capabilities/*.json
  src/lib.rs, main.rs, commands.rs
  src/capture/mod.rs, windows.rs
  src/input/mod.rs, hooks.rs, cursor.rs, clock.rs
  src/project/schema.rs, store.rs
.github/workflows/release.yml
README.md, LICENSE
```

---

### Task 1: Scaffold Tauri 2 + React + Vite + Tailwind + Vitest

**Files:**
- Create: all root configs, `src/main.tsx`, `src/App.tsx`, `src-tauri/*` skeleton, CSP/capabilities

**Interfaces:**
- Produces: `npm run dev`, `npm test`, `npm run tauri build` entrypoints; window labels `recorder` | `editor` | `settings`

- [ ] **Step 1:** Create Vite+React-TS package with Tailwind, Vitest, `@tauri-apps/api`, plugins store/global-shortcut/dialog
- [ ] **Step 2:** Create Tauri 2 project (`src-tauri`) with NSIS, identifier `app.reczoom.desktop`, strict CSP
- [ ] **Step 3:** Bundle Geist locally under `src/assets/fonts/`; base Ethereal Glass CSS tokens
- [ ] **Step 4:** Smoke: `npm test` passes empty suite; commit scaffold

---

### Task 2: Project schema + IPC stubs

**Files:**
- Create: `src/core/project/schema.ts`, `src/core/events/types.ts`, `src-tauri/src/project/*`, `commands.rs`

**Interfaces:**
- Produces TS:
  - `EventLog = { version: 1, startedAtQpc: number, events: InputEvent[] }`
  - `InputEvent = MouseMove | MouseButton | KeyMarker | CursorShape`
  - `KeyMarker = { t: number; k: "key" }` // ONLY
  - `ProjectV1` as in spec
- Produces Rust commands: `list_displays`, `start_recording`, `stop_recording`, `pause_recording`, `get_projects_dir`, `load_project`, `save_project`

- [ ] **Step 1:** Write Vitest asserting `KeyMarker` type serialization has only `t` and `k`
- [ ] **Step 2:** Implement schemas + stub commands returning Ok placeholders
- [ ] **Step 3:** Commit

---

### Task 3: Capture (Windows)

**Files:**
- Create: `src-tauri/src/capture/mod.rs`, `windows.rs`

**Interfaces:**
- Consumes: display id, output path, fps
- Produces: `screen.mp4` at native res; first-frame QPC exposed to input module

- [ ] **Step 1:** Implement `list_displays() -> Vec<{id, name, width, height, isPrimary, thumbnailPng}>`
- [ ] **Step 2:** Start WGC session cursor-excluded + MF H.264 encode to path
- [ ] **Step 3:** Pause/stop finalize; wire commands
- [ ] **Step 4:** Manual smoke on Windows; commit

---

### Task 4: Input hooks + event writer

**Files:**
- Create: `src-tauri/src/input/*`

**Interfaces:**
- Produces: `events.jsonl` during record; `finalize_events() -> events.json`
- Privacy invariant: serialized JSON never contains `"vk"` or `"char"` keys

- [ ] **Step 1:** cargo test that sample KeyMarker serde has only `t`/`k`
- [ ] **Step 2:** QPC clock + hook thread + writer; normalize coords to capture display
- [ ] **Step 3:** Cursor shape classifier; start/stop with recording lifecycle
- [ ] **Step 4:** Commit

---

### Task 5: Zoom core (TDD)

**Files:**
- Create: `src/core/zoom/actions.ts`, `generate.ts`, `camera.ts`, tests

**Interfaces:**
- `extractActions(events, opts) -> Action[]`
- `generateSegments(actions, duration, params, existing?) -> ZoomSegment[]`
- `simulateCamera(segments, cursorPath, duration, fps, params) -> Float32Array` layout `[cx,cy,scale]` per frame

- [ ] **Step 1:** Failing tests: merge gap, lead-in before click, no scale overshoot, continuity
- [ ] **Step 2:** Implement actions → generate → camera springs + point-lock + deadzone
- [ ] **Step 3:** `npm test` green; commit

---

### Task 6: WebGL2 renderer

**Files:**
- Create: `src/core/render/renderer.ts`, shaders, cursor SVGs

**Interfaces:**
- `createRenderer(canvas: HTMLCanvasElement | OffscreenCanvas) -> Renderer`
- `Renderer.setSource(videoFrameOrTexture)`, `setCamera(cx,cy,scale)`, `setStyle(style)`, `setCursor(state)`, `draw()`, `resize(w,h)`, `destroy()`

- [ ] **Step 1:** SDF rounded video + shadow + gradient background
- [ ] **Step 2:** Cursor overlay + click ripple
- [ ] **Step 3:** Commit

---

### Task 7: Recorder UI

**Files:**
- Create: `src/windows/recorder/RecorderPill.tsx`, wire App routes by window label

- [ ] **Step 1:** Pill UI: display select, aspect, record/pause/stop, countdown, timer
- [ ] **Step 2:** Exclude from capture; global shortcut; open editor on stop
- [ ] **Step 3:** Commit

---

### Task 8: Editor UI

**Files:**
- Create: editor components + Zustand store

- [ ] **Step 1:** Preview with rVFC + shared renderer
- [ ] **Step 2:** Inspector style controls
- [ ] **Step 3:** Timeline zoom track edit/add/delete/regenerate; persist project.json
- [ ] **Step 4:** Commit

---

### Task 9: Export

**Files:**
- Create: `src/core/export/presets.ts`, `export.worker.ts`, `ExportDialog.tsx`

**Interfaces:**
- `resolveExportSize(aspect, preset: '1080p'|'2k'|'4k') -> {width,height}`
- Worker messages: `{type:'start', ...}` / progress / done / error / cancel

- [ ] **Step 1:** Unit test short-edge sizing for 16:9, 9:16, 1:1
- [ ] **Step 2:** Worker pipeline mediabunny + WebCodecs + renderer
- [ ] **Step 3:** Dialog with probe `isConfigSupported`; commit

---

### Task 10: Settings + packaging

**Files:**
- Create: Settings UI, store defaults, NSIS config, `.github/workflows/release.yml`, README, LICENSE

- [ ] **Step 1:** Settings page + tauri-plugin-store persistence including advanced zoom params
- [ ] **Step 2:** README privacy (hooks), install, build instructions; MIT LICENSE; CI workflow
- [ ] **Step 3:** Final commit

---

## Self-Review

1. Spec coverage: capture, events privacy, zoom algorithm, renderer, editor, export 1080/2K/4K, settings, packaging — all tasked.
2. No TBD placeholders in interfaces.
3. Types consistent: `KeyMarker`, `ZoomSegment`, `ProjectV1`, export presets.
4. Review Focus items mapped to tests in Tasks 4, 5, 9 and path checks in Task 2/3.
