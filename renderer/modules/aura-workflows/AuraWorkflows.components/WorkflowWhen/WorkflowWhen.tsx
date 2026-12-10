import type { ChangeEvent } from "react";

import type { AuraWorkflowCategory } from "~/types";
import { useAuraWorkflows } from "../../AuraWorkflows.store/AuraWorkflows.store";
import { workflowCategories } from "../../AuraWorkflows.utils/AuraWorkflows.utils";
import { WorkflowCard } from "../WorkflowCard/WorkflowCard";
import { WorkflowCardHeader } from "../WorkflowCardHeader/WorkflowCardHeader";
import { WorkflowPort } from "../WorkflowPort/WorkflowPort";

export function WorkflowWhen({ id, index }: { id: string; index: number }) {
  const when = useAuraWorkflows((state) =>
    state.draft.whens.find((item) => item.id === id),
  );
  const changeCategory = useAuraWorkflows((state) => state.changeCategory);
  if (!when) return null;
  const handleChange = (event: ChangeEvent<HTMLSelectElement>) =>
    changeCategory(id, event.currentTarget.value as AuraWorkflowCategory);
  return (
    <WorkflowCard id={id} kind="when">
      <WorkflowCardHeader
        id={id}
        label={`Condition ${index + 1}`}
        kind="when"
      />
      <select
        className="select select-sm w-full min-w-0 nodrag nowheel"
        aria-label={`Condition ${index + 1} category`}
        value={when.type}
        onChange={handleChange}
      >
        {Object.entries(workflowCategories).map(([type, label]) => (
          <option key={type} value={type}>
            {label}
          </option>
        ))}
      </select>
      <WorkflowPort id={id} kind="when" />
    </WorkflowCard>
  );
}
