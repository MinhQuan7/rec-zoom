import { useState, type ReactNode } from "react";
import {
  ArrowCounterClockwise,
  ArrowLeft,
  Export as ExportIcon,
  Keyboard,
  SlidersHorizontal,
  VideoCamera,
} from "@phosphor-icons/react";
import { BrandMark } from "../../ui/BrandMark";
import { Segmented } from "../../ui/Segmented";
import { IslandButton } from "../../ui/IslandButton";
import { StudioSlider } from "../../ui/StudioSlider";
import { ToggleSwitch } from "../../ui/ToggleSwitch";
import { useAppStore } from "../../store/appStore";
import {
  DEFAULT_ZOOM_PARAMS,
  type ExportPreset,
  type ExportQuality,
} from "../../core/project/schema";
import { persistSettings } from "../../lib/settingsStore";

type TabId = "capture" | "export" | "zoom";

const TABS: { id: TabId; label: string; icon: ReactNode }[] = [
  { id: "capture", label: "Capture", icon: <VideoCamera size={15} weight="regular" /> },
  { id: "export", label: "Export Defaults", icon: <ExportIcon size={15} weight="regular" /> },
  { id: "zoom", label: "Auto-Zoom", icon: <SlidersHorizontal size={15} weight="regular" /> },
];

