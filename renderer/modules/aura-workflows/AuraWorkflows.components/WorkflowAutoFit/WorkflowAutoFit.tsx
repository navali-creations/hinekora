import { useNodesInitialized, useReactFlow } from "@xyflow/react";
import { useEffect, useRef } from "react";

import { useAuraWorkflows } from "../../AuraWorkflows.store/AuraWorkflows.store";
import { workflowFitBounds } from "../../AuraWorkflows.utils/AuraWorkflows.utils";

export function WorkflowAutoFit() {
  const initialized = useNodesInitialized();
  const flow = useReactFlow();
  const fitted = useRef(false);
  const empty = useAuraWorkflows(
    (state) =>
      !state.draft.whens.length &&
      !state.draft.options.length &&
      !state.draft.rules.length,
  );
  useEffect(() => {
    if (fitted.current || !flow.viewportInitialized || (!initialized && !empty))
      return;
    fitted.current = true;
    void flow.fitBounds(
      workflowFitBounds(flow.getNodesBounds(flow.getNodes())),
      { padding: 0.08 },
    );
  }, [empty, flow, initialized]);
  return null;
}
