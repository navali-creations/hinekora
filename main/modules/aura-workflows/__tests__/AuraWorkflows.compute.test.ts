import { describe, expect, it } from "vitest";

import { createAuraWorkflowsTestFixture } from "~/types/test-fixtures/aura-workflows";

import {
  AppSettingsUpdateSchema,
  AuraWorkflowsSchema,
  createDefaultSettings,
} from "~/types";
import {
  convertLegacyAuraProfileGames,
  mergeAuraWorkflows,
  resolveAuraWorkflowProfile,
  workflowSourceMatches,
} from "../AuraWorkflows.compute";

describe("Aura workflow matching", () => {
  it("preserves disabled automation when converting legacy associations", () => {
    const { workflow, profiles } = createAuraWorkflowsTestFixture();
    profiles[0]!.game = "poe2";
    const converted = convertLegacyAuraProfileGames(
      profiles,
      { ...workflow, rules: [], options: [], whens: [] },
      null,
      false,
    );
    expect(converted.workflow.rules).toHaveLength(1);
    expect(converted.workflow.rules[0]!.enabled).toBe(false);
    expect(
      resolveAuraWorkflowProfile(
        converted.workflow,
        { game: "poe2", source: null },
        converted.profiles,
      ),
    ).toBeNull();
  });
  it("merges rules without losing local priority, duplicates or node identity", () => {
    const { workflow } = createAuraWorkflowsTestFixture();
    expect(mergeAuraWorkflows(workflow, workflow)).toEqual(workflow);
    const imported = structuredClone(workflow);
    imported.options[0]!.conditions[0]!.game = "poe1";
    const merged = mergeAuraWorkflows(workflow, imported);
    expect(merged.rules.slice(0, workflow.rules.length)).toEqual(
      workflow.rules,
    );
    expect(merged.rules).toHaveLength(workflow.rules.length + 1);
    expect(merged.options).toHaveLength(4);
    expect(merged.rules.at(-1)!.optionIds[0]).not.toBe(workflow.options[0]!.id);
    expect(AuraWorkflowsSchema.safeParse(merged).success).toBe(true);
    expect(workflow.options[0]!.conditions[0]!.game).toBe("poe2");
    expect(mergeAuraWorkflows(merged, imported)).toEqual(merged);
  });
  it("preserves an explicit Keep current fallback when adding profiles", () => {
    const { workflow } = createAuraWorkflowsTestFixture();
    const local = { ...workflow, fallbackProfileId: null };
    expect(mergeAuraWorkflows(local, workflow).fallbackProfileId).toBeNull();
  });
  it("reuses legacy association identities when the same old backup is imported again", () => {
    const { workflow, profiles } = createAuraWorkflowsTestFixture();
    profiles[0]!.game = "poe2";
    const empty = { ...workflow, whens: [], options: [], rules: [] };
    const first = convertLegacyAuraProfileGames(profiles, empty, null).workflow;
    const again = convertLegacyAuraProfileGames(profiles, empty, null).workflow;
    expect(again).toEqual(first);
    expect(mergeAuraWorkflows(first, again)).toEqual(first);
  });
  it("converts imported legacy game links into rules and keeps aura geometry", () => {
    const { workflow, profiles } = createAuraWorkflowsTestFixture();
    profiles[0]!.game = "poe2";
    profiles[1]!.game = "poe1";
    const converted = convertLegacyAuraProfileGames(
      profiles,
      { ...workflow, rules: [], options: [], whens: [] },
      profiles[0]!.id,
    );
    expect(converted.profiles.every((profile) => profile.game === null)).toBe(
      true,
    );
    expect(converted.profiles[0]!.cropRegions).toEqual(
      profiles[0]!.cropRegions,
    );
    expect(
      resolveAuraWorkflowProfile(
        converted.workflow,
        { game: "poe2", source: null },
        converted.profiles,
      ),
    ).toBe(profiles[0]!.id);
    expect(
      resolveAuraWorkflowProfile(
        converted.workflow,
        { game: "poe1", source: null },
        converted.profiles,
      ),
    ).toBe(profiles[1]!.id);
    expect(
      convertLegacyAuraProfileGames(
        converted.profiles,
        converted.workflow,
        null,
      ).workflow,
    ).toEqual(converted.workflow);
  });
  it("matches all conditions and falls back when any condition differs", () => {
    const { workflow, profiles, source } = createAuraWorkflowsTestFixture();
    expect(
      resolveAuraWorkflowProfile(workflow, { game: "poe2", source }, profiles),
    ).toBe("tv-profile");
    expect(
      resolveAuraWorkflowProfile(workflow, { game: "poe1", source }, profiles),
    ).toBe("desktop-profile");
    expect(
      resolveAuraWorkflowProfile(
        workflow,
        { game: "poe2", source: { ...source, width: 2560 } },
        profiles,
      ),
    ).toBe("desktop-profile");
    expect(
      resolveAuraWorkflowProfile(
        workflow,
        { game: "poe2", source: null },
        profiles,
      ),
    ).toBe("desktop-profile");
  });
  it("preserves AND/OR at both junctions and uses the first matching rule", () => {
    const { workflow, profiles, source } = createAuraWorkflowsTestFixture();
    workflow.whens.push({ id: "other-game", type: "game" });
    workflow.options[0]!.conditions.push({
      ...workflow.options[0]!.conditions[0]!,
      whenId: "other-game",
      game: "poe1",
    });
    expect(
      resolveAuraWorkflowProfile(workflow, { game: "poe2", source }, profiles),
    ).toBe("desktop-profile");
    workflow.options[0]!.operator = "or";
    expect(
      resolveAuraWorkflowProfile(workflow, { game: "poe2", source }, profiles),
    ).toBe("tv-profile");
    workflow.rules[0]!.operator = "or";
    workflow.rules.push({
      id: "second",
      profileId: "desktop-profile",
      enabled: true,
      operator: "and",
      optionIds: ["option-game"],
    });
    expect(
      resolveAuraWorkflowProfile(
        workflow,
        { game: "poe2", source: null },
        profiles,
      ),
    ).toBe("tv-profile");
    workflow.rules[0]!.enabled = false;
    expect(
      resolveAuraWorkflowProfile(workflow, { game: "poe2", source }, profiles),
    ).toBe("desktop-profile");
  });
  it("ignores disabled rules, deleted profiles and broken links without restricting profiles to a game", () => {
    const { workflow, profiles, source } = createAuraWorkflowsTestFixture();
    workflow.rules.forEach((rule) => {
      rule.enabled = false;
    });
    expect(
      resolveAuraWorkflowProfile(workflow, { game: "poe2", source }, profiles),
    ).toBeNull();
    workflow.rules.forEach((rule) => {
      rule.enabled = true;
    });
    profiles[0]!.game = "poe1";
    expect(
      resolveAuraWorkflowProfile(workflow, { game: "poe2", source }, profiles),
    ).toBe("tv-profile");
    expect(
      resolveAuraWorkflowProfile(workflow, { game: "poe2", source }, []),
    ).toBeNull();
    profiles[0]!.game = null;
    workflow.rules[0]!.operator = "or";
    workflow.options[1]!.conditions[0]!.whenId = null;
    expect(
      resolveAuraWorkflowProfile(workflow, { game: "poe2", source }, profiles),
    ).toBe("desktop-profile");
  });
  it("matches stable display IDs and window game identity after a restart", () => {
    const { source } = createAuraWorkflowsTestFixture();
    expect(
      workflowSourceMatches(
        { ...source, id: "screen:new:2" },
        { kind: "display", id: "8", label: "TV", game: null },
      ),
    ).toBe(true);
    const target = {
      kind: "window" as const,
      id: "old-window",
      label: "PoE",
      game: "poe2" as const,
    };
    expect(
      workflowSourceMatches(
        { ...source, kind: "window", id: "new-window", game: "poe2" },
        target,
      ),
    ).toBe(true);
    expect(
      workflowSourceMatches(
        { ...source, kind: "window", game: "poe1" },
        target,
      ),
    ).toBe(false);
    expect(
      workflowSourceMatches(
        { ...source, available: false },
        { kind: "display", id: "8", label: "TV", game: null },
      ),
    ).toBe(false);
  });
  it("does not mistake estimated window dimensions for screen resolution", () => {
    const { workflow, profiles, source } = createAuraWorkflowsTestFixture();
    workflow.rules[0]!.optionIds = ["option-resolution"];
    expect(
      resolveAuraWorkflowProfile(
        workflow,
        { game: "poe2", source: { ...source, kind: "window" } },
        profiles,
      ),
    ).toBe("desktop-profile");
  });
});

