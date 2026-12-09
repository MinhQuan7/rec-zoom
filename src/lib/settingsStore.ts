import { useAppStore, type AppSettings } from "../store/appStore";

const KEY = "reczoom.settings";

export async function loadSettingsFromDisk(): Promise<void> {
  try {
    if (!("__TAURI_INTERNALS__" in window)) return;
    const { Store } = await import("@tauri-apps/plugin-store");
    const store = await Store.load("settings.json");
    const saved = await store.get<Partial<AppSettings>>(KEY);
    if (saved) useAppStore.getState().setSettings(saved);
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
