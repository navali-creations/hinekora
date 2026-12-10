import { beforeEach, describe, expect, it, vi } from "vitest";

import { WindowName } from "~/main/modules/main-window/MainWindow.types";
import { mockIpcMainHandlers } from "~/main/test/ipc";
import { registerIpcWindowRole } from "~/main/utils/ipc-window-roles";
import { createAuraWorkflowsTestFixture } from "~/types/test-fixtures/aura-workflows";

import { AuraWorkflowsTransferChannel as Channel } from "../AuraWorkflowsTransfer.channels";
import * as workflowCompute from "../AuraWorkflowsTransfer.compute";
import {
  buildWorkflowAiCatalog,
  exportWorkflowDocument,
} from "../AuraWorkflowsTransfer.compute";
import { AuraWorkflowsTransferService } from "../AuraWorkflowsTransfer.service";

const data = createAuraWorkflowsTestFixture();
const dependencies = {
  catalog: vi.fn(),
  copy: vi.fn(),
  save: vi.fn(),
};
beforeEach(() => {
  vi.clearAllMocks();
  dependencies.catalog.mockResolvedValue(
    buildWorkflowAiCatalog(data.profiles, [data.source], []),
  );
  dependencies.save.mockResolvedValue(true);
});

describe("Profile workflow transfer IPC", () => {
  it("returns a safe import error if a dependency throws a non-Error value", async () => {
    mockIpcMainHandlers();
    const importDocument = vi
      .spyOn(workflowCompute, "importWorkflowDocument")
      .mockImplementationOnce(() => {
        throw "invalid";
      });
    const service = new AuraWorkflowsTransferService(dependencies);
    expect(await service.importJson("{}")).toEqual({
      ok: false,
      error: "Could not read workflow JSON.",
    });
    importDocument.mockRestore();
  });
  it("does not write an export larger than the import limit", async () => {
    mockIpcMainHandlers();
    const { workflow } = createAuraWorkflowsTestFixture();
    workflow.whens = Array.from({ length: 24 }, (_, index) => ({
      id: `when-${index}`,
      type: "resolution",
    }));
    workflow.options = Array.from({ length: 24 }, (_, index) => ({
      ...workflow.options[1]!,
      id: `option-${index}`,
      conditions: workflow.whens.map((when, value) => ({
        ...workflow.options[1]!.conditions[0]!,
        whenId: when.id,
        width: 10000 + index,
        height: 10000 + value,
      })),
    }));
    workflow.rules = Array.from({ length: 256 }, (_, index) => ({
      ...workflow.rules[0]!,
      id: `rule-${index}`,
      optionIds: workflow.options.map((option) => option.id),
    }));
    const service = new AuraWorkflowsTransferService(dependencies);
    expect(await service.exportJson(workflow)).toMatchObject({
      ok: false,
      error: expect.stringContaining("2 MB"),
    });
    expect(dependencies.save).not.toHaveBeenCalled();
    expect(await service.copyAiPrompt(workflow)).toMatchObject({
      ok: false,
      error: expect.stringContaining("2 MB"),
    });
    expect(dependencies.copy).not.toHaveBeenCalled();
  });
  it("copies a complete AI prompt and exports workflow JSON; canceled saves are neutral", async () => {
    const { handlers } = mockIpcMainHandlers();
    new AuraWorkflowsTransferService(dependencies);
    expect(
      await handlers.get(Channel.CopyAiPrompt)!({}, data.workflow),
    ).toEqual({ ok: true });
    const prompt = dependencies.copy.mock.calls[0]![0] as string;
    expect(prompt).toContain("responseSchema");
    expect(prompt).toContain("TV layout");
    expect(prompt).toContain("FIRST matching enabled rule wins");
    expect(prompt).toContain("single fenced code block labeled json");
    expect(prompt).toContain("Do not wrap the object in a quoted string");
    expect(prompt).toContain("HTML entities such as &#x20;");
    expect(await handlers.get(Channel.ExportJson)!({}, data.workflow)).toEqual({
      ok: true,
    });
    expect(JSON.parse(dependencies.save.mock.calls[0]![0])).toEqual(
      exportWorkflowDocument(data.workflow),
    );
    dependencies.save.mockResolvedValueOnce(false);
    expect(await handlers.get(Channel.ExportJson)!({}, data.workflow)).toEqual({
      ok: false,
      error: null,
    });
    expect(JSON.parse(dependencies.save.mock.calls[1]![0]).format).toBe(
      "hinekora-profile-workflows",
    );
  });

  it("validates inputs and sanitizes backend failures without replacing any saved rules", async () => {
    mockIpcMainHandlers();
    const service = new AuraWorkflowsTransferService(dependencies);
    expect(await service.copyAiPrompt({})).toEqual({
      ok: false,
      error: "Invalid workflow draft.",
    });
    expect(dependencies.copy).not.toHaveBeenCalled();
    expect(await service.exportJson("ai-context")).toMatchObject({
      ok: false,
    });
    expect(await service.exportJson(null)).toMatchObject({ ok: false });
    expect(dependencies.save).not.toHaveBeenCalled();
    expect(await service.importJson(3)).toMatchObject({ ok: false });
    expect(dependencies.catalog).not.toHaveBeenCalled();
    const imported = await service.importJson(
      JSON.stringify(exportWorkflowDocument(data.workflow)),
    );
    expect(imported).toMatchObject({ ok: true });
    expect(dependencies.save).not.toHaveBeenCalled();
    expect(await service.importJson("{}")).toMatchObject({
      ok: false,
      error: expect.stringContaining("workflow format"),
    });
    dependencies.catalog.mockRejectedValue(
      new Error("C:\\private\\user.sqlite"),
    );
    expect(await service.copyAiPrompt(null)).toMatchObject({
      ok: false,
      error: expect.not.stringContaining("private"),
    });
    expect(await service.importJson("{}")).toMatchObject({
      ok: false,
      error: expect.not.stringContaining("private"),
    });
    dependencies.save.mockRejectedValue(new Error("C:\\private\\output.json"));
    expect(await service.exportJson(data.workflow)).toMatchObject({
      ok: false,
      error: expect.not.stringContaining("private"),
    });
  });

  it("denies transfer capabilities to overlay windows", () => {
    const { handlers } = mockIpcMainHandlers();
    new AuraWorkflowsTransferService(dependencies);
    const sender = { id: 725 };
    registerIpcWindowRole(sender, WindowName.AuraOverlay);
    expect(() => handlers.get(Channel.CopyAiPrompt)!({ sender }, null)).toThrow(
      "not available from this window",
    );
    expect(() => handlers.get(Channel.ExportJson)!({ sender }, null)).toThrow(
      "not available from this window",
    );
    expect(() => handlers.get(Channel.ImportJson)!({ sender }, "{}")).toThrow(
      "not available from this window",
    );
    expect(dependencies.catalog).not.toHaveBeenCalled();
  });
});
