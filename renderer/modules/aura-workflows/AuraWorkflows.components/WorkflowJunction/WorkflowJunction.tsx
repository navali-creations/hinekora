import { useInternalNode } from "@xyflow/react";

import { WorkflowOperator } from "../WorkflowOperator/WorkflowOperator";

export function WorkflowJunction({
  id,
  kind,
}: {
  id: string;
  kind: "option" | "rule";
}) {
  const node = useInternalNode(id);
  if (!node) return null;
  const position = node.internals.positionAbsolute;
  return (
    <WorkflowOperator
      id={id}
      kind={kind}
      x={position.x - 44}
      y={position.y + (node.measured.height ?? 100) / 2}
    />
  );
}
