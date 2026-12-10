import { Fragment } from "react";

import { useAuraWorkflows } from "../../AuraWorkflows.store/AuraWorkflows.store";
import { workflowCategories } from "../../AuraWorkflows.utils/AuraWorkflows.utils";
import { WorkflowCard } from "../WorkflowCard/WorkflowCard";
import { WorkflowCardHeader } from "../WorkflowCardHeader/WorkflowCardHeader";
import { WorkflowConditionField } from "../WorkflowConditionField/WorkflowConditionField";
import { WorkflowPort } from "../WorkflowPort/WorkflowPort";

export function WorkflowOption({ id, index }: { id: string; index: number }) {
  const option = useAuraWorkflows((state) =>
    state.draft.options.find((item) => item.id === id),
  );
  if (!option) return null;
  return (
    <WorkflowCard id={id} kind="is" operator={option.operator}>
      <WorkflowCardHeader
        id={id}
        label={`${workflowCategories[option.type]} · Group ${index + 1}`}
        kind="option"
      />
      {option.conditions.map((condition, conditionIndex) => (
        <Fragment key={condition.whenId ?? "unlinked"}>
          {conditionIndex > 0 && option.operator === "or" && (
            <div className="aw-or-divider">OR</div>
          )}
          <WorkflowConditionField id={id} index={conditionIndex} />
        </Fragment>
      ))}
      {option.conditions.length > 1 && (
        <p className="aw-group-hint">
          {option.operator === "and"
            ? "All conditions must match"
            : "Any condition can match"}
        </p>
      )}
      <WorkflowPort id={id} kind="option-in" />
      <WorkflowPort id={id} kind="option" />
    </WorkflowCard>
  );
}
