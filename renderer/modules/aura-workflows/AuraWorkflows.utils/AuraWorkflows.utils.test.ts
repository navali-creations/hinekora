import { describe, expect, it } from "vitest";

import { createAuraWorkflowsTestFixture } from "~/types/test-fixtures/aura-workflows";

import {
  disconnectWorkflowCondition,
  workflowCanConnect,
  workflowConnectionUnavailable,
  workflowDisabledNodes,
  workflowHighlights,
  workflowRuleTops,
  workflowSummary,
} from "./AuraWorkflows.utils";

describe("Aura workflow presentation", () => {
  it("keeps stored execution priority visible even for previously unordered positions", () => {
    const { workflow } = createAuraWorkflowsTestFixture();
    workflow.rules[0]!.top = 1000;
    workflow.rules.push({ ...workflow.rules[0]!, id: "second", top: 0 });
    const tops = workflowRuleTops(workflow);
    expect(tops.get("tv-rule")!).toBeLessThan(tops.get("second")!);
    expect(workflow.rules[1]!.top).toBe(0);
  });
  it("updates disabled styling and highlighting for a new immutable draft", () => {
    const { workflow } = createAuraWorkflowsTestFixture();
    const original = workflowHighlights(workflow, "tv-rule");
    const changed = structuredClone(workflow);
    changed.rules[0]!.enabled = false;
    changed.rules[0]!.optionIds = ["option-game"];
    expect(
      workflowHighlights(changed, "tv-rule").nodes.has("option-resolution"),
    ).toBe(false);
    expect(original.nodes.has("option-resolution")).toBe(true);
    expect(workflowDisabledNodes(changed).has("option-game")).toBe(true);
    expect(workflowDisabledNodes(workflow).has("option-game")).toBe(false);
  });
  it("only offers matching categories and adjacent editable columns as connection targets", () => {
    const { workflow } = createAuraWorkflowsTestFixture();
    expect(workflowCanConnect(workflow, "when-game", "option-game")).toBe(true);
    expect(workflowCanConnect(workflow, "when-game", "option-resolution")).toBe(
      false,
    );
    expect(workflowCanConnect(workflow, "option-game", "tv-rule")).toBe(true);
    expect(workflowCanConnect(workflow, "when-game", "tv-rule")).toBe(false);
    expect(workflowCanConnect(workflow, "tv-rule", "preview:tv-rule")).toBe(
      false,
    );
    expect(workflowCanConnect(workflow, "missing", "option-game")).toBe(false);
    const whenOrigin = { nodeId: "when-game", type: "source" as const };
    expect(
      workflowConnectionUnavailable(workflow, whenOrigin, "when-game"),
    ).toBe(false);
    expect(
      workflowConnectionUnavailable(workflow, whenOrigin, "option-game"),
    ).toBe(false);
    for (const id of [
      "when-source",
      "option-resolution",
      "option-source",
      "tv-rule",
      "preview:tv-rule",
    ])
      expect(workflowConnectionUnavailable(workflow, whenOrigin, id)).toBe(
        true,
      );
    expect(
      workflowConnectionUnavailable(
        workflow,
        { nodeId: "option-game", type: "source" },
        "tv-rule",
      ),
    ).toBe(false);
    expect(
      workflowConnectionUnavailable(workflow, null, "option-resolution"),
    ).toBe(false);
  });
  it("offers the right sources when dragging backwards from an input", () => {
    const { workflow } = createAuraWorkflowsTestFixture();
    const origin = { nodeId: "option-resolution", type: "target" as const };
    expect(
      workflowConnectionUnavailable(workflow, origin, "when-resolution"),
    ).toBe(false);
    expect(
      workflowConnectionUnavailable(workflow, origin, "option-resolution"),
    ).toBe(false);
    expect(workflowConnectionUnavailable(workflow, origin, "when-game")).toBe(
      true,
    );
    expect(workflowConnectionUnavailable(workflow, origin, "tv-rule")).toBe(
      true,
    );
    expect(
      workflowConnectionUnavailable(
        workflow,
        { nodeId: "tv-rule", type: "target" },
        "option-game",
      ),
    ).toBe(false);
    expect(
      workflowConnectionUnavailable(
        workflow,
        { nodeId: "tv-rule", type: "target" },
        "when-game",
      ),
    ).toBe(true);
  });
  it("groups repeated categories even when other categories occur between them", () => {
    const { workflow, profiles } = createAuraWorkflowsTestFixture();
    workflow.options.push({
      ...workflow.options[0]!,
      id: "poe1",
      conditions: [{ ...workflow.options[0]!.conditions[0]!, game: "poe1" }],
    });
    workflow.rules[0]!.optionIds.push("poe1");
    expect(
      workflowSummary(workflow, "tv-rule", profiles)
        .map((token) => token.text)
        .join(""),
    ).toBe(
      "Show TV layout profile when the selected game is Path of Exile 2 and Path of Exile 1 and the capture resolution is 7680 × 4320 and the capture source is TV.",
    );
    workflow.rules[0]!.operator = "or";
    expect(
      workflowSummary(workflow, "tv-rule", profiles)
        .filter((token) => token.kind === "category")
        .map((token) => token.text),
    ).toEqual(["games", "capture resolution", "capture source"]);
  });
  it("preserves parentheses for mixed AND/OR and deduplicates identical predicates", () => {
    const { workflow, profiles } = createAuraWorkflowsTestFixture();
    workflow.options[0]!.operator = "or";
    workflow.options[0]!.conditions.push({
      ...workflow.options[0]!.conditions[0]!,
      game: "poe1",
    });
    const text = workflowSummary(workflow, "tv-rule", profiles)
      .map((token) => token.text)
      .join("");
    expect(text).toContain(
      "(selected games are Path of Exile 2 or Path of Exile 1) and the capture resolution",
    );
  });
  it("removes a disconnected row while preserving one reconnectable row when empty", () => {
    const option = createAuraWorkflowsTestFixture().workflow.options[0]!;
    option.conditions.push({ ...option.conditions[0]!, whenId: "other" });
    disconnectWorkflowCondition(option, "when-game");
    expect(option.conditions.map((condition) => condition.whenId)).toEqual([
      "other",
    ]);
    disconnectWorkflowCondition(option, "other");
    expect(option.conditions).toHaveLength(1);
    expect(option.conditions[0]!.whenId).toBeNull();
  });
  it("keeps shared conditions colored and avoids highlighting unrelated branches", () => {
    const { workflow } = createAuraWorkflowsTestFixture();
    workflow.options.push({ ...workflow.options[2]!, id: "desktop-source" });
    workflow.rules.push({
      id: "desktop-rule",
      enabled: false,
      operator: "and",
      optionIds: ["desktop-source"],
      profileId: "desktop-profile",
    });
    const disabled = workflowDisabledNodes(workflow);
    expect(disabled.has("desktop-source")).toBe(true);
    expect(disabled.has("when-source")).toBe(false);
    const highlight = workflowHighlights(workflow, "tv-rule");
    expect(highlight.nodes.has("when-source")).toBe(true);
    expect(highlight.nodes.has("preview:tv-rule")).toBe(true);
    expect(highlight.nodes.has("desktop-source")).toBe(false);
    expect(highlight.nodes.has("desktop-rule")).toBe(false);
  });
});
