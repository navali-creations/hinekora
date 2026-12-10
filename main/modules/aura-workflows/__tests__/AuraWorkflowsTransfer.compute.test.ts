import { describe, expect, it } from "vitest";

import { createAuraWorkflowsTestFixture } from "~/types/test-fixtures/aura-workflows";

import {
  AuraWorkflowsSchema,
  ProfileWorkflowDocumentSchema,
  workflowTransferMaxBytes,
} from "~/types";
import { resolveAuraWorkflowProfile } from "../AuraWorkflows.compute";
import {
  buildWorkflowAiCatalog,
  buildWorkflowAiContext,
  buildWorkflowAiPrompt,
  exportWorkflowDocument,
  importWorkflowDocument,
  stringifyWorkflowJson,
} from "../AuraWorkflowsTransfer.compute";

function fixture() {
  const data = createAuraWorkflowsTestFixture();
  const catalog = buildWorkflowAiCatalog(
    data.profiles,
    [data.source],
    [data.capture.captureTarget],
  );
  return { ...data, catalog, document: exportWorkflowDocument(data.workflow) };
}

describe("Profile workflow AI transfer", () => {
  it("serializes prepared JSON faithfully and enforces UTF-8 bytes before returning a string", () => {
    const value = {
      label: "TV 🟦",
      empty: [],
      absent: undefined,
      nested: [{ game: "poe2", source: null }],
    };
    const expected = JSON.stringify(value, null, 2);
    expect(stringifyWorkflowJson(value)).toBe(expected);
    expect(stringifyWorkflowJson(value, Buffer.byteLength(expected))).toBe(
      expected,
    );
    expect(() =>
      stringifyWorkflowJson(value, Buffer.byteLength(expected) - 1),
    ).toThrow("2 MB");
  });
  it("round-trips many rules sharing the same groups within the graph limits", () => {
    const { workflow, catalog } = fixture();
    workflow.options = Array.from({ length: 24 }, (_, index) => ({
      ...workflow.options[1]!,
      id: `option-${index}`,
      conditions: [
        { ...workflow.options[1]!.conditions[0]!, width: 7680 + index },
      ],
    }));
    workflow.rules = Array.from({ length: 11 }, (_, index) => ({
      ...workflow.rules[0]!,
      id: `rule-${index}`,
      operator: "or",
      optionIds: workflow.options.map((option) => option.id),
    }));
    const document = exportWorkflowDocument(workflow);
    const imported = importWorkflowDocument(JSON.stringify(document), catalog);
    expect(AuraWorkflowsSchema.safeParse(imported).success).toBe(true);
    expect(imported.rules).toHaveLength(11);
    expect(imported.options).toHaveLength(24);
    expect(exportWorkflowDocument(imported)).toEqual(document);
    expect(
      resolveAuraWorkflowProfile(
        imported,
        { game: "poe2", source: fixture().source },
        fixture().profiles,
      ),
    ).toBe("tv-profile");
  });
  it("exports only condition metadata and keeps offline sources without thumbnails or geometry", () => {
    const data = fixture();
    const catalog = buildWorkflowAiCatalog(
      data.profiles,
      [{ ...data.source, thumbnailDataUrl: "secret-thumbnail" }],
      [
        {
          kind: "window",
          id: "window:7",
          label: "Path of Exile",
          game: "poe1",
          width: 900,
          height: 600,
        },
        null,
      ],
    );
    expect(catalog.profiles).toEqual([
      { id: "tv-profile", name: "TV layout" },
      { id: "desktop-profile", name: "Desktop layout" },
    ]);
    expect(catalog.sources).toContainEqual({
      key: "window:poe1",
      target: {
        kind: "window",
        id: "window:7",
        label: "Path of Exile",
        game: "poe1",
      },
      available: false,
    });
    expect(catalog.sources).toContainEqual({
      key: "display:8",
      target: {
        kind: "display",
        id: "8",
        label: "TV",
        game: null,
        width: 7680,
        height: 4320,
      },
      available: true,
    });
    expect(JSON.stringify(catalog)).not.toMatch(
      /secret-thumbnail|cropRegions|destination|clientTxt/,
    );
    const context = buildWorkflowAiContext(catalog, data.workflow);
    expect(context.currentWorkflow).toEqual(data.document);
    expect(
      ProfileWorkflowDocumentSchema.safeParse(context.example).success,
    ).toBe(true);
    expect(context.responseSchema).toHaveProperty("properties.rules");
    expect(context.instructions.join(" ")).toContain(
      "single fenced code block labeled json",
    );
    expect(context.instructions.join(" ")).toContain("JSON.parse");
    const prompt = buildWorkflowAiPrompt(catalog, data.workflow);
    const copiedContext = JSON.parse(prompt.split("Workflow context:\n")[1]!);
    expect(copiedContext).toEqual(context);
    expect(prompt).toContain("Required final response format:\n");
    expect(
      buildWorkflowAiContext({ ...catalog, profiles: [] }, null).example,
    ).toBeNull();
  });

  it("round-trips rules including nested OR values and first-match priority", () => {
    const data = fixture();
    data.document.rules[0]!.groups[0] = {
      type: "game",
      operator: "or",
      values: ["poe1", "poe2"],
    };
    data.document.rules.push({
      profileId: "desktop-profile",
      enabled: true,
      operator: "or",
      groups: [{ type: "game", operator: "or", values: ["poe1"] }],
    });
    const imported = importWorkflowDocument(
      JSON.stringify(data.document),
      data.catalog,
    );
    expect(AuraWorkflowsSchema.safeParse(imported).success).toBe(true);
    expect(imported.whens).toHaveLength(4);
    expect(exportWorkflowDocument(imported)).toEqual(data.document);
    expect(
      resolveAuraWorkflowProfile(
        imported,
        { game: "poe1", source: data.source },
        data.profiles,
      ),
    ).toBe("tv-profile");
    expect(
      resolveAuraWorkflowProfile(
        imported,
        { game: "poe1", source: null },
        data.profiles,
      ),
    ).toBe("desktop-profile");
    imported.rules[0]!.enabled = false;
    const disabled = importWorkflowDocument(
      JSON.stringify(exportWorkflowDocument(imported)),
      data.catalog,
    );
    expect(disabled.rules[0]!.enabled).toBe(false);
    expect(
      resolveAuraWorkflowProfile(
        disabled,
        { game: "poe1", source: data.source },
        data.profiles,
      ),
    ).toBe("desktop-profile");
  });

  it("accepts fenced assistant JSON and saved offline source references", () => {
    const data = fixture();
    const catalog = buildWorkflowAiCatalog(
      data.profiles,
      [],
      [data.capture.captureTarget],
    );
    const imported = importWorkflowDocument(
      `\`\`\`json\n${JSON.stringify(data.document)}\n\`\`\``,
      catalog,
    );
    expect(exportWorkflowDocument(imported)).toEqual(data.document);
  });

  it("rejects malformed, metadata, oversized, unknown profile/source and excessive graphs", () => {
    const { catalog, document } = fixture();
    expect(() => importWorkflowDocument("not JSON", catalog)).toThrow(
      "valid workflow JSON",
    );
    expect(() =>
      importWorkflowDocument(
        JSON.stringify(buildWorkflowAiContext(catalog, null)),
        catalog,
      ),
    ).toThrow("workflow format");
    expect(() =>
      importWorkflowDocument(" ".repeat(workflowTransferMaxBytes + 1), catalog),
    ).toThrow("2 MB");
    expect(() =>
      importWorkflowDocument(
        JSON.stringify({ ...document, fallbackProfileId: "missing" }),
        catalog,
      ),
    ).toThrow("fallback profile");
    expect(() =>
      importWorkflowDocument(
        JSON.stringify({
          ...document,
          rules: [{ ...document.rules[0], profileId: "missing" }],
        }),
        catalog,
      ),
    ).toThrow("Rule 1 selects");
    document.rules[0]!.groups.push({
      type: "source",
      operator: "or",
      values: ["display:999"],
    });
    expect(() =>
      importWorkflowDocument(JSON.stringify(document), catalog),
    ).toThrow("unknown capture source");
    document.rules[0]!.groups = [
      { type: "game", operator: "or", values: ["poe1"] },
    ];
    document.rules = Array.from({ length: 256 }, (_, index) => ({
      ...document.rules[0]!,
      groups: [
        {
          type: "resolution",
          operator: "or",
          values: [{ width: index + 1, height: 1080 }],
        },
        {
          type: "resolution",
          operator: "or",
          values: [{ width: index + 257, height: 1080 }],
        },
      ],
    }));
    expect(() =>
      importWorkflowDocument(JSON.stringify(document), catalog),
    ).toThrow("editor limits");
  });

  it("exports metadata for incomplete drafts, but never silently exports partial rules", () => {
    const { workflow, catalog } = fixture();
    workflow.rules[0]!.enabled = false;
    workflow.options[0]!.conditions[0]!.whenId = null;
    expect(() => exportWorkflowDocument(workflow)).toThrow(
      "Complete every rule",
    );
    expect(
      buildWorkflowAiContext(catalog, workflow).currentWorkflow,
    ).toBeNull();
  });
});
