import { ControlButton, Controls, useReactFlow } from "@xyflow/react";
import { FiMaximize } from "react-icons/fi";

import { workflowFitBounds } from "../../AuraWorkflows.utils/AuraWorkflows.utils";

export function WorkflowControls() {
  const flow = useReactFlow();
  const handleFit = () => {
    const bounds = flow.getNodesBounds(flow.getNodes());
    void flow.fitBounds(workflowFitBounds(bounds), { padding: 0.08 });
  };
  return (
    <Controls
      className="aw-controls"
      showInteractive={false}
      showFitView={false}
    >
      <ControlButton
        aria-label="Fit workflow"
        title="Fit workflow"
        onClick={handleFit}
      >
        <FiMaximize className="aw-fit-icon" size={14} />
      </ControlButton>
    </Controls>
  );
}
