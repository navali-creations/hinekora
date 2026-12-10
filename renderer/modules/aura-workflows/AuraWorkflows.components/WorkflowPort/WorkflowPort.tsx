import { Handle, Position } from "@xyflow/react";
import type { KeyboardEvent, MouseEvent } from "react";

import { useWorkflowConnection } from "../../AuraWorkflows.hooks/useWorkflowConnection/useWorkflowConnection";
import { useAuraWorkflows } from "../../AuraWorkflows.store/AuraWorkflows.store";
import {
  workflowCategories,
  workflowConnectionUnavailable,
} from "../../AuraWorkflows.utils/AuraWorkflows.utils";

interface WorkflowPortProps {
  id: string;
  kind: "when" | "option" | "option-in" | "rule" | "preview-out" | "preview-in";
}
export function WorkflowPort({ id, kind }: WorkflowPortProps) {
  const pending = useAuraWorkflows((state) => state.pending);
  const draft = useAuraWorkflows((state) => state.draft);
  const connect = useAuraWorkflows((state) => state.connect);
  const origin = useWorkflowConnection();
  const out = kind === "when" || kind === "option" || kind === "preview-out";
  const preview = kind === "preview-out" || kind === "preview-in";
  const whenIndex = draft.whens.findIndex((when) => when.id === id);
  const optionIndex = draft.options.findIndex((option) => option.id === id);
  const ruleIndex = draft.rules.findIndex((rule) => rule.id === id);
  const category = draft.options[optionIndex]?.type;
  const label =
    kind === "when"
      ? `Connect Condition ${whenIndex + 1} to an Is option`
      : kind === "rule"
        ? `Connect an Is option to Rule ${ruleIndex + 1}`
        : kind === "option"
          ? `Connect group ${optionIndex + 1} to a profile`
          : `Connect a ${category ? workflowCategories[category].toLowerCase() : "matching"} condition to group ${optionIndex + 1}`;
  const incompatible = workflowConnectionUnavailable(draft, origin, id);
  const handleConnect = (
    event: MouseEvent<HTMLDivElement> | KeyboardEvent<HTMLDivElement>,
  ) => {
    event.stopPropagation();
    if (!preview && !incompatible)
      connect(kind as "when" | "option" | "option-in" | "rule", id);
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    handleConnect(event);
  };
  return (
    <Handle
      id={kind}
      type={out ? "source" : "target"}
      position={out ? Position.Right : Position.Left}
      className={`aw-port aw-port-${out ? "out" : "in"}`}
      isConnectable={!preview && !incompatible}
      role={preview ? undefined : "button"}
      tabIndex={preview ? -1 : 0}
      aria-disabled={preview || incompatible}
      aria-label={label}
      aria-pressed={
        out ? pending?.kind === kind && pending.id === id : undefined
      }
      onClick={handleConnect}
      onKeyDown={handleKeyDown}
    />
  );
}
