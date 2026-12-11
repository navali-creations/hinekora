import { afterEach, describe, expect, it, vi } from "vitest";

import type {
  EditorExportLifecycle,
  EditorExportLifecycleUpdate,
  EditorExportResult,
} from "~/main/modules/editor";

import {
  createDeferred,
  createEditorTestExportLifecycle,
  createEditorTestExportResult,
  createEditorTestProject,
  loadEditorProject,
  setupEditorSliceTest,
} from "./Editor.slice.test-utils";

const { createTestStore, getEditorApi, getProgressTracker } =
  setupEditorSliceTest();
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const exporting = (id = "request-1") =>
  createEditorTestExportLifecycle({
    exportRequestId: id,
    canCancel: true,
    status: "exporting",
  });
function start() {
  const store = createTestStore();
  const stop = store.getState().editor.startExportStateListening();
  const emit = (value: EditorExportLifecycleUpdate) =>
    getProgressTracker().getExportLifecycleCallback()!(value);
  return { store, stop, emit };
}
describe("Editor export request ownership", () => {
  it("shares concurrent hydration and clears retry timers on manual refresh, events, or unsubscribe", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { store, stop, emit } = start();
    const api = getEditorApi();
    const pending = createDeferred<EditorExportLifecycle>();
    api.getExportLifecycle.mockReturnValueOnce(pending.promise);
    const first = store.getState().editor.hydrateExportState();
    expect(store.getState().editor.hydrateExportState()).toBe(first);
    pending.resolve(exporting());
    await first;
    api.getExportLifecycle.mockRejectedValueOnce(new Error("offline"));
    await store.getState().editor.hydrateExportState();
    await store.getState().editor.hydrateExportState();
    await vi.advanceTimersByTimeAsync(250);
    expect(api.getExportLifecycle).toHaveBeenCalledTimes(3);
    api.getExportLifecycle.mockRejectedValueOnce(new Error("offline"));
    await store.getState().editor.hydrateExportState();
    emit(exporting());
    await vi.advanceTimersByTimeAsync(250);
    expect(api.getExportLifecycle).toHaveBeenCalledTimes(4);
    api.getExportLifecycle.mockRejectedValueOnce(new Error("offline"));
    await store.getState().editor.hydrateExportState();
    stop();
    await vi.runAllTimersAsync();
    expect(api.getExportLifecycle).toHaveBeenCalledTimes(5);
  });
  it.each([new Error("Cancellation denied"), "unexpected"])(
    "reports cancellation failures and stops pending feedback",
    async (failure) => {
      const { store, stop, emit } = start();
      emit(exporting());
      getEditorApi().cancelExport.mockRejectedValueOnce(failure);
      await store.getState().editor.cancelExport();
      expect(store.getState().editor.exportState).toMatchObject({
        status: "exporting",
        isCancellationPending: false,
        error:
          failure instanceof Error ? failure.message : "Cancellation failed",
      });
      stop();
    },
  );
  it("handles declined cancellation and ignores stale cancellation results and failures", async () => {
    const { store, stop, emit } = start();
    const api = getEditorApi();
    emit(exporting());
    api.cancelExport.mockResolvedValueOnce({ cancelled: false });
    await store.getState().editor.cancelExport();
    expect(store.getState().editor.exportState.isCancellationPending).toBe(
      false,
    );
    for (const outcome of ["resolve", "reject"]) {
      emit(exporting());
      const pending = createDeferred<{ cancelled: boolean }>();
      api.cancelExport.mockReturnValueOnce(pending.promise);
      const request = store.getState().editor.cancelExport();
      emit(exporting("newer"));
      if (outcome === "resolve") pending.resolve({ cancelled: true });
      else pending.reject(new Error("stale"));
      await request;
      expect(store.getState().editor.exportState).toMatchObject({
        requestId: "newer",
        status: "exporting",
        error: null,
      });
    }
    stop();
  });
  it("ignores cancellation when there is no request, no active export, or cancellation is disabled", async () => {
    const { store, stop, emit } = start();
    await store.getState().editor.cancelExport();
    emit(
      createEditorTestExportLifecycle({
        exportRequestId: "ready",
        status: "ready",
      }),
    );
    await store.getState().editor.cancelExport();
    emit({ ...exporting(), canCancel: false });
    await store.getState().editor.cancelExport();
    expect(getEditorApi().cancelExport).not.toHaveBeenCalled();
    expect(store.getState().editor.exportState.isCancelConfirmationOpen).toBe(
      false,
    );
    stop();
  });
  it("ignores stale export responses and preserves cancellation while a failed save settles", async () => {
    vi.useFakeTimers();
    const { store, stop, emit } = start();
    loadEditorProject(store, createEditorTestProject());
    const api = getEditorApi();
    for (const outcome of ["success", "failure", "cancelling"]) {
      emit(createEditorTestExportLifecycle());
      const pending = createDeferred<EditorExportResult>();
      api.exportProject.mockReturnValueOnce(pending.promise);
      const save = store.getState().editor.exportProject({
        fileName: "test.mp4",
        mode: "new-file",
        resolution: "1080p",
      });
      if (outcome === "cancelling")
        store.setState((state) => ({
          editor: {
            ...state.editor,
            exportState: {
              ...state.editor.exportState,
              isCancellationPending: true,
            },
          },
        }));
      else emit(exporting("newer"));
      if (outcome === "success")
        pending.resolve(createEditorTestExportResult());
      else pending.reject(new Error("stale"));
      await vi.runAllTimersAsync();
      await save;
      expect(store.getState().editor.exportState).toMatchObject(
        outcome === "cancelling"
          ? { status: "exporting", isCancellationPending: true, error: null }
          : { requestId: "newer", status: "exporting", error: null },
      );
    }
    stop();
  });
  it("does not reset a replacement export when dismissal completes or fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { store, stop, emit } = start();
    const api = getEditorApi();
    for (const outcome of ["success", "failure"]) {
      emit(
        createEditorTestExportLifecycle({
          exportRequestId: "done",
          status: "ready",
        }),
      );
      const pending = createDeferred<void>();
      api.dismissExport.mockReturnValueOnce(pending.promise);
      const dismiss = store.getState().editor.keepEditingAfterExport();
      emit(exporting("newer"));
      if (outcome === "success") pending.resolve();
      else pending.reject("stale");
      await dismiss;
      expect(store.getState().editor.exportState).toMatchObject({
        requestId: "newer",
        status: "exporting",
        error: null,
      });
    }
    emit(
      createEditorTestExportLifecycle({
        exportRequestId: "done",
        status: "ready",
      }),
    );
    api.dismissExport.mockRejectedValueOnce("unknown");
    await store.getState().editor.keepEditingAfterExport();
    expect(store.getState().editor.exportState.error).toBe(
      "Could not dismiss export status: Dismissal failed",
    );
    emit(
      createEditorTestExportLifecycle({
        exportRequestId: "same",
        status: "ready",
      }),
    );
    const pending = createDeferred<void>();
    api.dismissExport.mockReturnValueOnce(pending.promise);
    const dismiss = store.getState().editor.keepEditingAfterExport();
    emit(exporting("same"));
    pending.resolve();
    await dismiss;
    expect(store.getState().editor.exportState.status).toBe("exporting");
    emit(createEditorTestExportLifecycle({ status: "failed" }));
    await store.getState().editor.keepEditingAfterExport();
    stop();
  });
  it.each(["{}", "not-json"])(
    "recovers safely from invalid persisted notices",
    async (stored) => {
      window.sessionStorage.setItem(
        "hinekora:editor-export-notices:request-1",
        stored,
      );
      const { store, stop, emit } = start();
      const { previewClips: _previewClips, ...lifecycle } = exporting();
      emit(lifecycle);
      expect(store.getState().editor.exportState.dismissedNoticeIds).toEqual(
        [],
      );
      expect(store.getState().editor.exportState.previewClips).toEqual([]);
      const { previewClips: _completedPreview, ...completed } =
        createEditorTestExportLifecycle({
          exportRequestId: "request-1",
          status: "ready",
        });
      emit(completed);
      expect(store.getState().editor.exportState.previewClips).toEqual([]);
      stop();
    },
  );
  it("ignores matching idle progress without requesting unnecessary hydration", () => {
    const { store, stop } = start();
    store.setState((state) => ({
      editor: {
        ...state.editor,
        exportState: { ...state.editor.exportState, requestId: "known" },
      },
    }));
    getProgressTracker().getExportProgressCallback()!({
      exportRequestId: "known",
      progress: 0.5,
    });
    expect(getEditorApi().getExportLifecycle).not.toHaveBeenCalled();
    stop();
  });
});

it("keeps the export view closed when no export exists", () => {
  const store = createTestStore();
  store.getState().editor.viewExport();
  expect(store.getState().editor.exportState.isViewOpen).toBe(false);
});
