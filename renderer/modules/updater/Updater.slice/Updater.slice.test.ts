import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  UpdateInfo,
  UpdaterState,
} from "~/main/modules/updater/Updater.dto";
import type { BoundStore } from "~/renderer/store/store.types";
import { createBoundStoreForTests } from "~/renderer/test/createBoundStoreForTests";

import { createUpdaterSlice } from "./Updater.slice";

const updateInfo: UpdateInfo = {
  currentVersion: "1.0.0",
  latestVersion: "1.1.0-beta.3",
  manualDownload: false,
  publishedAt: "2026-12-10T00:00:00.000Z",
  releaseName: "v1.1.0-beta.3",
  releaseNotes: "Changes",
  releaseUrl:
    "https://github.com/navali-creations/hinekora/releases/tag/v1.1.0-beta.3",
  updateAvailable: true,
};
function createTestStore() {
  return createBoundStoreForTests(
    (set, get, api) =>
      createUpdaterSlice(set, get, api) as unknown as BoundStore,
  );
}
describe("Updater slice", () => {
  const checkForUpdates = vi.fn();
  const installUpdate = vi.fn();
  const unsubscribe = vi.fn();
  let listener: (state: UpdaterState) => void;
  const emit = (state: Partial<UpdaterState> = {}) =>
    listener({
      updateInfo: null,
      status: "idle",
      error: null,
      downloadProgress: { percent: 0, totalBytes: 0, transferredBytes: 0 },
      ...state,
    });
  beforeEach(() => {
    vi.clearAllMocks();
    checkForUpdates.mockResolvedValue(undefined);
    installUpdate.mockResolvedValue({ success: true });
    Object.defineProperty(window, "electron", {
      configurable: true,
      value: {
        updater: {
          checkForUpdates,
          installUpdate,
          onStateChanged: vi.fn((callback: typeof listener) => {
            listener = callback;
            return unsubscribe;
          }),
        },
      },
    });
  });
  it("applies authoritative progress, ready, and no-update snapshots and unsubscribes", async () => {
    const store = createTestStore();
    const stop = store.getState().updater.startListening();
    await store.getState().updater.checkForUpdates();
    expect(checkForUpdates).toHaveBeenCalledOnce();
    emit({
      updateInfo,
      status: "downloading",
      downloadProgress: { percent: 50, totalBytes: 100, transferredBytes: 50 },
    });
    expect(store.getState().updater).toMatchObject({
      updateInfo,
      updateAvailable: true,
      status: "downloading",
      downloadProgress: { percent: 50 },
    });
    emit({ updateInfo, status: "ready" });
    expect(store.getState().updater.status).toBe("ready");
    emit();
    expect(store.getState().updater).toMatchObject({
      updateInfo: null,
      updateAvailable: false,
      status: "idle",
    });
    stop();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });
  it("preserves dismissal for the same version but reopens for new versions and errors", () => {
    const store = createTestStore();
    store.getState().updater.startListening();
    emit();
    store.getState().updater.dismiss();
    emit();
    expect(store.getState().updater.isDismissed).toBe(true);
    emit({ updateInfo, status: "ready" });
    expect(store.getState().updater.isDismissed).toBe(false);
    store.getState().updater.dismiss();
    emit({ updateInfo, status: "ready" });
    expect(store.getState().updater.isDismissed).toBe(true);
    emit({
      updateInfo: { ...updateInfo, latestVersion: "1.1.0-beta.4" },
      status: "ready",
    });
    expect(store.getState().updater.isDismissed).toBe(false);
    store.getState().updater.dismiss();
    emit({ status: "error", error: "Try again" });
    expect(store.getState().updater).toMatchObject({
      status: "error",
      error: "Try again",
      isDismissed: false,
      updateInfo: null,
    });
  });
  it("surfaces IPC check failures without leaking internal errors and retries", async () => {
    const store = createTestStore();
    store.getState().updater.startListening();
    store.getState().updater.dismiss();
    checkForUpdates.mockRejectedValueOnce(new Error("secret filesystem path"));
    await store.getState().updater.checkForUpdates();
    expect(store.getState().updater).toMatchObject({
      status: "error",
      error: "Could not check for updates. Try again.",
      isDismissed: false,
    });
    await store.getState().updater.downloadAndInstall();
    expect(checkForUpdates).toHaveBeenCalledTimes(2);
    expect(store.getState().updater).toMatchObject({
      status: "idle",
      error: null,
    });
    emit({ status: "downloading" });
    await store.getState().updater.downloadAndInstall();
    expect(checkForUpdates).toHaveBeenCalledTimes(2);
  });
  it("installs ready updates and reports structured and rejected install failures", async () => {
    const store = createTestStore();
    store.getState().updater.startListening();
    emit({ updateInfo, status: "ready" });
    await store.getState().updater.downloadAndInstall();
    expect(installUpdate).toHaveBeenCalledOnce();
    expect(store.getState().updater.status).toBe("ready");
    for (const result of [
      { success: false, error: "blocked" },
      { success: false },
    ]) {
      emit({ updateInfo, status: "ready" });
      installUpdate.mockResolvedValueOnce(result);
      await store.getState().updater.downloadAndInstall();
      expect(store.getState().updater).toMatchObject({
        status: "error",
        error: result.error ?? "Install failed",
      });
    }
    emit({ updateInfo, status: "ready" });
    installUpdate.mockRejectedValueOnce(new Error("private error"));
    await store.getState().updater.downloadAndInstall();
    expect(store.getState().updater).toMatchObject({
      status: "error",
      error: "Install failed",
    });
  });
});
