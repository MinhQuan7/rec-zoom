import { useAppStore, type AppSettings } from "../store/appStore";

const KEY = "reczoom.settings";
/** Enables minimize-on-record once (v1 had forced the opposite for a soft rollout). */
const HIDE_DEFAULT_MIGRATION_KEY = "reczoom.migrate.hideAppWhileRecording.v2";

export async function loadSettingsFromDisk(): Promise<void> {
  try {
    if (!("__TAURI_INTERNALS__" in window)) return;
    const { Store } = await import("@tauri-apps/plugin-store");
    const store = await Store.load("settings.json");
    const saved = await store.get<Partial<AppSettings>>(KEY);
    if (saved) useAppStore.getState().setSettings(saved);

    // Prefer minimize while recording so users don't click Close on the studio.
    // Taskbar click (or Pause) brings controls back.
    const migrated = await store.get<boolean>(HIDE_DEFAULT_MIGRATION_KEY);
    if (!migrated) {
      useAppStore.getState().setSettings({ hideAppWhileRecording: true });
      await store.set(HIDE_DEFAULT_MIGRATION_KEY, true);
      await store.set(KEY, useAppStore.getState().settings);
      await store.save();
    }
  } catch (e) {
    console.warn("settings load failed", e);
  }
}

export async function persistSettings(): Promise<void> {
  try {
    if (!("__TAURI_INTERNALS__" in window)) return;
    const { Store } = await import("@tauri-apps/plugin-store");
    const store = await Store.load("settings.json");
    await store.set(KEY, useAppStore.getState().settings);
    await store.save();
  } catch (e) {
    console.warn("settings save failed", e);
  }
}
