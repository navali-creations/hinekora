import { beforeEach, describe, expect, it, vi } from "vitest";

import { createAuraWorkflowsTestFixture } from "~/types/test-fixtures/aura-workflows";

import { useAuraWorkflows } from "./AuraWorkflows.store";
import { useWorkflowTransfer } from "./WorkflowTransfer.store";

vi.mock("~/renderer/store", () => ({ useBoundStore: { getState: vi.fn() } }));
const api = { copyAiPrompt: vi.fn(), exportJson: vi.fn(), importJson: vi.fn() };
beforeEach(() => {
  useAuraWorkflows.setState(useAuraWorkflows.getInitialState(), true);
  useWorkflowTransfer.setState(useWorkflowTransfer.getInitialState(), true);
  vi.clearAllMocks();
  Object.defineProperty(window, "electron", {
    configurable: true,
    value: { profileWorkflows: api },
  });
});

describe("Workflow JSON round trip in the editor", () => {
  it("preserves errors returned by copying/exporting and handles a lost clipboard bridge", async () => {
    const { workflow } = createAuraWorkflowsTestFixture();
    useAuraWorkflows.setState({ draft: workflow });
    api.copyAiPrompt.mockResolvedValueOnce({ ok: false, error: "Too large" });
    await useWorkflowTransfer.getState().copyAiPrompt();
    expect(useAuraWorkflows.getState().error).toBe("Too large");
    api.copyAiPrompt.mockRejectedValueOnce(new Error("clipboard unavailable"));
    await useWorkflowTransfer.getState().copyAiPrompt();
    expect(useAuraWorkflows.getState().error).toBe(
      "Could not copy the AI prompt.",
    );
    api.exportJson.mockResolvedValueOnce({ ok: true });
    await useWorkflowTransfer.getState().exportJson();
    expect(useAuraWorkflows.getState()).toMatchObject({
      error: null,
      notice: "Workflow JSON exported.",
    });
    api.exportJson.mockResolvedValueOnce({ ok: false, error: "disk full" });
    await useWorkflowTransfer.getState().exportJson();
    expect(useAuraWorkflows.getState().error).toBe("disk full");
  });
  it("blocks concurrent transfers and preserves the import dialog while reading a file", async () => {
    const actions = useWorkflowTransfer.getState();
    actions.openImport();
    actions.setText("old text");
    useWorkflowTransfer.setState({ busy: true });
    actions.openImport();
    actions.closeImport();
    const text = vi.fn();
    await actions.readFile({ size: 2, text } as unknown as File);
    await actions.exportJson();
    await actions.importJson();
    expect(text).not.toHaveBeenCalled();
    expect(api.exportJson).not.toHaveBeenCalled();
    expect(api.importJson).not.toHaveBeenCalled();
    expect(useWorkflowTransfer.getState()).toMatchObject({
      importOpen: true,
      text: "old text",
    });
    useWorkflowTransfer.setState({ busy: false });
    useAuraWorkflows.setState({ saving: true });
    await actions.copyAiPrompt();
    await actions.exportJson();
    await actions.importJson();
    expect(api.copyAiPrompt).not.toHaveBeenCalled();
    expect(api.exportJson).not.toHaveBeenCalled();
    expect(api.importJson).not.toHaveBeenCalled();
    await actions.readFile({
      size: 2,
      text: vi.fn().mockRejectedValue(new Error("unreadable")),
    } as unknown as File);
    expect(useWorkflowTransfer.getState().error).toBe(
      "Could not read the JSON file.",
    );
    expect(useWorkflowTransfer.getState().busy).toBe(false);
    actions.closeImport();
    expect(useWorkflowTransfer.getState()).toMatchObject({
      importOpen: false,
      text: "",
      error: null,
    });
  });
  it("stages imported rules, preserves saved rules, and supports discard without persisting", async () => {
    const { workflow } = createAuraWorkflowsTestFixture();
    const saved = structuredClone(useAuraWorkflows.getState().saved);
    api.importJson.mockResolvedValue({ ok: true, workflow });
    useWorkflowTransfer.getState().openImport();
    useWorkflowTransfer.getState().setText("json from assistant");
    await useWorkflowTransfer.getState().importJson();
    expect(api.importJson).toHaveBeenCalledWith("json from assistant");
    expect(useAuraWorkflows.getState()).toMatchObject({
      draft: workflow,
      saved,
      dirty: true,
      viewVersion: 1,
    });
    expect(useWorkflowTransfer.getState()).toMatchObject({
      importOpen: false,
      busy: false,
    });
    useAuraWorkflows.getState().discard();
    expect(useAuraWorkflows.getState().draft).toEqual(saved);
  });

  it("keeps the graph and input when an import fails validation or the bridge fails", async () => {
    const { workflow } = createAuraWorkflowsTestFixture();
    useAuraWorkflows.setState({ draft: workflow });
    useWorkflowTransfer.getState().openImport();
    useWorkflowTransfer.getState().setText("invalid");
    api.importJson.mockResolvedValueOnce({
      ok: false,
      error: "Unknown profile",
    });
    await useWorkflowTransfer.getState().importJson();
    expect(useWorkflowTransfer.getState()).toMatchObject({
      importOpen: true,
      text: "invalid",
      error: "Unknown profile",
      busy: false,
    });
    expect(useAuraWorkflows.getState().draft).toEqual(workflow);
    api.importJson.mockRejectedValueOnce(new Error("offline"));
    await useWorkflowTransfer.getState().importJson();
    expect(useWorkflowTransfer.getState().error).toContain("preserved");
    expect(useAuraWorkflows.getState().dirty).toBe(false);
  });

  it("copies AI context from an incomplete draft, preserves it, and handles export cancellation/errors", async () => {
    const { workflow } = createAuraWorkflowsTestFixture();
    workflow.rules[0]!.profileId = null;
    useAuraWorkflows.setState({ draft: workflow, dirty: true });
    api.copyAiPrompt.mockResolvedValue({ ok: true });
    await useWorkflowTransfer.getState().copyAiPrompt();
    expect(api.copyAiPrompt).toHaveBeenCalledWith(null);
    expect(useAuraWorkflows.getState().notice).toContain("AI prompt copied");
    api.exportJson.mockResolvedValue({ ok: false, error: null });
    await useWorkflowTransfer.getState().exportJson();
    expect(api.exportJson).toHaveBeenLastCalledWith(null);
    expect(useAuraWorkflows.getState().error).toBeNull();
    api.exportJson.mockRejectedValueOnce(new Error("offline"));
    await useWorkflowTransfer.getState().exportJson();
    expect(useAuraWorkflows.getState().error).toContain("Could not export");
    expect(useAuraWorkflows.getState().draft).toEqual(workflow);
    useWorkflowTransfer.setState({ busy: true });
    useWorkflowTransfer.getState().closeImport();
    await useWorkflowTransfer.getState().copyAiPrompt();
    expect(api.copyAiPrompt).toHaveBeenCalledTimes(1);
  });

  it("reads uploaded JSON and rejects oversized files without replacing the input", async () => {
    const file = {
      size: 20,
      text: vi.fn().mockResolvedValue('{"rules":[]}'),
    } as unknown as File;
    await useWorkflowTransfer.getState().readFile(file);
    expect(useWorkflowTransfer.getState().text).toBe('{"rules":[]}');
    await useWorkflowTransfer
      .getState()
      .readFile({ size: 3 * 1024 * 1024 } as File);
    expect(useWorkflowTransfer.getState().error).toContain("2 MB");
    expect(useWorkflowTransfer.getState().text).toBe('{"rules":[]}');
  });
});
