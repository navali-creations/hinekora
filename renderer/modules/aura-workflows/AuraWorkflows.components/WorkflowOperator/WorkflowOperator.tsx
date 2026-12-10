import type { MouseEvent } from "react";

import type { AuraWorkflowOperator } from "~/types";
import { useAuraWorkflows } from "../../AuraWorkflows.store/AuraWorkflows.store";

export function WorkflowOperator({
  id,
  kind,
  x,
  y,
}: {
  id: string;
  kind: "option" | "rule";
  x: number;
  y: number;
}) {
  const operator = useAuraWorkflows(
    (state) =>
      (kind === "option" ? state.draft.options : state.draft.rules).find(
        (item) => item.id === id,
      )?.operator,
  );
  const edit = useAuraWorkflows((state) => state.edit);
  const handleChange = (event: MouseEvent<HTMLButtonElement>) => {
    const value = event.currentTarget.dataset.operator as AuraWorkflowOperator;
    edit((draft) => {
      const target = (kind === "option" ? draft.options : draft.rules).find(
        (item) => item.id === id,
      );
      if (target) target.operator = value;
    });
  };
  return (
    <div
      className="aw-segment nodrag nopan"
      style={{ left: x, top: y }}
      role="group"
      aria-label={`${kind === "rule" ? "Rule groups" : "Group conditions"} operator`}
    >
      <button
        type="button"
        data-operator="and"
        aria-pressed={operator === "and"}
        onClick={handleChange}
      >
        AND
      </button>
      <button
        type="button"
        data-operator="or"
        aria-pressed={operator === "or"}
        onClick={handleChange}
      >
        OR
      </button>
    </div>
  );
}
