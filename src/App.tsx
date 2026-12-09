import { useMemo, useState } from "react";
import { RecorderPill } from "./windows/recorder/RecorderPill";
import { Editor } from "./windows/editor/Editor";
import { Settings } from "./windows/settings/Settings";

function windowMode(): "recorder" | "editor" | "settings" {
  const params = new URLSearchParams(window.location.search);
  const q = params.get("window");
  if (q === "editor" || q === "settings") return q;
  // Tauri can set data-window on body via injection later
  const attr = document.body.dataset.window;
  if (attr === "editor" || attr === "settings") return attr;
  return "recorder";
}

export default function App() {
  const initial = useMemo(() => windowMode(), []);
  const [view, setView] = useState<"recorder" | "editor" | "settings">(initial);

  if (view === "settings") {
    return <Settings onBack={() => setView("recorder")} />;
  }
  if (view === "editor") {
    return <Editor />;
  }
  return <RecorderPill onOpenSettings={() => setView("settings")} />;
}
