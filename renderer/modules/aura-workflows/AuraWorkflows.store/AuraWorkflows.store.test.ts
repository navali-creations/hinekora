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
  it("loads saved rules, preserves unsaved drafts, and refreshes source metadata", async () => {
    const { workflow, settings, source } = createAuraWorkflowsTestFixture();
    const getSettings = vi.fn().mockResolvedValue(settings);
    const listSources = vi.fn().mockResolvedValue([source]);
    Object.defineProperty(window, "electron", {
      configurable: true,
      value: {
        settings: { get: getSettings },
        capturePreview: { listSources },
      },
    });
    const actions = useAuraWorkflows.getState();
    await actions.load();
    expect(useAuraWorkflows.getState()).toMatchObject({
      loaded: true,
      draft: workflow,
      saved: workflow,
      dirty: false,
      sources: [source],
    });
    actions.addWhen("game");
    const draft = useAuraWorkflows.getState().draft;
    await actions.load();
    expect(useAuraWorkflows.getState().draft).toEqual(draft);
    expect(useAuraWorkflows.getState().dirty).toBe(true);
    getSettings.mockResolvedValueOnce({
      ...settings,
      auraWorkflows: undefined,
    });
    await actions.load();
    expect(useAuraWorkflows.getState().draft.rules).toEqual([]);
    getSettings.mockRejectedValueOnce(new Error("unavailable"));
    await actions.load();
    expect(useAuraWorkflows.getState().error).toContain("Could not load");
    listSources.mockRejectedValueOnce(new Error("screen disappeared"));
    await actions.refreshSources();
    expect(useAuraWorkflows.getState().sources).toEqual([source]);
    expect(useAuraWorkflows.getState().sourceError).toContain("preserved");
  });
  it("does not replace a draft while saving, including a save started during a load", async () => {
    const fixture = createAuraWorkflowsTestFixture();
    let finish!: (settings: typeof fixture.settings) => void;
    const getSettings = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const listSources = vi.fn().mockResolvedValue([]);
    Object.defineProperty(window, "electron", {
      configurable: true,
      value: {
        settings: { get: getSettings },
        capturePreview: { listSources },
      },
    });
    const actions = useAuraWorkflows.getState();
    const pending = actions.load();
    useAuraWorkflows.setState({ saving: true });
    finish(fixture.settings);
    await pending;
    expect(useAuraWorkflows.getState().loaded).toBe(false);
    await actions.load();
    expect(getSettings).toHaveBeenCalledTimes(1);
    expect(listSources).toHaveBeenCalledTimes(1);
  });
  it("adds Is groups for the pending matching category or its first available condition", () => {
    const { workflow } = createAuraWorkflowsTestFixture();
    workflow.whens.push({ id: "second-game", type: "game" });
    useAuraWorkflows.setState({
      draft: workflow,
      pending: { kind: "when", id: "second-game" },
    });
    const actions = useAuraWorkflows.getState();
    actions.addOption("game");
    expect(
      useAuraWorkflows.getState().draft.options.at(-1)!.conditions[0]!.whenId,
    ).toBe("second-game");
    actions.addOption("resolution");
    expect(
      useAuraWorkflows.getState().draft.options.at(-1)!.conditions[0]!.whenId,
    ).toBe("when-resolution");
    const full = useAuraWorkflows.getState().draft;
    useAuraWorkflows.setState({
      draft: {
        ...full,
        options: Array.from({ length: 256 }, (_, i) => ({
          ...full.options[0]!,
          id: `group-${i}`,
        })),
      },
    });
    actions.addOption("game");
    expect(useAuraWorkflows.getState().draft.options).toHaveLength(256);
    actions.changeCategory("removed", "game");
    actions.move("removed", 100);
    expect(useAuraWorkflows.getState().draft.options).toHaveLength(256);
    actions.move("when-game", -100);
    expect(useAuraWorkflows.getState().draft.whens[0]!.top).toBe(0);
  });
  it("deletes groups and rules with their links, and ignores stale connection endpoints", () => {
    const { workflow } = createAuraWorkflowsTestFixture();
    useAuraWorkflows.setState({ draft: workflow });
    const actions = useAuraWorkflows.getState();
    actions.connect("when", "removed");
    actions.connect("option-in", "option-game");
    expect(useAuraWorkflows.getState().error).toContain("matching");
    actions.connect("when", "when-game");
    actions.connect("when", "when-game");
    expect(useAuraWorkflows.getState().pending).toBeNull();
    actions.connect("rule", "tv-rule");
    expect(useAuraWorkflows.getState().notice).toContain("preceding column");
    actions.connect("option", "option-game");
    actions.connect("rule", "removed");
    expect(useAuraWorkflows.getState().draft.rules[0]!.optionIds).toHaveLength(
      3,
    );
    actions.remove("option", "option-game");
    expect(useAuraWorkflows.getState().draft.rules[0]!.optionIds).not.toContain(
      "option-game",
    );
    actions.remove("rule", "tv-rule");
    expect(useAuraWorkflows.getState().draft.rules).toEqual([]);
    actions.addRule("tv-profile");
    const id = useAuraWorkflows.getState().draft.rules[0]!.id;
    expect(useAuraWorkflows.getState().draft.rules[0]!.optionIds).toEqual([]);
    actions.select(id);
    expect(useAuraWorkflows.getState().selectedId).toBe(id);
    actions.connect("option", "option-source");
    actions.connect("rule", id);
    expect(useAuraWorkflows.getState().draft.rules[0]!.optionIds).toEqual([
      "option-source",
    ]);
  });
  it("refuses invalid drafts, missing profiles, and changes made during a save", async () => {
    const { workflow } = createAuraWorkflowsTestFixture();
    useAuraWorkflows.setState({ draft: workflow, saving: true });
    const actions = useAuraWorkflows.getState();
    actions.addWhen("game");
    actions.edit((draft) => {
      draft.rules = [];
    });
    expect(useAuraWorkflows.getState().draft).toEqual(workflow);
    useAuraWorkflows.setState({ saving: false });
    actions.edit((draft) => {
      draft.rules[0]!.optionIds = [];
    });
    await actions.save();
    expect(useAuraWorkflows.getState().error).toContain(
      "Complete every enabled rule",
    );
    actions.edit((draft) => {
      draft.rules[0]!.optionIds = ["option-game"];
      draft.rules[0]!.profileId = "removed";
    });
    await actions.save();
    expect(useAuraWorkflows.getState().error).toContain("existing profile");
    expect(mocks.update).not.toHaveBeenCalled();
    actions.edit((draft) => {
      draft.rules[0]!.enabled = false;
    });
    await actions.save();
    expect(mocks.update).toHaveBeenCalledTimes(1);
    const full = useAuraWorkflows.getState().draft;
    useAuraWorkflows.setState({
      draft: {
        ...full,
        rules: Array.from({ length: 256 }, (_, i) => ({
          ...full.rules[0]!,
          id: `rule-${i}`,
        })),
      },
    });
    actions.addRule("tv-profile");
    expect(useAuraWorkflows.getState().draft.rules).toHaveLength(256);
  });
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
