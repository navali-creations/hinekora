import type { ChangeEvent } from "react";

import { AuraProfileActionDialog } from "~/renderer/modules/crop-editor/CropEditor.components/AuraProfileActionDialog/AuraProfileActionDialog";
import { AuraProfileActionsMenu } from "~/renderer/modules/crop-editor/CropEditor.components/AuraProfileActionsMenu/AuraProfileActionsMenu";
import { useAuraProfileKeyboardShortcuts } from "~/renderer/modules/crop-editor/CropEditor.hooks/useAuraProfileKeyboardShortcuts/useAuraProfileKeyboardShortcuts";
import { getSelectedProfile } from "~/renderer/modules/crop-editor/CropEditor.utils/CropEditor.utils";
import { ProfileMutationError } from "~/renderer/modules/profiles/Profiles.components/ProfileMutationError/ProfileMutationError";
import { useProfilesShallow } from "~/renderer/store";

function CropEditorActions() {
  const { profileItems, selectedProfileId, selectProfile } = useProfilesShallow(
    (profiles) => ({
      profileItems: profiles.items,
      selectedProfileId: profiles.selectedProfileId,
      selectProfile: profiles.select,
    }),
  );
  const auraProfiles = profileItems;
  const profile = getSelectedProfile(profileItems, selectedProfileId);

  useAuraProfileKeyboardShortcuts();

  const handleProfileChange = (event: ChangeEvent<HTMLSelectElement>) => {
    selectProfile(event.currentTarget.value);
  };

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <ProfileMutationError className="max-w-64" />
      <select
        aria-label="Aura profile"
        className="select select-bordered select-sm no-drag w-[min(180px,38vw)]"
        data-onboarding="aura-profile-select"
        disabled={auraProfiles.length === 0}
        value={profile?.id ?? ""}
        onChange={handleProfileChange}
      >
        {auraProfiles.length === 0 ? (
          <option value="">No profiles</option>
        ) : (
          auraProfiles.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))
        )}
      </select>
      <AuraProfileActionsMenu />
      <AuraProfileActionDialog />
    </div>
  );
}

export { CropEditorActions };
