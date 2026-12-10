import { Background, BackgroundVariant, Panel, ReactFlow } from "@xyflow/react";

import { useWorkflowGraph } from "../../AuraWorkflows.hooks/useWorkflowGraph/useWorkflowGraph";
import { WorkflowAutoFit } from "../WorkflowAutoFit/WorkflowAutoFit";
import { WorkflowColumns } from "../WorkflowColumns/WorkflowColumns";
import { WorkflowControls } from "../WorkflowControls/WorkflowControls";
import { WorkflowNode } from "../WorkflowNode/WorkflowNode";
import "@xyflow/react/dist/style.css";

const nodeTypes = { workflow: WorkflowNode };
export function WorkflowCanvas() {
  const graph = useWorkflowGraph();
  return (
    <div className="aw-canvas" aria-label="Profile workflow canvas">
      <ReactFlow
        nodes={graph.nodes}
        edges={graph.edges}
        nodeTypes={nodeTypes}
        onNodesChange={graph.handleNodesChange}
        onEdgesChange={graph.handleEdgesChange}
        onConnect={graph.handleConnect}
        onConnectStart={graph.handleConnectStart}
        isValidConnection={graph.isValidConnection}
        onNodeClick={graph.handleNodeClick}
        onPaneClick={graph.handlePaneClick}
        minZoom={0.1}
        maxZoom={2}
        panOnDrag
        zoomOnScroll
        zoomOnPinch
        preventScrolling
        connectOnClick={false}
        deleteKeyCode="Delete"
        multiSelectionKeyCode={null}
        proOptions={{ hideAttribution: true }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={18}
          size={1}
          color="var(--aw-line)"
          bgColor="var(--aw-base)"
        />
        <WorkflowColumns />
        <WorkflowAutoFit />
        <WorkflowControls />
        <Panel position="bottom-right">
          <span className="aw-small">
            First matching rule wins · Drag profile cards to change priority
          </span>
        </Panel>
      </ReactFlow>
    </div>
  );
}
