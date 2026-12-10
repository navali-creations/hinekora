import { beforeEach, describe, expect, it, vi } from "vitest";

import { createAuraWorkflowsTestFixture } from "~/types/test-fixtures/aura-workflows";

import { AuraWorkflowsSchema } from "~/types";
import { useAuraWorkflows } from "./AuraWorkflows.store";

const mocks = vi.hoisted(() => ({ update: vi.fn(), get: vi.fn() }));
vi.mock("~/renderer/store", () => ({ useBoundStore: { getState: mocks.get } }));

beforeEach(() => {
  useAuraWorkflows.setState(useAuraWorkflows.getInitialState(), true);
  mocks.update.mockReset().mockResolvedValue(undefined);
  mocks.get.mockReturnValue({
    profiles: { items: createAuraWorkflowsTestFixture().profiles },
    settings: { update: mocks.update },
  });
});

describe("Aura workflow editor actions", () => {
  it("keeps every rule position saveable after moving a card at the canvas boundary", () => {
    const { workflow } = createAuraWorkflowsTestFixture();
    workflow.rules[0]!.top = 1_000_000;
    workflow.rules.push({ ...workflow.rules[0]!, id: "second" });
    useAuraWorkflows.setState({ draft: workflow });
    useAuraWorkflows.getState().move("tv-rule", 999_999);
    const { draft } = useAuraWorkflows.getState();
    expect(AuraWorkflowsSchema.safeParse(draft).success).toBe(true);
    expect(draft.rules[0]!.top!).toBeLessThan(draft.rules[1]!.top!);
  });
  it("puts new rules before broad starters and persists priority changes from dragging", async () => {
    const { workflow } = createAuraWorkflowsTestFixture();
    workflow.rules[0]!.optionIds = ["option-game"];
    useAuraWorkflows.setState({
      draft: workflow,
      pending: { kind: "option", id: "option-resolution" },
    });
    const actions = useAuraWorkflows.getState();
    actions.addRule("desktop-profile");
    const specific = useAuraWorkflows.getState().draft.rules[0]!.id;
    expect(
      useAuraWorkflows.getState().draft.rules.map((rule) => rule.id),
    ).toEqual([specific, "tv-rule"]);
    await actions.save();
    expect(mocks.update.mock.lastCall![0].auraWorkflows.rules[0].id).toBe(
      specific,
    );
    actions.move("tv-rule", 0);
    await actions.save();
    expect(
      mocks.update.mock.lastCall![0].auraWorkflows.rules.map(
        (rule: { id: string }) => rule.id,
      ),
    ).toEqual(["tv-rule", specific]);
  });
  it("rejects a 25th link while still allowing disconnection at the limit", () => {
    const { workflow } = createAuraWorkflowsTestFixture();
    workflow.options = Array.from({ length: 25 }, (_, index) => ({
      ...workflow.options[0]!,
      id: `option-${index}`,
    }));
    workflow.rules[0]!.optionIds = workflow.options
      .slice(0, 24)
      .map((option) => option.id);
    useAuraWorkflows.setState({ draft: workflow });
    const { connect } = useAuraWorkflows.getState();
    connect("option", "option-24");
    connect("rule", "tv-rule");
    expect(useAuraWorkflows.getState().draft.rules[0]!.optionIds).toHaveLength(
      24,
    );
    expect(useAuraWorkflows.getState().error).toContain("up to 24");
    expect(
      AuraWorkflowsSchema.safeParse(useAuraWorkflows.getState().draft).success,
    ).toBe(true);
    connect("option", "option-0");
    connect("rule", "tv-rule");
    expect(useAuraWorkflows.getState().draft.rules[0]!.optionIds).toHaveLength(
      23,
    );
  });
  it("does not erase save errors when sources are refreshed", async () => {
    Object.defineProperty(window, "electron", {
      configurable: true,
      value: { capturePreview: { listSources: vi.fn().mockResolvedValue([]) } },
    });
    useAuraWorkflows.setState({
      error: "Could not save rules.",
      sourceError: "Could not refresh sources.",
    });
    await useAuraWorkflows.getState().refreshSources();
    expect(useAuraWorkflows.getState().error).toBe("Could not save rules.");
    expect(useAuraWorkflows.getState().sourceError).toBeNull();
  });
  it("creates a rule with the chosen profile and the pending Is connection", () => {
    const { workflow } = createAuraWorkflowsTestFixture();
    useAuraWorkflows.setState({
      draft: workflow,
      pending: { kind: "option", id: "option-game" },
    });
    useAuraWorkflows.getState().addRule("desktop-profile");
    const state = useAuraWorkflows.getState();
    expect(state.draft.rules[0]).toMatchObject({
      profileId: "desktop-profile",
      enabled: true,
      optionIds: ["option-game"],
    });
    expect(state.selectedId).toBe(state.draft.rules[0]!.id);
    expect(state.pending).toBeNull();
    expect(state.dirty).toBe(true);
  });
  it("preserves the graph if the chosen profile is gone or a save is in progress", () => {
    const { workflow } = createAuraWorkflowsTestFixture();
    useAuraWorkflows.setState({ draft: workflow });
    useAuraWorkflows.getState().addRule("removed-profile");
    useAuraWorkflows.setState({ saving: true });
    useAuraWorkflows.getState().addRule("tv-profile");
    expect(useAuraWorkflows.getState().draft).toEqual(workflow);
    expect(useAuraWorkflows.getState().dirty).toBe(false);
  });
  it("adds the chosen When category, including repeated categories, within the limit", () => {
    const { addWhen } = useAuraWorkflows.getState();
    addWhen("resolution");
    addWhen("source");
    addWhen("game");
    addWhen("game");
    expect(
      useAuraWorkflows.getState().draft.whens.map((when) => when.type),
    ).toEqual(["resolution", "source", "game", "game"]);
    expect(
      new Set(useAuraWorkflows.getState().draft.whens.map((when) => when.id))
        .size,
    ).toBe(4);
    for (let index = 0; index < 24; index++) addWhen("game");
    expect(useAuraWorkflows.getState().draft.whens).toHaveLength(24);
  });
  it("removes a disconnected condition row and reuses the final empty row", () => {
    const { workflow } = createAuraWorkflowsTestFixture();
    workflow.whens.push({ id: "other-game", type: "game" });
    useAuraWorkflows.setState({ draft: workflow });
    const { connect } = useAuraWorkflows.getState();
    connect("when", "other-game");
    connect("option-in", "option-game");
    expect(
      useAuraWorkflows.getState().draft.options[0]!.conditions,
    ).toHaveLength(2);
    connect("when", "other-game");
    connect("option-in", "option-game");
    expect(
      useAuraWorkflows.getState().draft.options[0]!.conditions,
    ).toHaveLength(1);
    connect("when", "when-game");
    connect("option-in", "option-game");
    expect(
      useAuraWorkflows.getState().draft.options[0]!.conditions[0]!.whenId,
    ).toBeNull();
    connect("when", "other-game");
    connect("option-in", "option-game");
    expect(
      useAuraWorkflows.getState().draft.options[0]!.conditions,
    ).toHaveLength(1);
  });
  it("prevents mismatched category links and missing-category additions", () => {
    const { workflow } = createAuraWorkflowsTestFixture();
    useAuraWorkflows.setState({ draft: workflow });
    const { connect, changeCategory, addOption } = useAuraWorkflows.getState();
    connect("when", "when-resolution");
    connect("option-in", "option-game");
    expect(useAuraWorkflows.getState().error).toContain("matching");
    expect(
      useAuraWorkflows.getState().draft.options[0]!.conditions[0]!.whenId,
    ).toBe("when-game");
    changeCategory("when-source", "resolution");
    addOption("source");
    expect(useAuraWorkflows.getState().draft.options).toHaveLength(3);
    expect(
      useAuraWorkflows.getState().draft.options[2]!.conditions[0]!.whenId,
    ).toBeNull();
  });
  it("keeps drafts on save failure and restores the last saved workflow on discard", async () => {
    const { workflow } = createAuraWorkflowsTestFixture();
    useAuraWorkflows.setState({ draft: workflow, dirty: true });
    mocks.update.mockRejectedValueOnce(new Error("disk"));
    await useAuraWorkflows.getState().save();
    expect(useAuraWorkflows.getState().dirty).toBe(true);
    expect(useAuraWorkflows.getState().error).toContain("Could not save");
    await useAuraWorkflows.getState().save();
    expect(mocks.update).toHaveBeenLastCalledWith({ auraWorkflows: workflow });
    useAuraWorkflows.getState().remove("when", "when-game");
    useAuraWorkflows.getState().discard();
    expect(useAuraWorkflows.getState().draft).toEqual(workflow);
    expect(useAuraWorkflows.getState().dirty).toBe(false);
  });
});
