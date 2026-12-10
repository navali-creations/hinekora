import type { Node, NodeProps } from "@xyflow/react";

import { WorkflowOption } from "../WorkflowOption/WorkflowOption";
import { WorkflowPreview } from "../WorkflowPreview/WorkflowPreview";
import { WorkflowRule } from "../WorkflowRule/WorkflowRule";
import { WorkflowWhen } from "../WorkflowWhen/WorkflowWhen";

export type WorkflowFlowNode = Node<
  {
    kind: "when" | "option" | "rule" | "preview";
    index: number;
    ruleId?: string;
  },
  "workflow"
>;
export function WorkflowNode({ id, data }: NodeProps<WorkflowFlowNode>) {
  if (data.kind === "when") return <WorkflowWhen id={id} index={data.index} />;
  if (data.kind === "option")
    return <WorkflowOption id={id} index={data.index} />;
  if (data.kind === "rule") return <WorkflowRule id={id} index={data.index} />;
  return <WorkflowPreview id={data.ruleId!} />;
}
