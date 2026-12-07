import { useSettingsShallow } from "~/renderer/store";

import type { AppSettings } from "~/types";
import { useManagedRecorderSettingsDisabled } from "../../ManagedRecorder.hooks/useManagedRecorderSettingsDisabled/useManagedRecorderSettingsDisabled";
import { ManagedRecorderSettingsToggle } from "../ManagedRecorderSettingsToggle/ManagedRecorderSettingsToggle";

type OverlayCaptureSettingKey =
  | "recordingHideOverlaysFromRecording"
  | "recordingHideOverlaysFromRewind";

interface ManagedRecorderOverlayCaptureToggleProps {
  ariaLabel: string;
  helpText: string;
  label: string;
  settingKey: OverlayCaptureSettingKey;
  tooltipPlacement?: "bottom" | "top";
}

function ManagedRecorderOverlayCaptureToggle({
  ariaLabel,
  helpText,
  label,
  settingKey,
  tooltipPlacement = "bottom",
}: ManagedRecorderOverlayCaptureToggleProps) {
  const disabled = useManagedRecorderSettingsDisabled();
  const supportsExclusion =
    window.electron?.managedRecorder?.supportsOverlayCaptureExclusion !== false;
  const { overlayCaptureProtectionEnabled, updateSettings } =
    useSettingsShallow((settings) => ({
      overlayCaptureProtectionEnabled: settings.value?.[settingKey] ?? true,
      updateSettings: settings.update,
    }));

  const handleOverlayCaptureProtectionChange = (checked: boolean) => {
    const nextSettings: Partial<AppSettings> =
      settingKey === "recordingHideOverlaysFromRecording"
        ? { recordingHideOverlaysFromRecording: checked }
        : { recordingHideOverlaysFromRewind: checked };

    void updateSettings(nextSettings);
  };

  return (
    <ManagedRecorderSettingsToggle
      ariaLabel={ariaLabel}
      checked={supportsExclusion && overlayCaptureProtectionEnabled}
      disabled={disabled || !supportsExclusion}
      helpText={
        supportsExclusion
          ? helpText
          : "Screen capture on Linux includes Hinekora overlays. Choose the game window to keep them out of recordings."
      }
      label={label}
      onChange={handleOverlayCaptureProtectionChange}
      tooltipPlacement={tooltipPlacement}
    />
  );
}

export { ManagedRecorderOverlayCaptureToggle };
