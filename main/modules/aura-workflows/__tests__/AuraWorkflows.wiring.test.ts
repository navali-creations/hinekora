import fs from "node:fs/promises";

import { clipboard, dialog } from "electron";
import { afterEach, expect, it, vi } from "vitest";

import { mockIpcMainHandlers } from "~/main/test/ipc";
import { createAuraWorkflowsTestFixture } from "~/types/test-fixtures/aura-workflows";

import type { AppSettings, Profile } from "~/types";
import { AuraWorkflowsService } from "../AuraWorkflows.service";
import { AuraWorkflowsTransferChannel as Channel } from "../AuraWorkflowsTransfer.channels";
import { AuraWorkflowsTransferService } from "../AuraWorkflowsTransfer.service";

const native = vi.hoisted(() => ({
  sources: vi.fn(),
  settings: vi.fn(),
  profiles: vi.fn(),
  captures: vi.fn(),
  profileChange: vi.fn(),
  settingsChange: vi.fn(),
  captureChange: vi.fn(),
  update: vi.fn(),
  on: vi.fn(),
  off: vi.fn(),
}));
vi.mock("~/main/modules/capture-preview", () => ({
  CapturePreviewService: {
    getInstance: () => ({ listSources: native.sources }),
  },
}));
vi.mock("~/main/modules/capture-profiles", () => ({
  CaptureProfilesService: {
    getInstance: () => ({
      list: native.captures,
      onDidChange: native.captureChange,
    }),
  },
}));
vi.mock("~/main/modules/profiles", () => ({
  ProfilesService: {
    getInstance: () => ({
      list: native.profiles,
      onDidChange: native.profileChange,
    }),
  },
}));
vi.mock("~/main/modules/settings-store", () => ({
  SettingsStoreService: {
    getInstance: () => ({
      get: native.settings,
      update: native.update,
      onDidChange: native.settingsChange,
    }),
  },
}));
vi.mock("electron", () => ({
  screen: { on: native.on, off: native.off },
  clipboard: { writeText: vi.fn() },
  dialog: { showSaveDialog: vi.fn() },
}));
vi.mock("node:fs/promises", () => ({ default: { writeFile: vi.fn() } }));

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};
afterEach(() => {
  AuraWorkflowsService.stopIfInitialized();
  vi.restoreAllMocks();
});

it("wires singleton runtime dependencies, profile notifications, display events and shutdown", async () => {
  AuraWorkflowsService.stopIfInitialized();
  const fixture = createAuraWorkflowsTestFixture();
  let settings: AppSettings = fixture.settings;
  let profilesChanged!: (profiles: Profile[]) => void;
  native.settings.mockImplementation(() => settings);
  native.update.mockImplementation((input) => {
    settings = { ...settings, ...input };
  });
  native.profiles.mockReturnValue(fixture.profiles);
  native.captures.mockReturnValue([fixture.capture]);
  native.sources.mockResolvedValue([fixture.source]);
  native.profileChange.mockImplementation((listener) => {
    profilesChanged = listener;
    return vi.fn();
  });
  native.settingsChange.mockReturnValue(vi.fn());
  native.captureChange.mockReturnValue(vi.fn());
  const runtime = AuraWorkflowsService.getInstance();
  expect(AuraWorkflowsService.getInstance()).toBe(runtime);
  await flush();
  expect(native.sources).toHaveBeenCalledWith({ forceRefresh: true });
  expect(settings.selectedProfileId).toBe("tv-profile");
  profilesChanged([fixture.profiles[1]!]);
  await flush();
  expect(settings.selectedProfileId).toBe("desktop-profile");
  const displayChanged = native.on.mock.calls.find(
    ([event]) => event === "display-added",
  )![1];
  runtime.dispose();
  const calls = native.sources.mock.calls.length;
  displayChanged();
  await flush();
  expect(native.sources).toHaveBeenCalledTimes(calls);
  AuraWorkflowsService.stopIfInitialized();
  const replacement = AuraWorkflowsService.getInstance();
  replacement.dispose();
  await flush();
  expect(native.sources).toHaveBeenCalledTimes(calls);
});

it("exports through the native dialog and clipboard while keeping saved offline sources", async () => {
  const { handlers } = mockIpcMainHandlers();
  const fixture = createAuraWorkflowsTestFixture();
  native.settings.mockReturnValue(fixture.settings);
  native.profiles.mockReturnValue(fixture.profiles);
  native.captures.mockReturnValue([fixture.capture]);
  native.sources.mockRejectedValue(new Error("screen disconnected"));
  const service = AuraWorkflowsTransferService.getInstance();
  expect(AuraWorkflowsTransferService.getInstance()).toBe(service);
  expect(await service.copyAiPrompt(fixture.workflow)).toEqual({ ok: true });
  expect(clipboard.writeText).toHaveBeenCalledWith(
    expect.stringContaining("display:8"),
  );
  for (const result of [
    { canceled: true, filePath: "/ignored.json" },
    { canceled: false },
  ]) {
    vi.mocked(dialog.showSaveDialog).mockResolvedValueOnce(
      result as Electron.SaveDialogReturnValue,
    );
    expect(await service.exportJson(fixture.workflow)).toEqual({
      ok: false,
      error: null,
    });
    expect(fs.writeFile).not.toHaveBeenCalled();
  }
  vi.mocked(dialog.showSaveDialog).mockResolvedValueOnce({
    canceled: false,
    filePath: "/chosen.json",
  });
  expect(await service.exportJson(fixture.workflow)).toEqual({ ok: true });
  expect(fs.writeFile).toHaveBeenCalledWith(
    "/chosen.json",
    expect.stringContaining("hinekora-profile-workflows"),
    "utf8",
  );
  const json = vi.mocked(fs.writeFile).mock.calls[0]![1];
  expect(await handlers.get(Channel.ImportJson)!({}, json)).toMatchObject({
    ok: true,
  });
});
