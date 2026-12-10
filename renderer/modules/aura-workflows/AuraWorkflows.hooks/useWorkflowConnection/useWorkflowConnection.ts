import { useConnection } from "@xyflow/react";

import { useAuraWorkflows } from "../../AuraWorkflows.store/AuraWorkflows.store";
import type { WorkflowConnectionOrigin } from "../../AuraWorkflows.utils/AuraWorkflows.utils";

export function useWorkflowConnection(): WorkflowConnectionOrigin | null {
  const dragging = useConnection((connection) => connection.fromHandle);
  const pending = useAuraWorkflows((state) => state.pending);
  return dragging ?? (pending ? { nodeId: pending.id, type: "source" } : null);
}