export function Settings({ onBack }: { onBack: () => void }) {
  const { settings, setSettings } = useAppStore();
  const [tab, setTab] = useState<TabId>("capture");

  const done = () => {
    void persistSettings();
    onBack();
  };

  return (
    <div className="flex h-[100dvh] flex-col bg-canvas text-text-primary">
      {/* Top Preferences Bar */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-hairline bg-surface px-4">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            title="Back to Recorder"
            onClick={done}
            className="fluid flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-hairline bg-panel text-text-secondary hover:border-hairline-strong hover:bg-panel-raised hover:text-text-primary"
          >
            <ArrowLeft size={14} weight="regular" />
          </button>
          <BrandMark size={16} />
          <h1 className="text-[13px] font-semibold tracking-[-0.01em] text-text-primary">
            Studio Settings
          </h1>
        </div>

        <IslandButton variant="primary" size="sm" onClick={done}>
          Save & Close
        </IslandButton>
      </header>

      {/* Mobile / Narrow Tab Strip */}
      <div className="border-b border-hairline bg-surface/60 px-4 py-2 sm:hidden">
        <Segmented<TabId>
          fullWidth
          size="sm"
          value={tab}
          onChange={setTab}
          options={TABS.map((t) => ({ value: t.id, label: t.label }))}
        />
      </div>

      {/* Main Split Preferences Shell */}
      <div className="grid min-h-0 flex-1 grid-cols-1 sm:grid-cols-[192px_minmax(0,1fr)]">
        {/* Left Sidebar Navigation Rail */}
        <nav className="hidden flex-col gap-1 border-r border-hairline bg-surface/60 p-2.5 sm:flex">
          {TABS.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`fluid flex h-8 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-[12px] font-medium ${
                  active
                    ? "bg-panel-raised text-text-primary shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ring-1 ring-hairline-strong"
                    : "text-text-secondary hover:bg-white/[0.04] hover:text-text-primary"
                }`}
              >
                <span className={active ? "text-accent" : "text-text-muted"}>{item.icon}</span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right Preference Content Pane */}
        <main className="app-scroll-y p-5 sm:p-6">
          <div className="mx-auto max-w-xl">
            {tab === "capture" ? (
              <div className="space-y-5">
                <div>
                  <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-text-primary">
                    Capture Behavior
                  </h2>
                  <p className="mt-1 text-[12px] text-text-muted">
                    Configure screen capture frame rate, countdown timing, and global triggers.
                  </p>
                </div>

                <div className="divide-y divide-hairline rounded-xl border border-hairline bg-surface/80">
                  <PrefRow
                    label="Recording Frame Rate"
                    description="60 FPS yields smoother cursor motion and zoom curves."
                  >
                    <Segmented<"30" | "60">
                      size="sm"
                      value={String(settings.recordFps) as "30" | "60"}
                      onChange={(v) => setSettings({ recordFps: Number(v) as 30 | 60 })}
                      options={[
                        { value: "30", label: "30 FPS" },
                        { value: "60", label: "60 FPS" },
                      ]}
                    />
                  </PrefRow>

                  <PrefRow
                    label="Pre-Roll Countdown"
                    description="Seconds to wait before capture begins."
                  >
                    <Segmented<"0" | "3" | "5" | "10">
                      size="sm"
                      value={
                        (["0", "3", "5", "10"].includes(String(settings.countdown))
                          ? String(settings.countdown)
                          : "3") as "0" | "3" | "5" | "10"
                      }
                      onChange={(v) => setSettings({ countdown: Number(v) })}
                      options={[
                        { value: "0", label: "Off" },
                        { value: "3", label: "3s" },
                        { value: "5", label: "5s" },
                        { value: "10", label: "10s" },
                      ]}
                    />
                  </PrefRow>

                  <PrefRow
                    label="Global Shortcut"
                    description="Accelerator string to start or stop recording."
                  >
                    <div className="relative flex items-center">
                      <Keyboard
                        size={14}
                        className="pointer-events-none absolute left-2.5 text-text-muted"
                      />
                      <input
                        type="text"
                        className="h-8 w-52 rounded-lg border border-hairline bg-canvas/85 pr-2.5 pl-8 font-mono text-[11px] text-text-primary outline-none focus:border-accent/70 focus:ring-2 focus:ring-accent/25"
                        value={settings.hotkey}
                        onChange={(e) => setSettings({ hotkey: e.target.value })}
                      />
                    </div>
                  </PrefRow>

                  <div className="px-4 py-3.5">
                    <ToggleSwitch
                      checked={settings.hideAppWhileRecording}
                      onChange={(hideAppWhileRecording) => setSettings({ hideAppWhileRecording })}
                      label="Minimize RecZoom while recording"
                      description="Minimizes the studio to the taskbar during capture. When off, the window stays visible for Pause/Stop and is excluded from the video feed only while recording."
                    />
                  </div>
                </div>
              </div>
            ) : null}

            {tab === "export" ? (
              <div className="space-y-5">
                <div>
                  <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-text-primary">
                    Export Defaults
                  </h2>
                  <p className="mt-1 text-[12px] text-text-muted">
                    Default presets pre-selected whenever you open the Export Video dialog.
                  </p>
                </div>

                <div className="divide-y divide-hairline rounded-xl border border-hairline bg-surface/80">
                  <PrefRow
                    label="Default Resolution"
                    description="Target output dimensions for exported MP4 files."
                  >
                    <Segmented<ExportPreset>
                      size="sm"
                      value={settings.defaultExportPreset}
                      onChange={(defaultExportPreset) => setSettings({ defaultExportPreset })}
                      options={[
                        { value: "1080p", label: "1080p" },
                        { value: "2k", label: "2K" },
                        { value: "4k", label: "4K" },
                      ]}
                    />
                  </PrefRow>

                  <PrefRow
                    label="Export Frame Rate"
                    description="Output framerate for rendered videos."
                  >
                    <Segmented<"30" | "60">
                      size="sm"
                      value={String(settings.defaultExportFps) as "30" | "60"}
                      onChange={(v) => setSettings({ defaultExportFps: Number(v) as 30 | 60 })}
                      options={[
                        { value: "30", label: "30 FPS" },
                        { value: "60", label: "60 FPS" },
                      ]}
                    />
                  </PrefRow>

                  <PrefRow
                    label="Encoding Quality"
                    description="Balances file size against text sharpness."
                  >
                    <Segmented<ExportQuality>
                      size="sm"
                      value={settings.defaultQuality}
                      onChange={(defaultQuality) => setSettings({ defaultQuality })}
                      options={[
                        { value: "low", label: "Compact" },
                        { value: "standard", label: "Standard" },
                        { value: "high", label: "Studio" },
                      ]}
                    />
                  </PrefRow>
                </div>
              </div>
            ) : null}

            {tab === "zoom" ? (
              <div className="space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-text-primary">
                      Auto-Zoom Camera Engine
                    </h2>
                    <p className="mt-1 text-[12px] text-text-muted">
                      Fine-tune how RecZoom detects clicks, eases camera motion, and merges nearby
                      actions.
                    </p>
                  </div>
                  <IslandButton
                    variant="ghost"
                    size="sm"
                    onClick={() => setSettings({ zoomParams: { ...DEFAULT_ZOOM_PARAMS } })}
                    icon={<ArrowCounterClockwise size={13} />}
                  >
                    Reset
                  </IslandButton>
                </div>

                <div className="space-y-4 rounded-xl border border-hairline bg-surface/80 p-4">
                  <StudioSlider
                    label="Default Zoom Scale"
                    value={settings.zoomParams.defaultScale}
                    min={1.25}
                    max={3.0}
                    step={0.05}
                    defaultValue={DEFAULT_ZOOM_PARAMS.defaultScale}
                    format={(v) => `${v.toFixed(2)}×`}
                    onChange={(defaultScale) =>
                      setSettings({ zoomParams: { ...settings.zoomParams, defaultScale } })
                    }
                  />
                  <StudioSlider
                    label="Lead-In Time"
                    value={settings.zoomParams.leadIn}
                    min={0.1}
                    max={2.0}
                    step={0.05}
                    defaultValue={DEFAULT_ZOOM_PARAMS.leadIn}
                    format={(v) => `${v.toFixed(2)}s`}
                    onChange={(leadIn) =>
                      setSettings({ zoomParams: { ...settings.zoomParams, leadIn } })
                    }
                  />
                  <StudioSlider
                    label="Hold After Action"
                    value={settings.zoomParams.holdAfter}
                    min={0.3}
                    max={4.0}
                    step={0.1}
                    defaultValue={DEFAULT_ZOOM_PARAMS.holdAfter}
                    format={(v) => `${v.toFixed(2)}s`}
                    onChange={(holdAfter) =>
                      setSettings({ zoomParams: { ...settings.zoomParams, holdAfter } })
                    }
                  />
                  <StudioSlider
                    label="Action Merge Gap"
                    value={settings.zoomParams.mergeGap}
                    min={0.5}
                    max={5.0}
                    step={0.1}
                    defaultValue={DEFAULT_ZOOM_PARAMS.mergeGap}
                    format={(v) => `${v.toFixed(2)}s`}
                    onChange={(mergeGap) =>
                      setSettings({ zoomParams: { ...settings.zoomParams, mergeGap } })
                    }
                  />
                  <StudioSlider
                    label="Zoom-In Duration"
                    value={settings.zoomParams.zoomInSec}
                    min={0.2}
                    max={1.8}
                    step={0.05}
                    defaultValue={DEFAULT_ZOOM_PARAMS.zoomInSec}
                    format={(v) => `${v.toFixed(2)}s`}
                    onChange={(zoomInSec) =>
                      setSettings({ zoomParams: { ...settings.zoomParams, zoomInSec } })
                    }
                  />
                  <StudioSlider
                    label="Zoom-Out Duration"
                    value={settings.zoomParams.zoomOutSec}
                    min={0.2}
                    max={2.0}
                    step={0.05}
                    defaultValue={DEFAULT_ZOOM_PARAMS.zoomOutSec}
                    format={(v) => `${v.toFixed(2)}s`}
                    onChange={(zoomOutSec) =>
                      setSettings({ zoomParams: { ...settings.zoomParams, zoomOutSec } })
                    }
                  />
                  <StudioSlider
                    label="Cursor Pan Deadzone"
                    value={settings.zoomParams.deadzone}
                    min={0.1}
                    max={0.95}
                    step={0.05}
                    defaultValue={DEFAULT_ZOOM_PARAMS.deadzone}
                    format={(v) => `${Math.round(v * 100)}%`}
                    onChange={(deadzone) =>
                      setSettings({ zoomParams: { ...settings.zoomParams, deadzone } })
                    }
                  />
                </div>
              </div>
            ) : null}
          </div>
        </main>
      </div>
    </div>
  );
}

function PrefRow({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium text-text-primary">{label}</div>
        {description ? (
          <div className="mt-0.5 text-[11px] leading-snug text-text-muted">{description}</div>
        ) : null}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}
