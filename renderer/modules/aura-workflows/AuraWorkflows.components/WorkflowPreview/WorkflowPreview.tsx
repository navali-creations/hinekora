import { useProfilesShallow } from "~/renderer/store";

import { useAuraWorkflows } from "../../AuraWorkflows.store/AuraWorkflows.store";
import {
  type WorkflowSummaryToken,
  workflowPreviewId,
  workflowSummary,
} from "../../AuraWorkflows.utils/AuraWorkflows.utils";
import { WorkflowCard } from "../WorkflowCard/WorkflowCard";
import { WorkflowPort } from "../WorkflowPort/WorkflowPort";

const tokenClasses: Record<WorkflowSummaryToken["kind"], string | undefined> = {
  text: undefined,
  category: "aw-preview-condition",
  profile: "aw-preview-chip aw-preview-chip-profile",
  "profile-label": "aw-preview-profile-label",
  value: "aw-preview-chip aw-preview-chip-value",
};

export function WorkflowPreview({ id }: { id: string }) {
  const draft = useAuraWorkflows((state) => state.draft);
  const profiles = useProfilesShallow((state) => state.items);
  const select = useAuraWorkflows((state) => state.select);
  const rule = draft.rules.find((item) => item.id === id);
  if (!rule) return null;
  const tokens = workflowSummary(draft, id, profiles);
  const handleSelect = () => select(workflowPreviewId(id));
  return (
    <WorkflowCard id={workflowPreviewId(id)} kind="preview">
      <WorkflowPort id={workflowPreviewId(id)} kind="preview-in" />
      <button
        type="button"
        className="aw-preview-text"
        aria-label={tokens.map((token) => token.text).join("")}
        onClick={handleSelect}
      >
        {tokens.map((token, tokenIndex) => (
          <span key={tokenIndex} className={tokenClasses[token.kind]}>
            {token.text}
          </span>
        ))}
      </button>
    </WorkflowCard>
  );
}
