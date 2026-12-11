import { expect, type Locator, type Page, test } from "@playwright/test";

import type { CapturePreviewSource } from "../../types";
import { selectAppBarGame } from "../helpers/appbar-fixture";
import {
  emitDashboardPoeProcessStart,
  emitDashboardPoeProcessStop,
  emitDashboardRecorderStatus,
  emitDashboardRecordingsChanged,
  emitDashboardUpdaterState,
  expectNoUnexpectedDashboardBridgeCalls,
  getDashboardE2ECalls,
  scheduleDashboardCaptureSources,
  setDashboardCaptureSources,
  setupDashboardE2E,
} from "../helpers/dashboard-fixture";
import {
  createPoeProcessState,
  type PoeProcessVariant,
  poeProcessVariants,
} from "../helpers/poe-process-fixture";

const dashboardScreenSource: CapturePreviewSource = {
  displayId: "1",
  height: 1440,
  id: "screen:1:0",
  kind: "screen",
  name: "Screen 1 (Display Model)",
  thumbnailDataUrl: null,
  width: 2560,
};

test("saves the beta update channel and lets users return to stable", async ({
  page,
}) => {
  await setupDashboardE2E(page, {
    initialHash: "/#/settings?tab=app",
    skipDashboardShellChecks: true,
  });
  const channels = page.getByRole("group", { name: "Update channel" });
  await expect(channels.getByLabel("Stable", { exact: true })).toBeChecked();
  await channels.getByLabel("Beta", { exact: true }).check();
  await expect(channels.getByLabel("Beta", { exact: true })).toBeChecked();
  await expect(channels.getByText(/Restart Hinekora/)).toBeVisible();
  await channels.getByLabel("Stable", { exact: true }).check();
  await expect(channels.getByLabel("Stable", { exact: true })).toBeChecked();
  const calls = await getDashboardE2ECalls(page);
  expect(calls.settingsUpdates).toContainEqual({ appUpdateChannel: "beta" });
  expect(calls.settingsUpdates).toContainEqual({ appUpdateChannel: "stable" });
  await expectNoUnexpectedDashboardBridgeCalls(page);
});

