import { NodeChangeset } from "@xyflow/react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

import { createAuraWorkflowsTestFixture } from "~/types/test-fixtures/aura-workflows";

import { useAuraWorkflows } from "../../AuraWorkflows.store/AuraWorkflows.store";
import { useWorkflowGraph } from "./useWorkflowGraph";

vi.mock("~/renderer/store", () => ({ useBoundStore: { getState: vi.fn() } }));

let graph: ReturnType<typeof useWorkflowGraph>;
function Harness() {
  graph = useWorkflowGraph();
  return null;
}

describe("Workflow canvas state", () => {
  it("drops measurements and drag positions when a card is removed", async () => {
    useAuraWorkflows.setState(useAuraWorkflows.getInitialState(), true);
    const { workflow } = createAuraWorkflowsTestFixture();
    workflow.whens[0]!.id = "constructor";
    workflow.options[0]!.conditions[0]!.whenId = "constructor";
    useAuraWorkflows.setState({ draft: workflow });
    const root = createRoot(document.createElement("div"));
    try {
      await act(async () => {
        root.render(<Harness />);
      });
      await act(async () => {
        graph.handleNodesChange(
          new NodeChangeset([
            {
              type: "dimensions",
              id: "constructor",
              dimensions: { width: 180, height: 123 },
            },
            {
              type: "position",
              id: "constructor",
              position: { x: 24, y: 400 },
              dragging: true,
            },
          ]),
        );
      });
      expect(
        graph.nodes.find((node) => node.id === "constructor")!.measured?.height,
      ).toBe(123);
      await act(async () => {
        useAuraWorkflows.getState().remove("when", "constructor");
      });
      await act(async () => {
        useAuraWorkflows.getState().edit((draft) => {
          draft.whens.push({ id: "constructor", type: "game" });
        });
      });
      const card = graph.nodes.find((node) => node.id === "constructor")!;
      expect(card.measured).toBeUndefined();
      expect(card.position.y).not.toBe(400);
    } finally {
      await act(async () => {
        root.unmount();
      });
      useAuraWorkflows.setState(useAuraWorkflows.getInitialState(), true);
    }
  });
});
