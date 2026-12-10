import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BoundStore } from "~/renderer/store/store.types";
import { createBoundStoreForTests } from "~/renderer/test/createBoundStoreForTests";

import type { StateImportPreview } from "~/types";
import { createStateTransferSlice } from "./StateTransfer.slice";

const preview: StateImportPreview = {
  profileCount: 1,
  captureProfileCount: 1,
  replayClipCount: 2,
  settingsIncluded: true,
};

function createTestStore() {
  return createBoundStoreForTests(
    (set, get, api) =>
      ({
        ...createStateTransferSlice(set, get, api),
        captureProfiles: {
          hydrate: vi.fn().mockResolvedValue(undefined),
        },
        profiles: {
          hydrate: vi.fn().mockResolvedValue(undefined),
        },
        recordingStorage: {
          refreshUsage: vi.fn().mockResolvedValue(undefined),
        },
        replayClips: {
          libraryQuery: { pageIndex: 0, pageSize: 20 },
          refreshLibrary: vi.fn().mockResolvedValue(undefined),
        },
        settings: {
          hydrate: vi.fn().mockResolvedValue(undefined),
        },
      }) as unknown as BoundStore,
  );
}

describe("StateTransfer slice", () => {
  const exportPortable = vi.fn();
  const importPortable = vi.fn();
  const previewImport = vi.fn();
  const cancelImport = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    exportPortable.mockResolvedValue({ ok: true, path: "C:\\backup.zip" });
    importPortable.mockResolvedValue({ ok: true });
    previewImport.mockResolvedValue({ ok: true, preview });
    cancelImport.mockResolvedValue(undefined);

    Object.defineProperty(window, "electron", {
      configurable: true,
      value: {
        stateTransfer: {
          exportPortable,
          importPortable,
          previewImport,
          cancelImport,
        },
      },
    });
  });

  it("exports, previews, and imports portable state", async () => {
    const store = createTestStore();

    await store.getState().stateTransfer.exportPortable();
    expect(store.getState().stateTransfer.lastMessage).toBe(
      "Exported to C:\\backup.zip",
    );

    await store.getState().stateTransfer.previewImport();
    expect(store.getState().stateTransfer.preview).toBe(preview);
    expect(store.getState().stateTransfer.lastMessage).toBe(
      "Import ready to apply",
    );

    await store.getState().stateTransfer.importPortable("merge");
    expect(importPortable).toHaveBeenCalledWith("merge");
    expect(store.getState().settings.hydrate).toHaveBeenCalled();
    expect(store.getState().profiles.hydrate).toHaveBeenCalled();
    expect(store.getState().captureProfiles.hydrate).toHaveBeenCalled();
    expect(store.getState().recordingStorage.refreshUsage).toHaveBeenCalled();
    expect(store.getState().replayClips.refreshLibrary).toHaveBeenCalled();
    expect(store.getState().stateTransfer.preview).toBeNull();
    expect(store.getState().stateTransfer.lastMessage).toBe("Import applied");
  });

  it("stores fallback messages for canceled or failed transfers", async () => {
    const store = createTestStore();
    exportPortable.mockResolvedValueOnce({ ok: false });
    previewImport.mockResolvedValueOnce({ ok: true, preview: null });
    importPortable.mockResolvedValueOnce({ ok: false });

    await store.getState().stateTransfer.exportPortable();
    await store.getState().stateTransfer.previewImport();
    await store.getState().stateTransfer.importPortable("replace");

    expect(store.getState().stateTransfer.preview).toBeNull();
    expect(store.getState().stateTransfer.lastMessage).toBe("Import failed");
  });
  it.each(["rejected", "invalid"])(
    "shows failed previews without opening an import dialog: %s",
    async (failure) => {
      const store = createTestStore();
      if (failure === "rejected")
        previewImport.mockRejectedValueOnce(
          new Error("private C:\\backup.json"),
        );
      else
        previewImport.mockResolvedValueOnce({
          ok: false,
          error: "Invalid backup",
        });
      await store.getState().stateTransfer.previewImport();
      expect(store.getState().stateTransfer.preview).toBeNull();
      expect(store.getState().stateTransfer.lastMessage).toContain(
        "valid Hinekora profile backup",
      );
      expect(store.getState().stateTransfer.isBusy).toBe(false);
    },
  );
  it("releases a prepared import through main when canceled", async () => {
    const store = createTestStore();
    await store.getState().stateTransfer.previewImport();
    await store.getState().stateTransfer.cancelImport();
    expect(cancelImport).toHaveBeenCalledOnce();
    expect(store.getState().stateTransfer.preview).toBeNull();
    expect(store.getState().stateTransfer.lastMessage).toBe("Import canceled");
    expect(store.getState().stateTransfer.isBusy).toBe(false);
  });
  it("keeps the preview available if cancellation fails", async () => {
    const store = createTestStore();
    await store.getState().stateTransfer.previewImport();
    cancelImport.mockRejectedValueOnce(new Error("IPC disconnected"));
    await store.getState().stateTransfer.cancelImport();
    expect(store.getState().stateTransfer.preview).toEqual(preview);
    expect(store.getState().stateTransfer.lastMessage).toContain(
      "Could not cancel",
    );
  });
});
