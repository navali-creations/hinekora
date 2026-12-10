import type { ChangeEvent } from "react";

import { useProfilesShallow } from "~/renderer/store";

import { useAuraWorkflows } from "../../AuraWorkflows.store/AuraWorkflows.store";

export function WorkflowFooter() {
  const fallback = useAuraWorkflows((state) => state.draft.fallbackProfileId);
  const edit = useAuraWorkflows((state) => state.edit);
  const error = useAuraWorkflows((state) => state.error);
  const sourceError = useAuraWorkflows((state) => state.sourceError);
  const notice = useAuraWorkflows((state) => state.notice);
  const profiles = useProfilesShallow((state) => state.items);
  const handleFallbackChange = (event: ChangeEvent<HTMLSelectElement>) => {
    const value = event.currentTarget.value;
    edit((draft) => {
      draft.fallbackProfileId = value || null;
    });
  };
  return (
    <footer className="aw-footer">
      <label className="aw-fallback">
        Otherwise use
        <select
          className="select select-sm w-full min-w-0 nodrag nowheel"
          aria-label="Fallback profile"
          value={fallback ?? ""}
          onChange={handleFallbackChange}
        >
          <option value="">Keep current profile</option>
          {fallback && !profiles.some((profile) => profile.id === fallback) && (
            <option value={fallback} disabled>
              Profile removed
            </option>
          )}
          {profiles.map((profile) => (
            <option key={profile.id} value={profile.id}>
              {profile.name}
            </option>
          ))}
        </select>
      </label>
      <p
        className={error || sourceError ? "aw-status aw-error" : "aw-status"}
        role={error || sourceError ? "alert" : "status"}
      >
        {error ?? sourceError ?? notice}
      </p>
    </footer>
  );
}
