import type { ChangeEvent } from "react";

import { useProfilesShallow } from "~/renderer/store";

import { useAuraWorkflows } from "../../AuraWorkflows.store/AuraWorkflows.store";
import { WorkflowCard } from "../WorkflowCard/WorkflowCard";
import { WorkflowCardHeader } from "../WorkflowCardHeader/WorkflowCardHeader";
import { WorkflowPort } from "../WorkflowPort/WorkflowPort";

export function WorkflowRule({ id, index }: { id: string; index: number }) {
  const rule = useAuraWorkflows((state) =>
    state.draft.rules.find((item) => item.id === id),
  );
  const edit = useAuraWorkflows((state) => state.edit);
  const select = useAuraWorkflows((state) => state.select);
  const profiles = useProfilesShallow((state) => state.items);
  if (!rule) return null;
  const handleProfileChange = (event: ChangeEvent<HTMLSelectElement>) => {
    const value = event.currentTarget.value;
    edit((draft) => {
      draft.rules.find((item) => item.id === id)!.profileId = value || null;
    });
  };
  const handleEnabledChange = (event: ChangeEvent<HTMLInputElement>) => {
    const enabled = event.currentTarget.checked;
    edit((draft) => {
      draft.rules.find((item) => item.id === id)!.enabled = enabled;
    });
    if (!enabled) select(null);
  };
  return (
    <WorkflowCard id={id} kind="use">
      <label className="aw-rule-enabled">
        <input
          type="checkbox"
          aria-label={`Rule ${index + 1} enabled`}
          checked={rule.enabled}
          onChange={handleEnabledChange}
        />
        Enabled
      </label>
      <WorkflowCardHeader id={id} label={`Rule ${index + 1}`} kind="rule" />
      <select
        className="select select-sm w-full min-w-0 nodrag nowheel"
        aria-label={`Rule ${index + 1} profile`}
        value={rule.profileId ?? ""}
        onChange={handleProfileChange}
      >
        <option value="">Select a profile</option>
        {rule.profileId &&
          !profiles.some((profile) => profile.id === rule.profileId) && (
            <option value={rule.profileId} disabled>
              Profile removed
            </option>
          )}
        {profiles.map((profile) => (
          <option key={profile.id} value={profile.id}>
            {profile.name}
          </option>
        ))}
      </select>
      <p className="aw-rule-hint">
        {rule.optionIds.length}{" "}
        {rule.optionIds.length === 1
          ? "group"
          : `groups · ${rule.operator === "and" ? "all must match" : "any can match"}`}
      </p>
      <WorkflowPort id={id} kind="rule" />
      <WorkflowPort id={id} kind="preview-out" />
    </WorkflowCard>
  );
}
