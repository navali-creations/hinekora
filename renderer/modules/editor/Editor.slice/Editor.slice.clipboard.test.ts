import { afterEach, describe, expect, it, vi } from "vitest";

import type { EditorExportFileActionResult } from "~/main/modules/editor";

import {
  createDeferred,
  createEditorTestProject,
  loadEditorProject,
  setupEditorSliceTest,
} from "./Editor.slice.test-utils";

const { createTestStore, getEditorApi } = setupEditorSliceTest();
afterEach(() => vi.useRealTimers());
describe("Editor clipboard failure recovery", () => {
  it.each([
    { failure: new Error("Clipboard busy"), message: "Clipboard busy" },
    { failure: "unknown", message: "Clipboard copy failed" },
  ])(
    "shows copy failures and resets temporary feedback",
    async ({ failure, message }) => {
      vi.useFakeTimers();
      const store = createTestStore();
      loadEditorProject(store, createEditorTestProject());
      getEditorApi().copyProjectToClipboard.mockRejectedValueOnce(failure);
      await expect(
        store.getState().editor.copyProjectToClipboard(),
      ).resolves.toEqual({ ok: false, error: message });
      expect(store.getState().editor.clipboardState).toMatchObject({
        status: "failed",
        error: message,
      });
      await vi.runAllTimersAsync();
      expect(store.getState().editor.clipboardState).toMatchObject({
        status: "idle",
        error: null,
      });
    },
  );
  it("ignores a stale copy result and its reset timer after the editor changes", async () => {
    vi.useFakeTimers();
    const store = createTestStore();
    loadEditorProject(store, createEditorTestProject());
    const pending = createDeferred<EditorExportFileActionResult>();
    getEditorApi().copyProjectToClipboard.mockReturnValueOnce(pending.promise);
    const copy = store.getState().editor.copyProjectToClipboard();
    store.setState((state) => ({
      editor: {
        ...state.editor,
        clipboardState: {
          status: "copying",
          error: null,
          requestId: "new-copy",
        },
      },
    }));
    pending.resolve({ ok: true, error: null });
    await copy;
    await vi.runAllTimersAsync();
    expect(store.getState().editor.clipboardState).toEqual({
      status: "copying",
      error: null,
      requestId: "new-copy",
    });
  });
});
