import { afterEach, describe, expect, it, vi } from "vitest";

import { createAuraWorkflowsTestFixture } from "~/types/test-fixtures/aura-workflows";

import type {
  AppSettings,
  CapturePreviewSource,
  CaptureProfile,
} from "~/types";
import { AuraWorkflowsService } from "../AuraWorkflows.service";

const screenMocks = vi.hoisted(() => ({ on: vi.fn(), off: vi.fn() }));
vi.mock("electron", () => ({ screen: screenMocks }));
vi.mock("~/main/modules/capture-preview", () => ({
  CapturePreviewService: {},
}));
vi.mock("~/main/modules/capture-profiles", () => ({
  CaptureProfilesService: {},
}));
vi.mock("~/main/modules/profiles", () => ({ ProfilesService: {} }));
vi.mock("~/main/modules/settings-store", () => ({ SettingsStoreService: {} }));

let service: AuraWorkflowsService | undefined;
afterEach(() => {
  service?.dispose();
  service = undefined;
  vi.useRealTimers();
});
const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

function setup(
  listSources?: () => Promise<CapturePreviewSource[]>,
  enabled = true,
) {
  const fixture = createAuraWorkflowsTestFixture();
  if (!enabled)
    fixture.workflow.rules.forEach((rule) => {
      rule.enabled = false;
    });
  let settings: AppSettings = fixture.settings;
  let listener: (settings: AppSettings) => void = () => {};
  let captureListener: (captures: CaptureProfile[]) => void = () => {};
  const update = vi.fn((input: Partial<AppSettings>) => {
    settings = { ...settings, ...input };
    listener(settings);
  });
  const sources = vi.fn(listSources ?? (async () => [fixture.source]));
  const profiles = vi.fn(() => fixture.profiles);
  const captures = vi.fn(() => [fixture.capture]);
  service = new AuraWorkflowsService({
    settings: {
      get: () => settings,
      update,
      onDidChange: (callback) => {
        listener = callback;
        return vi.fn();
      },
    },
    profiles: { list: profiles, onDidChange: () => vi.fn() },
    captures: {
      list: captures,
      onDidChange: (callback) => {
        captureListener = callback;
        return vi.fn();
      },
    },
    listSources: sources,
  });
  return {
    fixture,
    update,
    sources,
    profiles,
    captures,
    getSettings: () => settings,
    changeCapture: () => captureListener([fixture.capture]),
    changeSettings: (input: Partial<AppSettings>) => {
      settings = { ...settings, ...input };
      listener(settings);
    },
  };
}

describe("Aura workflow runtime", () => {
  it("uses the fallback when the selected capture profile no longer exists", async () => {
    const runtime = setup();
    await flush();
    runtime.changeSettings({ selectedCaptureProfileId: "removed" });
    await flush();
    expect(runtime.getSettings().selectedProfileId).toBe("desktop-profile");
    expect(runtime.sources).toHaveBeenCalledTimes(1);
  });
  it("does not load profile collections when automation has no enabled rules", async () => {
    const runtime = setup(undefined, false);
    runtime.changeSettings({ activeLeague: "Unrelated league" });
    await flush();
    expect(runtime.profiles).not.toHaveBeenCalled();
    expect(runtime.captures).not.toHaveBeenCalled();
    expect(runtime.sources).not.toHaveBeenCalled();
  });
  it("reuses metadata across unrelated settings writes and capture notifications", async () => {
    const runtime = setup();
    await flush();
    const reads = [
      runtime.profiles.mock.calls.length,
      runtime.captures.mock.calls.length,
    ];
    runtime.changeSettings({ activeLeague: "Unrelated league" });
    runtime.changeCapture();
    await flush();
    expect([
      runtime.profiles.mock.calls.length,
      runtime.captures.mock.calls.length,
    ]).toEqual(reads);
    expect(runtime.sources).toHaveBeenCalledTimes(1);
  });
  it("handles game-only rules without polling capture sources", async () => {
    const runtime = setup();
    const workflow = structuredClone(runtime.fixture.workflow);
    workflow.rules[0]!.optionIds = ["option-game"];
    runtime.changeSettings({ auraWorkflows: workflow });
    await flush();
    expect(runtime.sources).not.toHaveBeenCalled();
    expect(runtime.getSettings().selectedProfileId).toBe("tv-profile");
    runtime.changeSettings({ activeGame: "poe1" });
    await flush();
    expect(runtime.getSettings().selectedProfileId).toBe("desktop-profile");
  });
  it("switches outside the editor, avoids redundant writes, and reacts to capture changes", async () => {
    const runtime = setup();
    await flush();
    expect(runtime.update).toHaveBeenCalledExactlyOnceWith({
      selectedProfileId: "tv-profile",
    });
    runtime.changeCapture();
    await flush();
    expect(runtime.update).toHaveBeenCalledTimes(1);
    runtime.fixture.capture.captureTarget = {
      ...runtime.fixture.capture.captureTarget!,
      id: "missing",
    };
    runtime.changeCapture();
    await flush();
    expect(runtime.getSettings().selectedProfileId).toBe("desktop-profile");
  });
  it("does not apply an obsolete source lookup after switching is disabled", async () => {
    let finish!: (sources: CapturePreviewSource[]) => void;
    const pending = new Promise<CapturePreviewSource[]>((resolve) => {
      finish = resolve;
    });
    const runtime = setup(() => pending);
    await flush();
    runtime.changeSettings({
      auraWorkflows: {
        ...runtime.fixture.workflow,
        rules: runtime.fixture.workflow.rules.map((rule) => ({
          ...rule,
          enabled: false,
        })),
      },
    });
    finish([runtime.fixture.source]);
    await flush();
    expect(runtime.update).not.toHaveBeenCalled();
  });
  it("retries source discovery and stops timers/listeners on disposal", async () => {
    vi.useFakeTimers();
    const fixture = createAuraWorkflowsTestFixture();
    const sources = vi
      .fn<() => Promise<CapturePreviewSource[]>>()
      .mockRejectedValueOnce(new Error("unavailable"))
      .mockResolvedValue([fixture.source]);
    const runtime = setup(sources);
    await flush();
    expect(runtime.update).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(runtime.getSettings().selectedProfileId).toBe("tv-profile");
    service!.dispose();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(sources).toHaveBeenCalledTimes(2);
    expect(screenMocks.off).toHaveBeenCalledWith(
      "display-metrics-changed",
      expect.any(Function),
    );
  });
});
