import { describe, expect, it } from "vitest";

import { createAuraWorkflowsTestFixture } from "~/types/test-fixtures/aura-workflows";

import {
  AuraWorkflowsSchema,
  createDefaultAuraWorkflows,
  createDefaultProfile,
} from "~/types";
import {
  convertLegacyAuraProfileGames,
  mergeAuraWorkflows,
  resolveAuraWorkflowProfile,
  workflowSourceMatches,
} from "../AuraWorkflows.compute";
import {
  buildWorkflowAiCatalog,
  exportWorkflowDocument,
  importWorkflowDocument,
  stringifyWorkflowJson,
} from "../AuraWorkflowsTransfer.compute";

describe("Profile rule boundary cases", () => {
  it("keeps already converted associations and handles colliding legacy IDs", () => {
    const { workflow, profiles } = createAuraWorkflowsTestFixture();
    profiles[0]!.game = "poe2";
    workflow.rules[0]!.optionIds = ["option-game"];
    expect(
      convertLegacyAuraProfileGames(profiles, workflow, null).workflow,
    ).toEqual(workflow);
    const first = convertLegacyAuraProfileGames(
      profiles,
      createDefaultAuraWorkflows(),
      null,
    );
    const colliding = createDefaultAuraWorkflows();
    colliding.whens.push({ id: first.workflow.whens[0]!.id, type: "source" });
    const converted = convertLegacyAuraProfileGames(profiles, colliding, null);
    expect(converted.workflow.whens[1]!.id).not.toBe(
      first.workflow.whens[0]!.id,
    );
    expect(converted.workflow.rules).toHaveLength(1);
    workflow.rules[0]!.optionIds = ["option-source"];
    workflow.rules[0]!.enabled = false;
    expect(
      convertLegacyAuraProfileGames(profiles, workflow, null).workflow.rules,
    ).toHaveLength(2);
  });

  it("prioritizes renderable legacy profiles before equally selected empty profiles", () => {
    const first = createDefaultProfile({ name: "empty", game: "poe1" });
    const second = createDefaultProfile({ name: "with auras", game: "poe1" });
    second.cropRegions = [
      { id: "crop", label: "Aura", x: 0, y: 0, width: 10, height: 10 },
    ];
    second.overlayPlacements = [
      {
        id: "placement",
        cropRegionId: "crop",
        x: 0,
        y: 0,
        scale: 1,
        opacity: 1,
      },
    ];
    const converted = convertLegacyAuraProfileGames(
      [first, second],
      createDefaultAuraWorkflows(),
      null,
    );
    expect(converted.workflow.rules[0]!.profileId).toBe(second.id);
  });

  it("merges disconnected drafts but refuses combined graphs beyond the condition limit", () => {
    const draft = createAuraWorkflowsTestFixture().workflow;
    draft.rules[0]!.enabled = false;
    draft.options[0]!.conditions[0]!.whenId = null;
    expect(mergeAuraWorkflows(createDefaultAuraWorkflows(), draft)).toEqual(
      expect.objectContaining({ options: draft.options }),
    );
    const current = createDefaultAuraWorkflows();
    current.whens = Array.from({ length: 24 }, (_, i) => ({
      id: `when-${i}`,
      type: "game",
    }));
    expect(() => mergeAuraWorkflows(current, draft)).toThrow("editor limits");
  });

  it("matches window identities and portal sources without treating them as screens", () => {
    const { source } = createAuraWorkflowsTestFixture();
    const portal = { kind: "portal" as const, id: "session", label: "Portal" };
    expect(workflowSourceMatches({ ...source, kind: "portal" }, portal)).toBe(
      true,
    );
    expect(workflowSourceMatches(source, portal)).toBe(false);
    const window = {
      kind: "window" as const,
      id: "window:7",
      label: "Other app",
    };
    expect(
      workflowSourceMatches(
        { ...source, kind: "window", id: "window:7" },
        window,
      ),
    ).toBe(true);
    expect(
      workflowSourceMatches(
        { ...source, kind: "window", id: "window:8" },
        window,
      ),
    ).toBe(false);
    expect(workflowSourceMatches({ ...source, available: false }, window)).toBe(
      false,
    );
    expect(
      workflowSourceMatches(
        { ...source, displayId: null, id: "8" },
        { kind: "display", id: "8", label: "TV" },
      ),
    ).toBe(true);
  });

  it("fails closed for missing condition links and does not use unavailable sources", () => {
    const { workflow, profiles, source } = createAuraWorkflowsTestFixture();
    expect(
      resolveAuraWorkflowProfile(
        workflow,
        { game: "poe2", source: { ...source, available: false } },
        profiles,
      ),
    ).toBe("desktop-profile");
    workflow.options[1]!.conditions[0]!.height = null;
    expect(
      resolveAuraWorkflowProfile(workflow, { game: "poe2", source }, profiles),
    ).toBe("desktop-profile");
    workflow.options[1]!.conditions[0]!.height = 4320;
    workflow.options[0]!.conditions[0]!.whenId = null;
    expect(
      resolveAuraWorkflowProfile(workflow, { game: "poe2", source }, profiles),
    ).toBe("desktop-profile");
  });

  it("validates malformed legacy switches and disconnected optional conditions", () => {
    expect(
      AuraWorkflowsSchema.safeParse({
        ...createDefaultAuraWorkflows(),
        enabled: false,
        rules: [null],
      }).success,
    ).toBe(false);
    expect(
      AuraWorkflowsSchema.safeParse({
        ...createDefaultAuraWorkflows(),
        enabled: false,
        rules: ["invalid"],
      }).success,
    ).toBe(false);
    const workflow = createAuraWorkflowsTestFixture().workflow;
    const disabled = AuraWorkflowsSchema.parse({ ...workflow, enabled: false });
    expect(disabled.rules.every((rule) => !rule.enabled)).toBe(true);
    workflow.rules[0]!.enabled = false;
    workflow.options[0]!.conditions[0]!.whenId = null;
    expect(AuraWorkflowsSchema.safeParse(workflow).success).toBe(true);
  });

  it("preserves JSON nulls, missing array entries and offline source metadata", () => {
    expect(stringifyWorkflowJson([undefined, null, {}, []])).toBe(
      JSON.stringify([null, null, {}, []], null, 2),
    );
    const { profiles, source } = createAuraWorkflowsTestFixture();
    const catalog = buildWorkflowAiCatalog(
      profiles,
      [
        { ...source, displayId: null, available: false },
        { ...source, kind: "window", game: "poe2" },
      ],
      [{ kind: "display", id: "offline", label: "Offline" }],
    );
    expect(catalog.sources).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: "display:offline",
          target: expect.objectContaining({
            game: null,
            width: null,
            height: null,
          }),
        }),
        expect.objectContaining({
          key: `display:${source.id}`,
          available: false,
        }),
        expect.objectContaining({ key: "window:poe2" }),
      ]),
    );
  });

  it("rejects exports containing missing groups and incomplete profiles", () => {
    const { workflow } = createAuraWorkflowsTestFixture();
    workflow.rules[0]!.optionIds = ["missing"];
    expect(() => exportWorkflowDocument(workflow)).toThrow(
      "Complete every rule",
    );
    workflow.rules[0]!.optionIds = ["option-game"];
    workflow.rules[0]!.profileId = null;
    expect(() => exportWorkflowDocument(workflow)).toThrow(
      "Complete every rule",
    );
  });

  it("deduplicates repeated groups and lays out large imports within stored coordinate bounds", () => {
    const { workflow, profiles, source } = createAuraWorkflowsTestFixture();
    const catalog = buildWorkflowAiCatalog(profiles, [source], []);
    const document = exportWorkflowDocument(workflow);
    const group = document.rules[0]!.groups[0]!;
    document.rules[0]!.groups = [group, group];
    const repeated = importWorkflowDocument(JSON.stringify(document), catalog);
    expect(repeated.rules[0]!.optionIds).toHaveLength(1);
    document.rules = Array.from({ length: 256 }, (_, index) => ({
      profileId: profiles[0]!.id,
      enabled: true,
      operator: "and",
      groups: [
        {
          type: "resolution",
          operator: "or",
          values: [{ width: index + 1, height: 1080 }],
        },
      ],
    }));
    const large = importWorkflowDocument(JSON.stringify(document), catalog);
    expect(large.rules).toHaveLength(256);
    expect(large.rules.every((rule) => rule.top === undefined)).toBe(true);
    expect(large.options.every((option) => option.top === undefined)).toBe(
      true,
    );
    document.rules[0]!.groups = [
      {
        type: "game",
        operator: "or",
        values: Array.from({ length: 24 }, () => "poe1"),
      },
    ];
    document.rules[1]!.groups = [
      {
        type: "source",
        operator: "or",
        values: [`display:${source.displayId}`],
      },
    ];
    expect(() =>
      importWorkflowDocument(JSON.stringify(document), catalog),
    ).toThrow("editor limits");
  });
});
