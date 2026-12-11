import type { ChangeEvent } from "react";

import { AppSetupLinuxInfo } from "~/renderer/modules/app-setup/AppSetup.components/AppSetupLinuxInfo/AppSetupLinuxInfo";
import { useSettingsShallow } from "~/renderer/store";

import type { AppCloseBehavior } from "~/types";
import { SettingsToggleRow } from "../SettingsToggleRow/SettingsToggleRow";
import { UpdateChannelSettingsRow } from "../UpdateChannelSettingsRow/UpdateChannelSettingsRow";

function AppSettingsCard() {
  const isLinux = window.electron?.app?.platform === "linux";
  const { settingsValue, updateSettings } = useSettingsShallow((settings) => ({
    settingsValue: settings.value,
    updateSettings: settings.update,
  }));

  const handleCloseBehaviorChange = (event: ChangeEvent<HTMLSelectElement>) => {
    void updateSettings({
      appCloseBehavior: event.target.value as AppCloseBehavior,
    });
  };

  const handleLaunchOnStartupChange = (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    void updateSettings({ appLaunchOnStartup: event.target.checked });
  };

  const handleStartMinimizedChange = (event: ChangeEvent<HTMLInputElement>) => {
    void updateSettings({ appStartMinimized: event.target.checked });
  };

  return (
    <section className="col-span-12 space-y-3">
      <p className="sr-only">Application preferences</p>

      <div className="divide-y divide-base-content/10">
        <UpdateChannelSettingsRow />
        <label className="flex items-center justify-between gap-4 py-3">
          <span className="font-semibold text-sm">When closing the window</span>
          <select
            className="select select-bordered select-sm w-48 max-w-full shrink-0"
            value={settingsValue?.appCloseBehavior ?? "exit"}
            onChange={handleCloseBehaviorChange}
          >
            <option value="exit">Exit Application</option>
            <option value="minimize-to-tray">Minimize to Tray</option>
          </select>
        </label>
        {isLinux && (
          <p className="mt-0 text-base-content/60 text-sm">
            Minimize to Tray requires system tray support in your desktop. Use
            Exit Application if your desktop does not show a Hinekora tray icon.
          </p>
        )}

        <SettingsToggleRow
          ariaLabel="Launch on startup"
          checked={!isLinux && (settingsValue?.appLaunchOnStartup ?? false)}
          disabled={isLinux}
          description={
            isLinux
              ? "Add Hinekora in your desktop's startup applications. Hinekora does not manage automatic startup on Linux."
              : undefined
          }
          label="Launch on startup"
          onChange={handleLaunchOnStartupChange}
        />

        <SettingsToggleRow
          ariaLabel="Start minimized"
          checked={settingsValue?.appStartMinimized ?? false}
          description={
            isLinux
              ? "Requires a visible system tray icon so you can reopen Hinekora."
              : undefined
          }
          label="Start minimized"
          onChange={handleStartMinimizedChange}
        />
      </div>
      <AppSetupLinuxInfo />
    </section>
  );
}

export { AppSettingsCard };
