import type {
  Connection,
  Edge,
  EdgeChangeset,
  NodeChangeset,
} from "@xyflow/react";
import { type MouseEvent, useEffect, useMemo, useState } from "react";

import type { WorkflowFlowNode } from "../../AuraWorkflows.components/WorkflowNode/WorkflowNode";
import { useAuraWorkflows } from "../../AuraWorkflows.store/AuraWorkflows.store";
import {
  disconnectWorkflowCondition,
  workflowCanConnect,
  workflowEdges,
  workflowHighlights,
  workflowPreviewId,
  workflowRuleTops,
} from "../../AuraWorkflows.utils/AuraWorkflows.utils";

export function useWorkflowGraph() {
  const draft = useAuraWorkflows((state) => state.draft);
  const selectedId = useAuraWorkflows((state) => state.selectedId);
  const edit = useAuraWorkflows((state) => state.edit);
  const remove = useAuraWorkflows((state) => state.remove);
  const select = useAuraWorkflows((state) => state.select);
  const move = useAuraWorkflows((state) => state.move);
  const [dragPositions, setDragPositions] = useState<
    Map<string, { x: number; y: number }>
  >(new Map());
  const [selectedEdges, setSelectedEdges] = useState<string[]>([]);
  const [measurements, setMeasurements] = useState<
    Map<string, { width: number; height: number }>
  >(new Map());
  useEffect(() => {
    const nodeIds = new Set(
      [...draft.whens, ...draft.options, ...draft.rules].map((node) => node.id),
    );
    for (const rule of draft.rules) nodeIds.add(workflowPreviewId(rule.id));
    const prune = <T>(cache: Map<string, T>) =>
      [...cache.keys()].every((id) => nodeIds.has(id))
        ? cache
        : new Map([...cache].filter(([id]) => nodeIds.has(id)));
    setDragPositions(prune);
    setMeasurements(prune);
    const edgeIds = new Set(
      workflowEdges(draft).map((edge) => JSON.stringify(edge)),
    );
    setSelectedEdges((selected) =>
      selected.every((id) => edgeIds.has(id))
        ? selected
        : selected.filter((id) => edgeIds.has(id)),
    );
  }, [draft]);
  const nodes: WorkflowFlowNode[] = [];
  const add = (
    id: string,
    kind: WorkflowFlowNode["data"]["kind"],
    index: number,
    x: number,
    top: number,
    width: number,
    ruleId?: string,
  ) => {
    nodes.push({
      id,
      type: "workflow",
      position: dragPositions.get(id) ?? { x, y: top + 96 },
      style: { width },
      ...(measurements.has(id) ? { measured: measurements.get(id)! } : {}),
      selected: selectedId === id,
      dragHandle: ".aw-grip",
      draggable: kind !== "preview",
      data: { kind, index, ...(ruleId ? { ruleId } : {}) },
    });
  };
  draft.whens.forEach((when, index) => {
    add(when.id, "when", index, 24, when.top ?? 48 + index * 220, 180);
  });
  let nextTop = 24;
  draft.options.forEach((option, index) => {
    const top = option.top ?? nextTop;
    add(option.id, "option", index, 292, top, 300);
    nextTop = Math.max(
      nextTop,
      top +
        90 +
        option.conditions.length * (option.operator === "or" ? 110 : 90),
    );
  });
  const ruleTops = workflowRuleTops(draft);
  draft.rules.forEach((rule, index) => {
    const top = ruleTops.get(rule.id)!;
    add(rule.id, "rule", index, 680, top, 210);
    add(workflowPreviewId(rule.id), "preview", index, 978, top, 280, rule.id);
  });
  const edges = useMemo<Edge[]>(() => {
    const highlights = workflowHighlights(draft, selectedId);
    const options = new Map(draft.options.map((option) => [option.id, option]));
    const rules = new Map(
      draft.rules.flatMap(
        (rule) =>
          [
            [rule.id, rule],
            [workflowPreviewId(rule.id), rule],
          ] as const,
      ),
    );
    const optionEnabled = new Map<string, boolean>();
    for (const rule of draft.rules)
      for (const id of rule.optionIds)
        optionEnabled.set(id, (optionEnabled.get(id) ?? false) || rule.enabled);
    const selection = new Set(selectedEdges);
    return workflowEdges(draft).map(([source, target]) => {
      const option = options.get(target),
        rule = rules.get(target);
      const enabled = rule ? rule.enabled : (optionEnabled.get(target) ?? true);
      const id = JSON.stringify([source, target]);
      const preview = target === workflowPreviewId(source);
      return {
        id,
        source,
        target,
        type: "default",
        sourceHandle: option
          ? "when"
          : rule?.id === source
            ? "preview-out"
            : "option",
        targetHandle: option
          ? "option-in"
          : rule?.id === source
            ? "preview-in"
            : "rule",
        selected: selection.has(id),
        deletable: !preview,
        animated: enabled && !preview,
        className: `aw-wire ${preview ? "aw-wire-preview" : enabled ? "aw-wire-enabled" : "aw-wire-disabled"}${highlights.edges.has(id) ? " aw-wire-selected" : ""}`,
      };
    });
  }, [draft, selectedId, selectedEdges]);
  const handleNodesChange = (changes: NodeChangeset<WorkflowFlowNode>) => {
    const sizes = new Map<string, { width: number; height: number }>();
    for (const change of changes) {
      if (change.type === "dimensions" && change.dimensions)
        sizes.set(change.id, change.dimensions);
      if (change.type === "select") {
        if (change.selected) select(change.id);
        else if (useAuraWorkflows.getState().selectedId === change.id)
          select(null);
      }
      if (change.type === "remove") {
        const node = nodes.find((item) => item.id === change.id);
        if (node)
          remove(
            node.data.kind === "preview" ? "rule" : node.data.kind,
            node.data.ruleId ?? node.id,
          );
      }
      if (change.type === "position" && change.position) {
        const node = nodes.find((item) => item.id === change.id);
        if (!node) continue;
        const position = {
          x: node.position.x,
          y: Math.min(1_000_096, Math.max(96, change.position.y)),
        };
        if (change.dragging)
          setDragPositions((positions) =>
            new Map(positions).set(change.id, position),
          );
        else {
          setDragPositions((positions) => {
            const next = new Map(positions);
            next.delete(change.id);
            return next;
          });
          move(change.id, position.y - 96);
        }
      }
    }
    if (sizes.size)
      setMeasurements((current) => {
        const next = new Map(current);
        let changed = false;
        for (const [id, size] of sizes)
          if (
            current.get(id)?.width !== size.width ||
            current.get(id)?.height !== size.height
          ) {
            next.set(id, size);
            changed = true;
          }
        return changed ? next : current;
      });
  };
  const handleEdgesChange = (changes: EdgeChangeset) => {
    for (const change of changes) {
      if (change.type === "select")
        setSelectedEdges((selected) =>
          change.selected
            ? selected.includes(change.id)
              ? selected
              : [...selected, change.id]
            : selected.filter((id) => id !== change.id),
        );
      if (change.type !== "remove") continue;
      const edge = edges.find((item) => item.id === change.id);
      if (!edge?.deletable) continue;
      edit((value) => {
        const option = value.options.find((item) => item.id === edge.target);
        if (option) disconnectWorkflowCondition(option, edge.source);
        else {
          const rule = value.rules.find((item) => item.id === edge.target);
          if (rule)
            rule.optionIds = rule.optionIds.filter((id) => id !== edge.source);
        }
      });
    }
  };
  const isValidConnection = (connection: Connection | Edge) =>
    workflowCanConnect(draft, connection.source, connection.target);
  const handleConnectStart = () => useAuraWorkflows.setState({ pending: null });
  const handleConnect = (connection: Connection) => {
    if (!isValidConnection(connection)) return;
    useAuraWorkflows.setState({ pending: null });
    const actions = useAuraWorkflows.getState();
    const when = draft.whens.some((item) => item.id === connection.source);
    actions.connect(when ? "when" : "option", connection.source);
    actions.connect(when ? "option-in" : "rule", connection.target);
  };
  const handleNodeClick = (event: MouseEvent, node: WorkflowFlowNode) => {
    if (
      event.target instanceof Element &&
      event.target.closest(".aw-mini,.aw-port,.aw-rule-enabled")
    )
      return;
    select(node.id);
  };
  const handlePaneClick = () => {
    select(null);
    useAuraWorkflows.setState({ pending: null });
  };
  return {
    nodes,
    edges,
    handleNodesChange,
    handleEdgesChange,
    handleConnect,
    handleConnectStart,
    isValidConnection,
    handleNodeClick,
    handlePaneClick,
  };
}
