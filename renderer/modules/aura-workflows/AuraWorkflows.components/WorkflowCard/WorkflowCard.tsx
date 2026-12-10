import clsx from "clsx";
import type { PropsWithChildren, SyntheticEvent } from "react";

import { useWorkflowConnection } from "../../AuraWorkflows.hooks/useWorkflowConnection/useWorkflowConnection";
import { useAuraWorkflows } from "../../AuraWorkflows.store/AuraWorkflows.store";
import {
  workflowConnectionUnavailable,
  workflowDisabledNodes,
  workflowHighlights,
} from "../../AuraWorkflows.utils/AuraWorkflows.utils";

interface WorkflowCardProps extends PropsWithChildren {
  id: string;
  kind: "when" | "is" | "use" | "preview";
  operator?: "and" | "or";
}
export function WorkflowCard({
  id,
  kind,
  operator,
  children,
}: WorkflowCardProps) {
  const draft = useAuraWorkflows((state) => state.draft);
  const selectedId = useAuraWorkflows((state) => state.selectedId);
  const select = useAuraWorkflows((state) => state.select);
  const origin = useWorkflowConnection();
  const unavailable = workflowConnectionUnavailable(draft, origin, id);
  const highlighted =
    !unavailable && workflowHighlights(draft, selectedId).nodes.has(id);
  const disabled = unavailable || workflowDisabledNodes(draft).has(id);
  const handleSelect = (event: SyntheticEvent<HTMLDivElement>) => {
    if (
      event.target instanceof Element &&
      event.target.closest(".aw-mini,.aw-port,.aw-rule-enabled")
    )
      return;
    select(id);
  };
  return (
    <div
      className={clsx("aw-node", `aw-node-${kind}`, {
        "aw-related": highlighted,
        "aw-selected": !unavailable && selectedId === id,
        "aw-disabled": disabled,
        "aw-connection-unavailable": unavailable,
        "aw-preview-card": kind === "preview",
      })}
      data-workflow-node={id}
      data-option-operator={operator}
      data-rule-node={kind === "use" || undefined}
      onClick={handleSelect}
      onFocus={handleSelect}
    >
      {children}
    </div>
  );
}
