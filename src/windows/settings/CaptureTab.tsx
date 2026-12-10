import type { ReactNode } from "react";
import { Keyboard } from "@phosphor-icons/react";
import { Segmented } from "../../ui/Segmented";
import { ToggleSwitch } from "../../ui/ToggleSwitch";
import { useAppStore, type RecordResolution } from "../../store/appStore";
import { formatCaptureSizeLabel } from "../../core/capture/resolution";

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

export function CaptureTab() {
  const { settings, setSettings, displays, selectedDisplayId } = useAppStore();
  const selected =
    displays.find((d) => d.id === selectedDisplayId) ??
    displays.find((d) => d.isPrimary) ??
    displays[0];
  const sizeHint = selected
    ? formatCaptureSizeLabel(selected.width, selected.height, settings.recordResolution)
    : "Select a display to preview output size";

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-text-primary">
          Capture Behavior
        </h2>
        <p className="mt-1 text-[12px] text-text-muted">
          Configure screen capture resolution, frame rate, countdown timing, and global triggers.
        </p>
      </div>

      <div className="divide-y divide-hairline rounded-xl border border-hairline bg-surface/80">
        <PrefRow
          label="Capture Resolution"
          description={`Encode size (downscale only, keeps aspect). Preview: ${sizeHint}`}
        >
          <Segmented<RecordResolution>
            size="sm"
            value={settings.recordResolution}
            onChange={(recordResolution) => setSettings({ recordResolution })}
            options={[
              { value: "native", label: "Native" },
              { value: "1440p", label: "1440p" },
              { value: "1080p", label: "1080p" },
              { value: "720p", label: "720p" },
            ]}
          />
        </PrefRow>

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

        <PrefRow label="Pre-Roll Countdown" description="Seconds to wait before capture begins.">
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
  );
}
