import type { ReactNode } from "react";
import { DoubleBezel } from "../../ui/DoubleBezel";
import { Segmented } from "../../ui/Segmented";
import { IslandButton } from "../../ui/IslandButton";
import { useAppStore } from "../../store/appStore";
import type { ExportPreset, ExportQuality } from "../../core/project/schema";
import { ArrowLeft } from "@phosphor-icons/react";
import { persistSettings } from "../../lib/settingsStore";

export function Settings({ onBack }: { onBack: () => void }) {
  const { settings, setSettings } = useAppStore();

  const done = () => {
    void persistSettings();
    onBack();
  };

  return (
    <div className="min-h-[100dvh] overflow-auto bg-canvas p-8">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={done}
            className="rounded-full border border-white/10 p-2 text-white/70 hover:text-white"
          >
            <ArrowLeft size={16} weight="light" />
          </button>
          <div>
            <div className="text-[10px] uppercase tracking-[0.2em] text-white/40">Settings</div>
            <div className="text-xl text-white">Recording & export</div>
          </div>
        </div>

        <DoubleBezel>
          <div className="space-y-4 p-5">
            <Row label="Record FPS">
              <Segmented<"30" | "60">
                value={String(settings.recordFps) as "30" | "60"}
                onChange={(v) => setSettings({ recordFps: Number(v) as 30 | 60 })}
                options={[
                  { value: "30", label: "30" },
                  { value: "60", label: "60" },
                ]}
              />
            </Row>
            <Row label="Default export">
              <Segmented<ExportPreset>
                value={settings.defaultExportPreset}
                onChange={(defaultExportPreset) => setSettings({ defaultExportPreset })}
                options={[
                  { value: "1080p", label: "1080p" },
                  { value: "2k", label: "2K" },
                  { value: "4k", label: "4K" },
                ]}
              />
            </Row>
            <Row label="Export FPS">
              <Segmented<"30" | "60">
                value={String(settings.defaultExportFps) as "30" | "60"}
                onChange={(v) => setSettings({ defaultExportFps: Number(v) as 30 | 60 })}
                options={[
                  { value: "30", label: "30" },
                  { value: "60", label: "60" },
                ]}
              />
            </Row>
            <Row label="Quality">
              <Segmented<ExportQuality>
                value={settings.defaultQuality}
                onChange={(defaultQuality) => setSettings({ defaultQuality })}
                options={[
                  { value: "low", label: "Low" },
                  { value: "standard", label: "Std" },
                  { value: "high", label: "High" },
                ]}
              />
            </Row>
            <Row label="Countdown">
              <input
                type="number"
                min={0}
                max={10}
                className="w-20 rounded-full border border-white/10 bg-black/40 px-3 py-1.5 text-sm"
                value={settings.countdown}
                onChange={(e) => setSettings({ countdown: Number(e.target.value) })}
              />
            </Row>
            <Row label="Hotkey">
              <input
                className="w-56 rounded-full border border-white/10 bg-black/40 px-3 py-1.5 text-sm"
                value={settings.hotkey}
                onChange={(e) => setSettings({ hotkey: e.target.value })}
              />
            </Row>
            <label className="flex items-center gap-2 text-sm text-white/70">
              <input
                type="checkbox"
                checked={settings.hideAppWhileRecording}
                onChange={(e) => setSettings({ hideAppWhileRecording: e.target.checked })}
              />
              Hide app while recording
            </label>
          </div>
        </DoubleBezel>

        <DoubleBezel>
          <div className="space-y-3 p-5">
            <div className="text-[10px] uppercase tracking-[0.2em] text-white/40">
              Advanced zoom
            </div>
            {(
              [
                ["leadIn", "Lead-in (s)"],
                ["holdAfter", "Hold after (s)"],
                ["mergeGap", "Merge gap (s)"],
                ["defaultScale", "Default scale"],
                ["zoomInSec", "Zoom-in time"],
                ["zoomOutSec", "Zoom-out time"],
                ["deadzone", "Pan deadzone"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center justify-between gap-4 text-sm">
                <span className="text-white/60">{label}</span>
                <input
                  type="number"
                  step={0.05}
                  className="w-24 rounded-full border border-white/10 bg-black/40 px-3 py-1.5"
                  value={settings.zoomParams[key]}
                  onChange={(e) =>
                    setSettings({
                      zoomParams: {
                        ...settings.zoomParams,
                        [key]: Number(e.target.value),
                      },
                    })
                  }
                />
              </label>
            ))}
          </div>
        </DoubleBezel>

        <IslandButton variant="primary" onClick={done}>
          Done
        </IslandButton>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span className="text-sm text-white/60">{label}</span>
      {children}
    </div>
  );
}
