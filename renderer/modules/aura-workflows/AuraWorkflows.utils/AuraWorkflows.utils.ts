import type {
  AuraWorkflowCategory,
  AuraWorkflowCondition,
  AuraWorkflowOperator,
  AuraWorkflowOption,
  AuraWorkflowSource,
  AuraWorkflows,
  CapturePreviewSource,
  Profile,
} from "~/types";

export const workflowCategories: Record<AuraWorkflowCategory, string> = {
  game: "Game",
  source: "Capture source",
  resolution: "Resolution",
};
export const workflowPreviewId = (id: string) => `preview:${id}`;

export function workflowRuleTops(workflow: AuraWorkflows): Map<string, number> {
  let previous = -180;
  return new Map(
    workflow.rules.map((rule, index) => {
      const maximum = 1_000_000 - (workflow.rules.length - index - 1) * 180;
      const top = Math.max(
        previous + 180,
        Math.min(rule.top ?? 160 + index * 360, maximum),
      );
      previous = top;
      return [rule.id, top];
    }),
  );
}

export function workflowFitBounds(bounds: {
  x: number;
  y: number;
  width: number;
  height: number;
}) {
  return {
    x: Math.min(0, bounds.x),
    y: Math.min(0, bounds.y),
    width: Math.max(1280, bounds.x + bounds.width),
    height: Math.max(560, bounds.y + bounds.height + 48),
  };
}

export interface WorkflowConnectionOrigin {
  nodeId: string;
  type: "source" | "target";
}

export function workflowCanConnect(
  workflow: AuraWorkflows,
  sourceId: string,
  targetId: string,
): boolean {
  const when = workflow.whens.find((item) => item.id === sourceId);
  const option = workflow.options.find((item) => item.id === targetId);
  if (when && option) return when.type === option.type;
  const rule = workflow.rules.find((item) => item.id === targetId);
  return (
    !!rule &&
    workflow.options.some((item) => item.id === sourceId) &&
    (rule.optionIds.includes(sourceId) || rule.optionIds.length < 24)
  );
}

export function workflowConnectionUnavailable(
  workflow: AuraWorkflows,
  origin: WorkflowConnectionOrigin | null,
  candidateId: string,
): boolean {
  if (!origin || origin.nodeId === candidateId) return false;
  return origin.type === "source"
    ? !workflowCanConnect(workflow, origin.nodeId, candidateId)
    : !workflowCanConnect(workflow, candidateId, origin.nodeId);
}

export function createWorkflowCondition(
  whenId: string | null,
): AuraWorkflowCondition {
  return { whenId, game: null, source: null, width: null, height: null };
}

export function disconnectWorkflowCondition(
  option: AuraWorkflowOption,
  id: string,
): void {
  const index = option.conditions.findIndex(
    (condition) => condition.whenId === id,
  );
  if (index < 0) return;
  if (option.conditions.length > 1) option.conditions.splice(index, 1);
  else option.conditions[index]!.whenId = null;
}

export function workflowSource(
  source: CapturePreviewSource,
): AuraWorkflowSource {
  return {
    kind: source.kind === "screen" ? "display" : source.kind,
    id: source.kind === "screen" ? (source.displayId ?? source.id) : source.id,
    label: source.name,
    game: source.game ?? null,
  };
}

interface WorkflowHighlights {
  nodes: Set<string>;
  edges: Set<string>;
}
interface WorkflowGraphAnalysis {
  links: [string, string][];
  upstream: Map<string, { next: string; id: string }[]>;
  downstream: Map<string, { next: string; id: string }[]>;
  disabled: Set<string>;
  selection?: { id: string | null; highlights: WorkflowHighlights };
}
// Zustand drafts are immutable. Reuse one analysis for every card in that draft.
const graphAnalyses = new WeakMap<AuraWorkflows, WorkflowGraphAnalysis>();
function workflowGraphAnalysis(workflow: AuraWorkflows): WorkflowGraphAnalysis {
  const cached = graphAnalyses.get(workflow);
  if (cached) return cached;
  const links: [string, string][] = [];
  const upstream: WorkflowGraphAnalysis["upstream"] = new Map();
  const downstream: WorkflowGraphAnalysis["downstream"] = new Map();
  const disabled = new Set<string>(),
    enabled = new Set<string>();
  const options = new Map(
    workflow.options.map((option) => [option.id, option]),
  );
  for (const option of workflow.options)
    for (const condition of option.conditions)
      if (condition.whenId) links.push([condition.whenId, option.id]);
  for (const rule of workflow.rules) {
    const target = rule.enabled ? enabled : disabled;
    target.add(rule.id);
    target.add(workflowPreviewId(rule.id));
    for (const id of rule.optionIds) {
      links.push([id, rule.id]);
      target.add(id);
      for (const condition of options.get(id)?.conditions ?? [])
        if (condition.whenId) target.add(condition.whenId);
    }
    links.push([rule.id, workflowPreviewId(rule.id)]);
  }
  for (const id of enabled) disabled.delete(id);
  for (const [from, to] of links) {
    const id = JSON.stringify([from, to]);
    const incoming = upstream.get(to) ?? [];
    incoming.push({ next: from, id });
    upstream.set(to, incoming);
    const outgoing = downstream.get(from) ?? [];
    outgoing.push({ next: to, id });
    downstream.set(from, outgoing);
  }
  const analysis = { links, upstream, downstream, disabled };
  graphAnalyses.set(workflow, analysis);
  return analysis;
}