describe("Aura workflow settings validation", () => {
  it("defaults existing settings to disabled automation", () =>
    expect(createDefaultSettings().auraWorkflows).toEqual({
      fallbackProfileId: null,
      whens: [],
      options: [],
      rules: [],
    }));
  it("rejects duplicate IDs, wrong-category connections, missing options and incomplete enabled rules", () => {
    const { workflow } = createAuraWorkflowsTestFixture();
    expect(
      AppSettingsUpdateSchema.safeParse({ auraWorkflows: workflow }).success,
    ).toBe(true);
    workflow.whens[1]!.id = workflow.whens[0]!.id;
    expect(AuraWorkflowsSchema.safeParse(workflow).success).toBe(false);
    const wrongType = createAuraWorkflowsTestFixture().workflow;
    wrongType.options[0]!.conditions[0]!.whenId = "when-resolution";
    expect(AuraWorkflowsSchema.safeParse(wrongType).success).toBe(false);
    const missing = createAuraWorkflowsTestFixture().workflow;
    missing.rules[0]!.optionIds.push("missing");
    expect(AuraWorkflowsSchema.safeParse(missing).success).toBe(false);
    const incomplete = createAuraWorkflowsTestFixture().workflow;
    incomplete.options[0]!.conditions[0]!.game = null;
    expect(AuraWorkflowsSchema.safeParse(incomplete).success).toBe(false);
    incomplete.rules.forEach((rule) => {
      rule.enabled = false;
    });
    expect(AuraWorkflowsSchema.safeParse(incomplete).success).toBe(true);
  });
  it("rejects persisted node identities that collide with derived previews", () => {
    const { workflow } = createAuraWorkflowsTestFixture();
    workflow.whens[0]!.id = "preview:tv-rule";
    workflow.options[0]!.conditions[0]!.whenId = "preview:tv-rule";
    expect(AuraWorkflowsSchema.safeParse(workflow).success).toBe(false);
  });
});
