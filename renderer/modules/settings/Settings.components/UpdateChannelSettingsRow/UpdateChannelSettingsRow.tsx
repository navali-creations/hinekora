import { type ChangeEvent, useId } from "react";

import { useSettingsShallow } from "~/renderer/store";

function UpdateChannelSettingsRow() {
  const id = useId();
  const { channel, error, updatePreference } = useSettingsShallow(
    (settings) => ({
      channel: settings.value?.appUpdateChannel ?? "stable",
      error: settings.preferenceErrors.appUpdateChannel,
      updatePreference: settings.updatePreference,
    }),
  );

  const handleChannelChange = (event: ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    if (value === "stable" || value === "beta") {
      void updatePreference("appUpdateChannel", value);
    }
  };

  return (
    <fieldset className="space-y-2 py-3" aria-describedby={`${id}-hint`}>
      <legend className="pt-3 font-semibold text-sm">Update channel</legend>
      <p id={`${id}-hint`} className="text-base-content/60 text-sm">
        Beta includes preview releases that may be less stable. Restart Hinekora
        after changing channels. Switching to Stable waits for a newer stable
        release.
      </p>
      <div className="flex gap-6">
        <label
          className="flex items-center gap-2 py-1"
          htmlFor={`${id}-stable`}
        >
          <input
            id={`${id}-stable`}
            className="radio radio-sm"
            type="radio"
            name={`${id}-channel`}
            value="stable"
            checked={channel === "stable"}
            onChange={handleChannelChange}
          />
          Stable
        </label>
        <label className="flex items-center gap-2 py-1" htmlFor={`${id}-beta`}>
          <input
            id={`${id}-beta`}
            className="radio radio-sm"
            type="radio"
            name={`${id}-channel`}
            value="beta"
            checked={channel === "beta"}
            onChange={handleChannelChange}
          />
          Beta
        </label>
      </div>
      {error && (
        <p role="alert" className="text-error text-sm">
          {error}
        </p>
      )}
    </fieldset>
  );
}

export { UpdateChannelSettingsRow };