export function workflowEdges(workflow: AuraWorkflows): [string, string][] {
  return workflowGraphAnalysis(workflow).links;
}

export function workflowHighlights(
  workflow: AuraWorkflows,
  selectedId: string | null,
): WorkflowHighlights {
  const graph = workflowGraphAnalysis(workflow);
  if (graph.selection?.id === selectedId) return graph.selection.highlights;
  const highlights: WorkflowHighlights = { nodes: new Set(), edges: new Set() };
  if (selectedId) {
    highlights.nodes.add(selectedId);
    for (const adjacency of [graph.upstream, graph.downstream]) {
      const queue = [selectedId],
        visited = new Set(queue);
      for (let index = 0; index < queue.length; index++) {
        for (const { next, id } of adjacency.get(queue[index]!) ?? []) {
          highlights.nodes.add(next);
          highlights.edges.add(id);
          if (!visited.has(next)) {
            visited.add(next);
            queue.push(next);
          }
        }
      }
    }
  }
  graph.selection = { id: selectedId, highlights };
  return highlights;
}

export function workflowDisabledNodes(workflow: AuraWorkflows): Set<string> {
  return workflowGraphAnalysis(workflow).disabled;
}

export type WorkflowSummaryToken = {
  kind: "text" | "category" | "profile" | "profile-label" | "value";
  text: string;
};
type Leaf = { type: AuraWorkflowCategory; value: string };
type Expression =
  | Leaf
  | { operator: AuraWorkflowOperator; children: Expression[] };
function expression(
  operator: AuraWorkflowOperator,
  children: Expression[],
): Expression {
  const flat = children.flatMap((child) =>
    "operator" in child && child.operator === operator
      ? child.children
      : [child],
  );
  const unique = [
    ...new Map(flat.map((child) => [JSON.stringify(child), child])).values(),
  ];
  return unique.length === 1 ? unique[0]! : { operator, children: unique };
}
const token = (
  text: string,
  kind: WorkflowSummaryToken["kind"] = "text",
): WorkflowSummaryToken => ({ text, kind });
function phrase(
  type: AuraWorkflowCategory,
  values: string[],
  operator: AuraWorkflowOperator,
): WorkflowSummaryToken[] {
  const plural = type === "game" && values.length > 1 && operator === "or";
  const label =
    type === "game"
      ? plural
        ? "games"
        : "game"
      : type === "source"
        ? "capture source"
        : "capture resolution";
  return [
    token(type === "game" ? (plural ? "selected " : "the selected ") : "the "),
    token(label, "category"),
    token(plural ? " are " : " is "),
    ...values.flatMap((value, index) => [
      ...(index ? [token(` ${operator} `)] : []),
      token(value, "value"),
    ]),
  ];
}
function expressionTokens(
  tree: Expression,
  parent?: AuraWorkflowOperator,
): WorkflowSummaryToken[] {
  if (!("operator" in tree)) return phrase(tree.type, [tree.value], "and");
  const groups: (Leaf[] | Exclude<Expression, Leaf>)[] = [];
  for (const child of tree.children) {
    if ("operator" in child) {
      groups.push(child);
      continue;
    }
    const same = groups.find(
      (group): group is Leaf[] =>
        Array.isArray(group) && group[0]?.type === child.type,
    );
    if (same) same.push(child);
    else groups.push([child]);
  }
  const text = groups.flatMap((group, index) => [
    ...(index ? [token(` ${tree.operator} `)] : []),
    ...(Array.isArray(group)
      ? phrase(
          group[0]!.type,
          group.map((leaf) => leaf.value),
          tree.operator,
        )
      : expressionTokens(group, tree.operator)),
  ]);
  return parent && parent !== tree.operator
    ? [token("("), ...text, token(")")]
    : text;
}

export function workflowSummary(
  workflow: AuraWorkflows,
  ruleId: string,
  profiles: Profile[],
): WorkflowSummaryToken[] {
  const rule = workflow.rules.find((item) => item.id === ruleId);
  if (!rule) return [];
  const profile = profiles.find((item) => item.id === rule.profileId)?.name;
  const profileTokens = [
    token(profile ?? "Select a profile", "profile"),
    ...(profile ? [token(" "), token("profile", "profile-label")] : []),
  ];
  const groups = rule.optionIds.map((id) =>
    workflow.options.find((option) => option.id === id),
  );
  if (
    !groups.length ||
    groups.some(
      (group) =>
        !group ||
        group.conditions.some(
          (condition) =>
            !condition.whenId ||
            (group.type === "game"
              ? !condition.game
              : group.type === "source"
                ? !condition.source
                : !condition.width || !condition.height),
        ),
    )
  )
    return [
      token("Link matching conditions to describe when to show "),
      ...profileTokens,
      token("."),
    ];
  const expressions = groups.flatMap((group) =>
    group
      ? [
          expression(
            group.operator,
            group.conditions.map((condition) => ({
              type: group.type,
              value:
                group.type === "game"
                  ? condition.game === "poe2"
                    ? "Path of Exile 2"
                    : "Path of Exile 1"
                  : group.type === "source"
                    ? condition.source!.label
                    : `${condition.width} × ${condition.height}`,
            })),
          ),
        ]
      : [],
  );
  return [
    token("Show "),
    ...profileTokens,
    token(" when "),
    ...expressionTokens(expression(rule.operator, expressions)),
    token("."),
  ];
}