test("shows Linux settings with desktop startup, source sharing, and usable overlay preferences", async ({
  page,
}) => {
  await setupDashboardE2E(page, {
    platform: "linux",
    initialHash: "/#/settings?tab=app",
    skipDashboardShellChecks: true,
  });
  await expect(page.getByLabel("Launch on startup")).toBeDisabled();
  await expect(page.getByLabel("Launch on startup")).not.toBeChecked();
  await expect(
    page.getByText(/your desktop's startup applications/),
  ).toBeVisible();
  await page.getByLabel("Start minimized", { exact: true }).click();
  await expect(
    page.getByLabel("Start minimized", { exact: true }),
  ).toBeChecked();
  const tabs = page.getByRole("tablist", { name: "Settings sections" });
  await tabs.getByRole("tab", { name: "Game", exact: true }).click();
  await expect(page.getByText(/Installed Files, then Browse/)).toBeVisible();
  await tabs.getByRole("tab", { name: "Overlay", exact: true }).click();
  await expect(page.getByLabel("Include overlays in captures")).toHaveCount(0);
  await expect(
    page.getByText(/cannot automatically exclude Hinekora overlays/),
  ).toBeVisible();
  await page.getByLabel("Show recording overlay at startup").click();
  await expect(
    page.getByLabel("Show recording overlay at startup"),
  ).not.toBeChecked();
  await tabs.getByRole("tab", { name: "Keybinds", exact: true }).click();
  await expect(
    page.getByText(/Global shortcuts depend on your Linux desktop/),
  ).toBeVisible();
  const calls = await getDashboardE2ECalls(page);
  expect(calls.settingsUpdates).toContainEqual({ appStartMinimized: true });
  expect(calls.settingsUpdates).toContainEqual({
    recorderOverlayShowOnStartup: false,
  });
  expect(
    calls.settingsUpdates.some((update) => "appLaunchOnStartup" in update),
  ).toBe(false);
  expect(
    calls.settingsUpdates.some(
      (update) => "overlayWindowsIncludeInCaptures" in update,
    ),
  ).toBe(false);
  await expectNoUnexpectedDashboardBridgeCalls(page);
});

interface ProcessVariantCase extends PoeProcessVariant {
  source: CapturePreviewSource;
}

const processVariantCases: ProcessVariantCase[] = poeProcessVariants.map(
  (variant) => ({
    ...variant,
    source: {
      displayId: null,
      game: variant.game,
      height: 1440,
      id: `window:${variant.id}:1`,
      kind: "window",
      name: variant.game === "poe2" ? "Path of Exile 2" : "Path of Exile 1",
      thumbnailDataUrl: null,
      width: 2560,
    },
  }),
);

async function openLivePreviewSourceSelect(sourceSelect: Locator) {
  await sourceSelect.click();

  return sourceSelect.locator("option").evaluateAll((options) =>
    options.map((option) => ({
      label: option.textContent?.trim() ?? "",
      value: (option as HTMLOptionElement).value,
    })),
  );
}

async function unlockCaptureProfile(page: Page): Promise<void> {
  const settingsPanel = page.locator('[data-onboarding="capture-settings"]');
  const unlockedChip = settingsPanel
    .getByRole("button", { name: "Lock capture profile" })
    .filter({ hasText: "Unlocked" });
  if (await unlockedChip.isVisible()) {
    return;
  }

  const unlockChip = settingsPanel
    .getByRole("button", { name: "Unlock capture profile" })
    .filter({ hasText: "Locked" });

  await expect(unlockChip).toBeVisible();
  await unlockChip.click();
  await expect(
    settingsPanel
      .getByRole("button", { name: "Lock capture profile" })
      .filter({ hasText: "Unlocked" }),
  ).toBeVisible();
}

test.afterEach(async ({ page }) => {
  await expectNoUnexpectedDashboardBridgeCalls(page);
});

test("changes the Linux recording source and cleans up previews when switching games", async ({
  page,
}) => {
  await setupDashboardE2E(page, {
    platform: "linux",
  });
  await page.getByRole("button", { name: "Show Preview", exact: true }).click();
  const change = page.getByRole("button", {
    name: "Change recording source",
    exact: true,
  });
  await expect(change).toBeVisible();
  await change.click();
  await expect
    .poll(
      async () =>
        (await getDashboardE2ECalls(page)).nativePreviewRequests.at(-1)
          ?.freshSelection,
    )
    .toBe(true);
  await expect
    .poll(
      async () =>
        (await getDashboardE2ECalls(page)).nativePreviewClosedEvents.length,
    )
    .toBe(1);
  await expect(change).toBeVisible();
  const calls = await getDashboardE2ECalls(page);
  expect(
    new Set(calls.nativePreviewRequests.map((request) => request.requestId))
      .size,
  ).toBe(2);
  expect(calls.nativePreviewRequests[0]?.freshSelection).toBe(false);
  expect(calls.startRunRecordingCount).toBe(0);
  await page.getByRole("button", { name: "Stop Preview", exact: true }).click();
  await expect(change).toBeHidden();
  await page.getByRole("button", { name: "Show Preview", exact: true }).click();
  await expect(change).toBeVisible();
  const activeRequest = (
    await getDashboardE2ECalls(page)
  ).nativePreviewRequests.at(-1)?.requestId;
  await selectAppBarGame(page, "poe1");
  await expect(change).toBeHidden();
  await expect
    .poll(async () => (await getDashboardE2ECalls(page)).nativePreviewStops)
    .toContain(activeRequest);
});

test("prevents Live Preview refresh loops and covers source preview controls", async ({
  page,
}) => {
  await setupDashboardE2E(page);

  const sourceSelect = page.getByRole("combobox", {
    name: /^Capture source$/,
  });
  await expect(sourceSelect).toHaveValue("screen:1:0");
  await expect(sourceSelect).toBeDisabled();
  const sourceJoin = sourceSelect.locator("..");
  const sourceLockButton = sourceJoin.getByRole("button");
  await expect
    .poll(async () => {
      const [selectBorder, lockBorder] = await Promise.all([
        sourceSelect.evaluate(
          (element) => getComputedStyle(element).borderColor,
        ),
        sourceLockButton.evaluate(
          (element) => getComputedStyle(element).borderColor,
        ),
      ]);
      return selectBorder === lockBorder;
    })
    .toBe(true);
  await expect(page.getByText("Preview stopped")).toBeVisible();
  await expect
    .poll(() =>
      page
        .getByLabel("Capture preview")
        .locator("..")
        .evaluate((element) => getComputedStyle(element).backgroundColor),
    )
    .toBe("rgb(0, 0, 0)");

  const callsBeforeRefresh = await getDashboardE2ECalls(page);
  const sourceRequestCountBeforeRefresh =
    callsBeforeRefresh.captureSourceRequests.length;

  await page.getByRole("button", { exact: true, name: "Refresh" }).click();
  await expect
    .poll(async () => {
      const calls = await getDashboardE2ECalls(page);

      return {
        duplicatePoeStateEmissions: calls.duplicatePoeStateEmissions,
        sourceRequestCount: calls.captureSourceRequests.length,
      };
    })
    .toEqual({
      duplicatePoeStateEmissions: 1,
      sourceRequestCount: sourceRequestCountBeforeRefresh + 1,
    });

  const callsAfterRefresh = await getDashboardE2ECalls(page);
  expect(callsAfterRefresh.captureSourceRequests).toHaveLength(
    sourceRequestCountBeforeRefresh + 1,
  );
  expect(callsAfterRefresh.captureSourceRequests.at(-1)).toBe(true);

  await unlockCaptureProfile(page);
  const updatesBeforeSourceChange = (await getDashboardE2ECalls(page))
    .captureProfileUpdates.length;
  await sourceSelect.selectOption("window:poe2:1");
  await expect(sourceSelect).toHaveValue("window:poe2:1");
  expect(
    (await getDashboardE2ECalls(page)).captureProfileUpdates.slice(
      updatesBeforeSourceChange,
    ),
  ).toEqual([
    expect.objectContaining({
      captureTarget: expect.objectContaining({
        game: "poe2",
        id: "window:poe2:1",
        kind: "window",
      }),
      id: "capture-profile-1",
    }),
  ]);

  await page.getByRole("button", { name: "Show Preview" }).click();
  await expect(
    page.getByRole("button", { name: "Stop Preview" }),
  ).toBeVisible();
  await expect
    .poll(async () => {
      const calls = await getDashboardE2ECalls(page);

      return calls.displayMediaConstraints.length;
    })
    .toBeGreaterThan(0);
  expect(
    (await getDashboardE2ECalls(page)).preparedDisplayMediaSourceIds,
  ).toContain("window:poe2:1");

  await setDashboardCaptureSources(page, [dashboardScreenSource]);
  await emitDashboardPoeProcessStop(page);
  await expect(sourceSelect).toHaveValue("missing-window:poe2");
  await expect(page.getByText("Source unavailable")).toBeVisible();

  const restartedPoeSource: CapturePreviewSource = {
    displayId: null,
    game: "poe2",
    height: 1440,
    id: "window:poe2:restarted",
    kind: "window",
    name: "Path of Exile 2",
    thumbnailDataUrl: null,
    width: 2560,
  };
  await setDashboardCaptureSources(page, [
    dashboardScreenSource,
    restartedPoeSource,
  ]);
  await emitDashboardPoeProcessStart(
    page,
    createPoeProcessState({
      game: "poe2",
      processName: "PathOfExileSteam.exe",
    }),
  );
  await expect(sourceSelect).toHaveValue(restartedPoeSource.id);
  await expect
    .poll(
      async () =>
        (await getDashboardE2ECalls(page)).preparedDisplayMediaSourceIds,
    )
    .toContain(restartedPoeSource.id);
  await expect(
    page.getByRole("button", { name: "Stop Preview" }),
  ).toBeVisible();

  await emitDashboardRecorderStatus(page, { bufferActive: true });
  await expect(
    page.getByRole("button", { name: "Show Preview" }),
  ).toBeDisabled();

  await emitDashboardRecorderStatus(page, { bufferActive: false });
  await expect(
    page.getByRole("button", { name: "Show Preview" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Show Preview" }).click();
  await expect(
    page.getByRole("button", { name: "Stop Preview" }),
  ).toBeVisible();

  await emitDashboardRecorderStatus(page, { runRecordingActive: true });
  await expect(
    page.getByRole("button", { name: "Show Preview" }),
  ).toBeDisabled();
});

test("covers unavailable PoE live preview sources and auto-start alerts", async ({
  page,
}) => {
  await setupDashboardE2E(page);

  await setDashboardCaptureSources(page, [dashboardScreenSource]);
  await page.getByRole("button", { exact: true, name: "Refresh" }).click();

  const sourceSelect = page.getByRole("combobox", {
    name: /^Capture source$/,
  });
  await unlockCaptureProfile(page);
  await expect
    .poll(async () => openLivePreviewSourceSelect(sourceSelect))
    .toContainEqual({
      label: "Path of Exile 2 (not running)",
      value: "missing-window:poe2",
    });

  await sourceSelect.selectOption("missing-window:poe2");
  await expect(
    page.getByText("Path of Exile 2 is currently unavailable."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Show Preview" }),
  ).toBeDisabled();
  await expect(sourceSelect).toHaveValue("missing-window:poe2");
  expect(
    (await getDashboardE2ECalls(page)).captureProfileUpdates,
  ).toContainEqual(
    expect.objectContaining({
      captureTarget: expect.objectContaining({
        game: "poe2",
        id: "missing-window:poe2",
        kind: "window",
      }),
      id: "capture-profile-1",
    }),
  );

  const recordingSettingsTabs = page.getByRole("tablist", {
    name: "Recording settings",
  });
  await recordingSettingsTabs.getByRole("tab", { name: "Rewind" }).click();
  await page.getByRole("button", { name: "Use 1080p preview quality" }).click();
  await expect
    .poll(async () => (await getDashboardE2ECalls(page)).settingsUpdates)
    .toContainEqual({ replayClipPreviewResolution: "1080p" });
  await page.getByLabel("Start rewind automatically").check();
  await expect(
    page.getByText(
      "Automatic rewind will continue once Path of Exile 2 is running",
    ),
  ).toBeVisible();

  const poe2Variant = processVariantCases.find(
    (processVariant) => processVariant.game === "poe2",
  )!;
  await setDashboardCaptureSources(page, [
    dashboardScreenSource,
    poe2Variant.source,
  ]);
  await emitDashboardPoeProcessStart(page, createPoeProcessState(poe2Variant));

  await expect(sourceSelect).toHaveValue(poe2Variant.source.id);
  await expect(
    page.getByText(
      "Automatic rewind will continue once Path of Exile 2 is running",
    ),
  ).toBeHidden();
});

test("updates live preview sources for PoE process variants", async ({
  page,
}) => {
  await setupDashboardE2E(page);

  const sourceSelect = page.getByRole("combobox", {
    name: /^Capture source$/,
  });

  await unlockCaptureProfile(page);
  await setDashboardCaptureSources(page, [dashboardScreenSource]);
  await emitDashboardPoeProcessStop(page);

  for (const processVariant of processVariantCases) {
    await setDashboardCaptureSources(page, [
      dashboardScreenSource,
      processVariant.source,
    ]);
    const callsBeforeStart = await getDashboardE2ECalls(page);
    const requestCountBeforeStart =
      callsBeforeStart.captureSourceRequests.length;

    await emitDashboardPoeProcessStart(
      page,
      createPoeProcessState(processVariant),
    );

    await expect
      .poll(async () => {
        const calls = await getDashboardE2ECalls(page);

        return {
          refreshed:
            calls.captureSourceRequests.length > requestCountBeforeStart,
          requestedForceRefresh: calls.captureSourceRequests.at(-1),
        };
      })
      .toEqual({
        refreshed: true,
        requestedForceRefresh: true,
      });
    const expectedSourceOptions = [
      {
        label: dashboardScreenSource.name,
        value: dashboardScreenSource.id,
      },
      {
        label: processVariant.source.name,
        value: processVariant.source.id,
      },
    ];
    expectedSourceOptions.push(
      processVariant.game === "poe1"
        ? {
            label: "Path of Exile 2 (not running)",
            value: "missing-window:poe2",
          }
        : {
            label: "Path of Exile 1 (not running)",
            value: "missing-window:poe1",
          },
    );

    await expect
      .poll(() => openLivePreviewSourceSelect(sourceSelect))
      .toEqual(expectedSourceOptions);
    await selectAppBarGame(page, processVariant.game);
    await expect(
      sourceSelect.locator(`option[value="${processVariant.source.id}"]`),
    ).toBeEnabled();
    await sourceSelect.selectOption(processVariant.source.id);
    await expect(sourceSelect).toHaveValue(processVariant.source.id);

    await setDashboardCaptureSources(page, [dashboardScreenSource]);
    await emitDashboardPoeProcessStop(page);
  }
});

test("refreshes a late game window source on demand after process start", async ({
  page,
}) => {
  await setupDashboardE2E(page);

  const sourceSelect = page.getByRole("combobox", {
    name: /^Capture source$/,
  });
  const poe2Source = processVariantCases.find(
    (processVariant) => processVariant.name === "Path of Exile 2 Steam",
  )?.source;
  if (!poe2Source) {
    throw new Error("PoE2 source fixture missing");
  }

  await unlockCaptureProfile(page);
  await setDashboardCaptureSources(page, [dashboardScreenSource]);
  await emitDashboardPoeProcessStop(page);
  const callsBeforeStart = await getDashboardE2ECalls(page);
  const requestCountBeforeStart = callsBeforeStart.captureSourceRequests.length;
  const responseCountBeforeStart =
    callsBeforeStart.captureSourceResponses.length;

  await scheduleDashboardCaptureSources(
    page,
    [dashboardScreenSource, poe2Source],
    1_000,
  );
  await emitDashboardPoeProcessStart(
    page,
    createPoeProcessState({
      game: "poe2",
      processName: "PathOfExileSteam.exe",
    }),
  );

  await expect
    .poll(async () => {
      const calls = await getDashboardE2ECalls(page);

      return calls.captureSourceResponses.slice(responseCountBeforeStart);
    })
    .toEqual([[dashboardScreenSource.id]]);
  await page.waitForTimeout(1_100);
  const callsBeforeManualRefresh = await getDashboardE2ECalls(page);
  expect(callsBeforeManualRefresh.captureSourceRequests).toHaveLength(
    requestCountBeforeStart + 1,
  );

  await page.getByRole("button", { name: "Refresh" }).click();
  await expect
    .poll(async () => {
      const calls = await getDashboardE2ECalls(page);

      return calls.captureSourceResponses.slice(responseCountBeforeStart);
    })
    .toEqual([
      [dashboardScreenSource.id],
      [dashboardScreenSource.id, poe2Source.id],
    ]);
  await expect
    .poll(() => openLivePreviewSourceSelect(sourceSelect))
    .toEqual([
      {
        label: dashboardScreenSource.name,
        value: dashboardScreenSource.id,
      },
      {
        label: poe2Source.name,
        value: poe2Source.id,
      },
      {
        label: "Path of Exile 1 (not running)",
        value: "missing-window:poe1",
      },
    ]);
});

test("covers recorder mode, capture settings, and audio settings interactions", async ({
  page,
}) => {
  await setupDashboardE2E(page);

  await expect(
    page.getByRole("heading", { exact: true, name: "Settings" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Capture Settings" }),
  ).toBeVisible();
  await expect(
    page.getByText("Settings are saved locally; set them once."),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Audio Settings" }),
  ).toBeHidden();

  const captureModeGroup = page.getByRole("radiogroup", {
    name: "Capture mode",
  });
  const recordingSettingsTabs = page.getByRole("tablist", {
    name: "Recording settings",
  });
  const captureProfileSelect = page.getByRole("combobox", {
    name: "Capture profile",
  });
  const sourceSelect = page.getByRole("combobox", {
    name: /^Capture source$/,
  });
  const settingsPanel = page.locator('[data-onboarding="capture-settings"]');
  const inactiveGameButton = page.getByRole("button", {
    name: /Path of Exile 1/,
  });

  const sessionOption = captureModeGroup.getByRole("radio", {
    name: "Session Recording",
  });
  const rewindOption = captureModeGroup.getByRole("radio", { name: "Rewind" });
  await expect
    .poll(async () => {
      const [containerBox, sessionBox, rewindBox] = await Promise.all([
        captureModeGroup.boundingBox(),
        sessionOption.boundingBox(),
        rewindOption.boundingBox(),
      ]);
      if (!containerBox || !sessionBox || !rewindBox) {
        return false;
      }
      return containerBox.width <= sessionBox.width + rewindBox.width + 10;
    })
    .toBe(true);
  await expect
    .poll(async () => {
      const active = await rewindOption.evaluate(
        (element) => getComputedStyle(element).backgroundColor,
      );
      const inactive = await sessionOption.evaluate(
        (element) => getComputedStyle(element).backgroundColor,
      );
      return active !== inactive;
    })
    .toBe(true);
  await expect
    .poll(async () => {
      const box = await page
        .getByRole("button", { exact: true, name: "Start" })
        .boundingBox();
      return box?.height ?? Number.POSITIVE_INFINITY;
    })
    .toBe(28);

  await unlockCaptureProfile(page);
  await sessionOption.click();
  await expect
    .poll(async () => {
      const calls = await getDashboardE2ECalls(page);

      return calls.captureModeChanges.at(-1);
    })
    .toBe("session");
  await expect(page.getByText("Session Recording selected.")).toBeVisible();

  await page.getByRole("button", { exact: true, name: "Start" }).click();
  await expect
    .poll(async () => {
      const calls = await getDashboardE2ECalls(page);

      return calls.startRunRecordingCount;
    })
    .toBe(1);
  await expect(captureProfileSelect).toBeDisabled();
  await expect(sourceSelect).toBeDisabled();
  await expect(
    settingsPanel
      .getByRole("button", { name: "Unlock capture profile" })
      .filter({ hasText: "Locked" }),
  ).toBeDisabled();
  await expect(inactiveGameButton).toBeDisabled();
  await page.getByRole("button", { name: "Stop & Save Recording" }).click();
  await expect
    .poll(async () => {
      const calls = await getDashboardE2ECalls(page);

      return calls.stopRunRecordingCount;
    })
    .toBe(1);

  await rewindOption.click();
  await page.getByRole("button", { exact: true, name: "Start" }).click();
  await expect
    .poll(async () => {
      const calls = await getDashboardE2ECalls(page);

      return calls.startBufferCount;
    })
    .toBe(1);
  await expect(captureProfileSelect).toBeDisabled();
  await expect(sourceSelect).toBeDisabled();
  await expect(inactiveGameButton).toBeDisabled();
  await page.getByRole("button", { name: "Disable Rewind" }).click();
  await expect
    .poll(async () => {
      const calls = await getDashboardE2ECalls(page);

      return calls.stopBufferCount;
    })
    .toBe(1);

  await unlockCaptureProfile(page);
  await page
    .getByRole("combobox", { name: /^Resolution/ })
    .selectOption("1920x1080");
  await page.getByRole("button", { name: "30 FPS" }).click();
  await page
    .getByRole("combobox", { name: /^Video encoder/ })
    .selectOption("hardware_h265");
  await page
    .getByRole("combobox", { name: /^Recording quality/ })
    .selectOption("ultra");
  await page
    .getByRole("combobox", { name: /^Clip quality/ })
    .selectOption("low");
  await recordingSettingsTabs.getByRole("tab", { name: "Recording" }).click();
  await expect(
    page.getByRole("heading", { name: "Recording Settings" }),
  ).toBeVisible();
  await expect(
    page.getByLabel("Hide Hinekora overlays from recording"),
  ).toBeChecked();
  await expect(
    page.getByLabel("Start recording automatically"),
  ).not.toBeChecked();
  await page.getByLabel("Start recording automatically").check();
  await page.getByLabel("Hide Hinekora overlays from recording").uncheck();
  await recordingSettingsTabs.getByRole("tab", { name: "Rewind" }).click();
  await expect(
    page.getByRole("heading", { name: "Rewind Settings" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "45 second death clip duration" })
    .click();
  await expect(page.getByLabel("Start rewind automatically")).not.toBeChecked();
  await page.getByLabel("Start rewind automatically").check();
  await expect(
    page.getByLabel("Hide Hinekora overlays from rewind"),
  ).toBeChecked();
  await page.getByLabel("Hide Hinekora overlays from rewind").uncheck();
  await recordingSettingsTabs.getByRole("tab", { name: "Audio" }).click();
  await expect(
    page.getByRole("heading", { name: "Audio Settings" }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: /^Audio input/ })
    .selectOption("device:0");
  await page
    .getByRole("combobox", { name: /^Audio output/ })
    .selectOption("device:0");
  await page.getByRole("button", { name: "Refresh audio devices" }).click();

  await expect
    .poll(async () => {
      const calls = await getDashboardE2ECalls(page);

      return calls.settingsUpdates;
    })
    .toEqual(
      expect.arrayContaining([
        expect.objectContaining({ recordingOutputResolution: "1920x1080" }),
        expect.objectContaining({ recordingFps: 30 }),
        expect.objectContaining({ recordingEncoder: "hardware_h265" }),
        expect.objectContaining({ recordingRunQuality: "ultra" }),
        expect.objectContaining({ recordingClipQuality: "low" }),
        expect.objectContaining({ recordingAutoStartMode: "recording" }),
        expect.objectContaining({ recordingAutoStartMode: "rewind" }),
        expect.objectContaining({ deathClipSeconds: 45 }),
        expect.objectContaining({ recordingHideOverlaysFromRecording: false }),
        expect.objectContaining({ recordingHideOverlaysFromRewind: false }),
        expect.objectContaining({ recordingAudioInputDeviceId: "{mic-1}" }),
        expect.objectContaining({
          recordingAudioOutputDeviceId: "{speakers-1}",
        }),
      ]),
    );
  await expect
    .poll(async () => {
      const calls = await getDashboardE2ECalls(page);

      return calls.audioDeviceRequests.at(-1);
    })
    .toEqual({ forceRefresh: true });
});

test("covers keybind settings keyboard recording", async ({ page }) => {
  await setupDashboardE2E(page);
  await page.goto("/#/settings?tab=keybinds");

  await expect(
    page.getByRole("heading", { exact: true, name: "Settings" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { exact: true, name: "Keybinds" }),
  ).toBeVisible();
  await expect(page.getByText("ALT + B")).toBeVisible();
  await expect(page.getByText("ALT + C")).toBeVisible();

  await page.getByRole("button", { name: "Edit Keybind" }).first().click();
  await page.keyboard.press("Alt+M");
  await expect
    .poll(async () => {
      const calls = await getDashboardE2ECalls(page);

      return calls.settingsUpdates;
    })
    .toEqual(
      expect.arrayContaining([
        expect.objectContaining({ keybindManualBookmark: "Alt+M" }),
      ]),
    );

  await page.getByRole("button", { name: "Edit Keybind" }).first().click();
  const recordingPrompt = page.getByText("Press key");
  await expect(recordingPrompt).toBeVisible();
  await page.evaluate(() => {
    window.dispatchEvent(
      new MouseEvent("mousedown", {
        bubbles: true,
        button: 3,
      }),
    );
  });
  await expect(recordingPrompt).toBeVisible();
  expect((await getDashboardE2ECalls(page)).settingsUpdates).not.toEqual(
    expect.arrayContaining([
      expect.objectContaining({ keybindManualBookmark: "Mouse4" }),
    ]),
  );
  await page.getByRole("button", { name: "Cancel" }).click();

  await expect(recordingPrompt).not.toBeVisible();
});

test("keeps content-width tabs on one horizontally scrollable row", async ({
  page,
}) => {
  await setupDashboardE2E(page, {
    initialHash: "/#/settings?tab=keybinds",
    skipDashboardShellChecks: true,
  });

  const settingsTabs = page.getByRole("tablist", {
    name: "Settings sections",
  });
  await expect(settingsTabs).toBeVisible();

  const layout = await settingsTabs.evaluate((element) => {
    element.style.maxWidth = "320px";
    element.style.width = "320px";
    const tabs = Array.from(
      element.querySelectorAll<HTMLElement>('[role="tab"]'),
    );

    return {
      clientWidth: element.clientWidth,
      rowOffsets: [...new Set(tabs.map((tab) => tab.offsetTop))],
      scrollWidth: element.scrollWidth,
    };
  });

  expect(layout.rowOffsets).toHaveLength(1);
  expect(layout.scrollWidth).toBeGreaterThan(layout.clientWidth);
});

test("persists per-overlay game focus preferences", async ({ page }) => {
  await setupDashboardE2E(page, {
    initialHash: "/#/settings?tab=overlay",
    skipDashboardShellChecks: true,
  });

  const recorderToggle = page.getByLabel(
    "Keep recording controls visible while a game is running",
  );
  const recorderStartMinimizedToggle = page.getByLabel(
    "Start recording overlay minimized",
  );
  const auraToggle = page.getByLabel(
    "Keep aura overlay visible while a game is running",
  );
  const overlayCaptureToggle = page.getByLabel("Include overlays in captures");
  const clipPreviewToggle = page.getByLabel(
    "Keep clip previews visible while a game is running",
  );
  const gridLinesToggle = page.getByLabel(
    "Keep grid lines overlay visible while a game is running",
  );

  await expect(recorderToggle).not.toBeChecked();
  await expect(recorderStartMinimizedToggle).not.toBeChecked();
  await expect(auraToggle).not.toBeChecked();
  await expect(overlayCaptureToggle).not.toBeChecked();
  await expect(clipPreviewToggle).not.toBeChecked();
  await expect(gridLinesToggle).not.toBeChecked();
  await expect(page.getByText("Hidden when game is not focused")).toHaveCount(
    4,
  );
  await expect(
    page.getByText("These settings work best with two or more monitors."),
  ).toBeVisible();

  await recorderStartMinimizedToggle.click();
  await expect(recorderStartMinimizedToggle).toBeChecked();
  await overlayCaptureToggle.click();
  await expect(overlayCaptureToggle).toBeChecked();

  for (const toggle of [
    recorderToggle,
    auraToggle,
    clipPreviewToggle,
    gridLinesToggle,
  ]) {
    await toggle.click();
    await expect(toggle).toBeChecked();
  }

  await expect(page.getByText("Always visible")).toHaveCount(4);

  await expect
    .poll(async () => (await getDashboardE2ECalls(page)).settingsUpdates)
    .toEqual(
      expect.arrayContaining([
        { recorderOverlayStartMinimized: true },
        { overlayWindowsIncludeInCaptures: true },
        { recorderOverlayIgnoreGameFocus: true },
        { auraOverlayIgnoreGameFocus: true },
        { clipPreviewOverlayIgnoreGameFocus: true },
        { gridLinesOverlayIgnoreGameFocus: true },
      ]),
    );
});

test("restores and persists overlay Developer Tools", async ({ page }) => {
  await setupDashboardE2E(page, {
    initialHash: "/#/settings?tab=troubleshooting",
    overlayDevToolsEnabled: true,
    skipDashboardShellChecks: true,
  });

  const toggle = page.getByLabel("Overlay Developer Tools");
  await expect(toggle).toBeChecked();

  await toggle.click();
  await expect(toggle).not.toBeChecked();

  await expect
    .poll(async () => (await getDashboardE2ECalls(page)).settingsUpdates)
    .toContainEqual({ overlayDevToolsEnabled: false });
});

test("shows and copies the pseudonymous user ID from privacy settings", async ({
  page,
}) => {
  await setupDashboardE2E(page, {
    initialHash: "/#/settings?tab=privacy",
    skipDashboardShellChecks: true,
  });

  const userIdInput = page.getByRole("textbox", {
    name: "Pseudonymous user ID",
  });
  await expect(userIdInput).toHaveAttribute("type", "password");
  await expect(userIdInput).toHaveValue("3f886c8b-18cf-4a48-8cdd-6a51cd44c6d5");

  await page.getByRole("button", { name: "Copy pseudonymous user ID" }).click();
  await expect(page.getByRole("status")).toHaveText("User ID copied.");
  await expect
    .poll(async () => (await getDashboardE2ECalls(page)).clipboardWrites)
    .toEqual(["3f886c8b-18cf-4a48-8cdd-6a51cd44c6d5"]);
});

test("restores clips view and media league across library routes", async ({
  page,
}) => {
  await setupDashboardE2E(page);

  await page.getByRole("link", { name: "Clips" }).click();
  await page.getByRole("tab", { name: "Manual Replays" }).click();
  await page.getByLabel("Library league").selectOption("Standard");

  for (const route of ["Recordings", "Rewinds", "Bookmarks", "Draft Edits"]) {
    await page.getByRole("link", { name: route, exact: true }).click();
    await expect(page.getByLabel("Library league")).toHaveValue("Standard");
  }

  await page.getByRole("link", { name: "Clips" }).click();
  await expect(
    page.getByRole("tab", { name: "Manual Replays" }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(page.getByLabel("Library league")).toHaveValue("Standard");

  await page.getByLabel("Library league").selectOption("__all__");
  await selectAppBarGame(page, "poe1");
  await expect(page.getByLabel("Library league")).toHaveValue("Mirage");
  await page.getByLabel("Library league").selectOption("Standard");
  await selectAppBarGame(page, "poe2");
  await expect(page.getByLabel("Library league")).toHaveValue("__all__");

  await expect
    .poll(async () => (await getDashboardE2ECalls(page)).settingsUpdates)
    .toEqual(
      expect.arrayContaining([
        { clipsLibraryView: "manual" },
        { poe1MediaLibraryLeague: "Standard" },
        { poe2MediaLibraryLeague: "__all__" },
        { poe2MediaLibraryLeague: "Standard" },
      ]),
    );
});

test("shows the full-run recording lifecycle without a rewind phantom row", async ({
  page,
}) => {
  await setupDashboardE2E(page, {
    initialHash: "/#/recordings",
    skipDashboardShellChecks: true,
  });
  const transientRow = page.getByTestId("transient-run-recording-row");
  const startedAt = "2026-09-05T10:00:00.000Z";

  await emitDashboardRecorderStatus(page, {
    activeGame: "poe2",
    isStoppingRecording: false,
    recording: true,
    recordingStartedAt: startedAt,
    runRecordingActive: true,
    runRecordingSession: {
      framesPerSecond: 60,
      path: "C:/Hinekora/Recordings/2026-09-05_10-00-00.mp4",
      sourceGame: "poe2",
      sourceLeague: "Runes of Aldur",
      startedAt,
      state: "recording",
      stoppedAt: null,
    },
  });
  await expect(transientRow).toContainText("Active recording");
  await expect(transientRow).toContainText("Recording");

  await emitDashboardRecorderStatus(page, {
    activeGame: "poe2",
    isStoppingRecording: true,
    recording: false,
    runRecordingActive: false,
    runRecordingSession: {
      framesPerSecond: 60,
      path: "C:/Hinekora/Recordings/2026-09-05_10-00-00.mp4",
      sourceGame: "poe2",
      sourceLeague: "Runes of Aldur",
      startedAt,
      state: "processing",
      stoppedAt: "2026-09-05T10:01:00.000Z",
    },
  });
  await expect(transientRow).toContainText("Processing recording");
  await expect(transientRow).toContainText("Processing");

  const recordingId = "saved-recording";
  await emitDashboardRecordingsChanged(
    page,
    {
      availableLeagues: ["Standard", "Runes of Aldur"],
      items: [
        {
          createdAt: startedAt,
          durationSeconds: 60,
          exists: true,
          fileName: "2026-09-05_10-00-00.mp4",
          framesPerSecond: 60,
          id: recordingId,
          path: "C:/Hinekora/Recordings/2026-09-05_10-00-00.mp4",
          sizeBytes: 1_024,
          sourceGame: "poe2",
          sourceLeague: "Runes of Aldur",
          startedAt,
          stoppedAt: "2026-09-05T10:01:00.000Z",
          updatedAt: "2026-09-05T10:01:00.000Z",
        },
      ],
      pageCount: 1,
      pageIndex: 0,
      pageSize: 20,
      sortBy: "createdAt",
      sortDirection: "desc",
      totalCount: 1,
    },
    [recordingId],
  );
  await expect(page.getByText("2026-09-05_10-00-00.mp4")).toBeVisible();
  await expect(
    page.locator(".badge-success").filter({ hasText: /^Saved$/ }),
  ).toBeVisible();

  await emitDashboardRecorderStatus(page, {
    activeGame: null,
    isStoppingRecording: false,
    recordingStartedAt: null,
    runRecordingSession: null,
  });
  await expect(transientRow).toHaveCount(0);

  await emitDashboardRecorderStatus(page, {
    activeGame: "poe2",
    bufferActive: false,
    isStoppingRecording: true,
    recordingStartedAt: startedAt,
    runRecordingActive: false,
    runRecordingSession: null,
  });
  await expect(transientRow).toHaveCount(0);
});

test("recovers from update failures before metadata arrives and offers installation", async ({
  page,
}) => {
  await setupDashboardE2E(page);
  const state = {
    updateInfo: null,
    status: "error" as const,
    error: "Could not check or download updates. Try again.",
    downloadProgress: { percent: 0, totalBytes: 0, transferredBytes: 0 },
  };
  const before = (await getDashboardE2ECalls(page)).updaterCheckCount;
  await emitDashboardUpdaterState(page, state);
  await page.getByRole("button", { name: "Retry update" }).click();
  expect((await getDashboardE2ECalls(page)).updaterCheckCount).toBe(before + 1);
  await emitDashboardUpdaterState(page, {
    ...state,
    status: "downloading",
    error: null,
    downloadProgress: { percent: -1, totalBytes: 0, transferredBytes: 0 },
  });
  await expect(page.getByText("Updating...", { exact: true })).toBeVisible();
  await emitDashboardUpdaterState(page, {
    ...state,
    status: "ready",
    error: null,
    updateInfo: {
      updateAvailable: true,
      currentVersion: "1.0.0",
      latestVersion: "1.1.0-beta.3",
      manualDownload: false,
      publishedAt: "2026-12-10T00:00:00.000Z",
      releaseName: "Beta",
      releaseNotes: "Changes",
      releaseUrl:
        "https://github.com/navali-creations/hinekora/releases/tag/v1.1.0-beta.3",
    },
  });
  await page
    .getByRole("button", { name: "Restart to apply Hinekora v1.1.0-beta.3" })
    .click();
  expect((await getDashboardE2ECalls(page)).updaterInstallCount).toBe(1);
  await expectNoUnexpectedDashboardBridgeCalls(page);
});
