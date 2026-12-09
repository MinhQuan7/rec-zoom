import { useEffect, useMemo, useState } from "react";
import { RecorderPill } from "./windows/recorder/RecorderPill";
import { Editor } from "./windows/editor/Editor";
import { Settings } from "./windows/settings/Settings";
import { applyDefaultWindowLayout } from "./lib/windowLayout";

function windowMode(): "recorder" | "editor" | "settings" {
  const params = new URLSearchParams(window.location.search);
  const q = params.get("window");
  if (q === "editor" || q === "settings") return q;
  return "recorder";
}

export default function App() {
  const initial = useMemo(() => windowMode(), []);
  const [view, setView] = useState<"recorder" | "editor" | "settings">(initial);

  useEffect(() => {
    void applyDefaultWindowLayout(view);
  }, [view]);

  if (view === "settings") {
    return <Settings onBack={() => setView("recorder")} />;
  }
  if (view === "editor") {
    return <Editor onBackToRecorder={() => setView("recorder")} />;
  }
  return (
    <RecorderPill
      onOpenSettings={() => setView("settings")}
      onOpenEditor={() => setView("editor")}
    />
  );
}
