import { expect, type Locator, type Page, test } from "@playwright/test";

import type { CapturePreviewSource } from "../../types";
import { selectAppBarGame } from "../helpers/appbar-fixture";
import {
  expectNoUnexpectedDashboardBridgeCalls,
  getDashboardE2ECalls,
  setDashboardCaptureSources,
  setupDashboardE2E,
} from "../helpers/dashboard-fixture";

const profileScreenSource: CapturePreviewSource = {
  displayId: "1",
  height: 1440,
  id: "screen:1:0",
  kind: "screen",
  name: "Screen 1 (Display Model)",
  thumbnailDataUrl: null,
  width: 2560,
};
const poe1WindowSource: CapturePreviewSource = {
  displayId: null,
  game: "poe1",
  height: 1440,
  id: "window:poe1:profiles",
  kind: "window",
  name: "Path of Exile 1",
  thumbnailDataUrl: null,
  width: 2560,
};
const poe2WindowSource: CapturePreviewSource = {
  displayId: null,
  game: "poe2",
  height: 1440,
  id: "window:poe2:profiles",
  kind: "window",
  name: "Path of Exile 2",
  thumbnailDataUrl: null,
  width: 2560,
};

async function unlockCaptureProfile(page: Page): Promise<void> {
  const settingsPanel = page.locator('[data-onboarding="capture-settings"]');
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

async function lockCaptureProfile(page: Page): Promise<void> {
  const settingsPanel = page.locator('[data-onboarding="capture-settings"]');
  const lockChip = settingsPanel
    .getByRole("button", { name: "Lock capture profile" })
    .filter({ hasText: "Unlocked" });

  await expect(lockChip).toBeVisible();
  await lockChip.click();
  await expect(
    settingsPanel
      .getByRole("button", { name: "Unlock capture profile" })
      .filter({ hasText: "Locked" }),
  ).toBeVisible();
}

async function expectSourceOptionDisabled(
  sourceSelect: Locator,
  value: string,
  disabled: boolean,
): Promise<void> {
  await expect(
    sourceSelect.locator(`option[value="${value}"]`),
  ).toHaveJSProperty("disabled", disabled);
}

async function openCaptureSettingsTab(page: Page, name: string): Promise<void> {
  await page
    .getByRole("tablist", { name: "Recording settings" })
    .getByRole("tab", { name })
    .click();
}

async function flushDashboardAsyncWork(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        queueMicrotask(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

test.afterEach(async ({ page }) => {
  await expectNoUnexpectedDashboardBridgeCalls(page);
});

test("creates and deletes custom capture profiles from Data & Storage", async ({
  page,
}) => {
  await setupDashboardE2E(page, {
    initialHash: "/#/settings?tab=data-storage",
    skipDashboardShellChecks: true,
  });
  const panel = page
    .getByRole("heading", { name: "Capture Profiles", exact: true })
    .locator("..")
    .locator("..");
  await panel.getByLabel("Capture profile name").fill("Custom audit capture");
  await panel.getByRole("button", { name: "Add", exact: true }).click();
  await expect(
    panel.getByRole("button", { name: "Custom audit capture", exact: true }),
  ).toBeVisible();
  await panel
    .getByRole("button", { name: "Delete Custom audit capture", exact: true })
    .click();
  await expect(
    panel.getByRole("button", { name: "Custom audit capture", exact: true }),
  ).toHaveCount(0);
});

test("covers capture profile game switching, source sync, field persistence, and locking", async ({
  page,
}) => {
  await setupDashboardE2E(page, { settingsUpdateDelayMs: 100 });
  await setDashboardCaptureSources(page, [
    profileScreenSource,
    poe1WindowSource,
    poe2WindowSource,
  ]);
  await page.getByRole("button", { exact: true, name: "Refresh" }).click();

  const captureProfileSelect = page.getByRole("combobox", {
    name: "Capture profile",
  });
  const sourceSelect = page.getByRole("combobox", {
    name: /^Capture source$/,
  });

  await expect(captureProfileSelect).toHaveValue("capture-profile-1");
  await expect(captureProfileSelect.locator("option")).toHaveText([
    "Default PoE 1 Profile",
    "PoE 1 Capture",
    "Default PoE 2 Profile",
    "PoE 2 Capture",
  ]);
  await expect(sourceSelect.locator("option")).toHaveText([
    profileScreenSource.name,
    poe1WindowSource.name,
    poe2WindowSource.name,
  ]);
  await expectSourceOptionDisabled(sourceSelect, profileScreenSource.id, false);
  await expectSourceOptionDisabled(sourceSelect, poe1WindowSource.id, true);
  await expectSourceOptionDisabled(sourceSelect, poe2WindowSource.id, false);

  await selectAppBarGame(page, "poe1");
  await expect(captureProfileSelect).toHaveValue("default-capture-poe1");
  await expect(sourceSelect).toHaveValue(poe1WindowSource.id);
  await expectSourceOptionDisabled(sourceSelect, profileScreenSource.id, false);
  await expectSourceOptionDisabled(sourceSelect, poe1WindowSource.id, false);
  await expectSourceOptionDisabled(sourceSelect, poe2WindowSource.id, true);
  await captureProfileSelect.selectOption("capture-profile-poe1");
  await expect(captureProfileSelect).toHaveValue("capture-profile-poe1");
  await expect(sourceSelect).toHaveValue(poe1WindowSource.id);

  await unlockCaptureProfile(page);
  await sourceSelect.selectOption(poe1WindowSource.id);
  await expect
    .poll(async () => {
      const calls = await getDashboardE2ECalls(page);

      return calls.captureProfileUpdates;
    })
    .toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "capture-profile-poe1",
          captureTarget: expect.objectContaining({
            game: "poe1",
            id: poe1WindowSource.id,
            kind: "window",
            label: "Path of Exile 1",
          }),
        }),
      ]),
    );

  await page
    .getByRole("combobox", { name: /^Resolution/ })
    .selectOption("2560x1440");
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

  await openCaptureSettingsTab(page, "Recording");
  const startRecordingAutomatically = page.getByLabel(
    "Start recording automatically",
  );
  await expect(startRecordingAutomatically).not.toBeChecked();
  await startRecordingAutomatically.click();
  await expect(startRecordingAutomatically).toBeChecked();
  const hideOverlaysFromRecording = page.getByLabel(
    "Hide Hinekora overlays from recording",
  );
  await expect(hideOverlaysFromRecording).toBeChecked();
  await hideOverlaysFromRecording.click();
  await expect(hideOverlaysFromRecording).not.toBeChecked();

  await openCaptureSettingsTab(page, "Rewind");
  await page
    .getByRole("button", { name: "45 second death clip duration" })
    .click();
  const startRewindAutomatically = page.getByLabel(
    "Start rewind automatically",
  );
  await expect(startRewindAutomatically).not.toBeChecked();
  await startRewindAutomatically.click();
  await expect(startRewindAutomatically).toBeChecked();
  const hideOverlaysFromRewind = page.getByLabel(
    "Hide Hinekora overlays from rewind",
  );
  await expect(hideOverlaysFromRewind).toBeChecked();
  await hideOverlaysFromRewind.click();
  await expect(hideOverlaysFromRewind).not.toBeChecked();

  await openCaptureSettingsTab(page, "Audio");
  await page
    .getByRole("combobox", { name: /^Audio input/ })
    .selectOption("device:0");
  await page
    .getByRole("combobox", { name: /^Audio output/ })
    .selectOption("device:0");

  await expect
    .poll(async () => {
      const calls = await getDashboardE2ECalls(page);

      return calls.captureProfileUpdates;
    })
    .toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "capture-profile-poe1",
          recordingOutputResolution: "2560x1440",
        }),
        expect.objectContaining({
          id: "capture-profile-poe1",
          recordingFps: 30,
        }),
        expect.objectContaining({
          id: "capture-profile-poe1",
          recordingEncoder: "hardware_h265",
        }),
        expect.objectContaining({
          id: "capture-profile-poe1",
          recordingRunQuality: "ultra",
        }),
        expect.objectContaining({
          id: "capture-profile-poe1",
          recordingClipQuality: "low",
        }),
        expect.objectContaining({
          id: "capture-profile-poe1",
          recordingAutoStartMode: "recording",
        }),
        expect.objectContaining({
          id: "capture-profile-poe1",
          recordingAutoStartMode: "rewind",
        }),
        expect.objectContaining({
          id: "capture-profile-poe1",
          deathClipSeconds: 45,
        }),
        expect.objectContaining({
          id: "capture-profile-poe1",
          recordingHideOverlaysFromRecording: false,
        }),
        expect.objectContaining({
          id: "capture-profile-poe1",
          recordingHideOverlaysFromRewind: false,
        }),
        expect.objectContaining({
          id: "capture-profile-poe1",
          recordingAudioInputDeviceId: "{mic-1}",
        }),
        expect.objectContaining({
          id: "capture-profile-poe1",
          recordingAudioOutputDeviceId: "{speakers-1}",
        }),
      ]),
    );

  await selectAppBarGame(page, "poe2");
  await expect(captureProfileSelect).toHaveValue("capture-profile-1");
  await expect(sourceSelect).toHaveValue(profileScreenSource.id);
  await expectSourceOptionDisabled(sourceSelect, poe1WindowSource.id, true);
  await expectSourceOptionDisabled(sourceSelect, poe2WindowSource.id, false);
  await openCaptureSettingsTab(page, "Capture");
  await sourceSelect.selectOption(poe2WindowSource.id);
  await expect
    .poll(async () => {
      const calls = await getDashboardE2ECalls(page);

      return calls.captureProfileUpdates;
    })
    .toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "capture-profile-1",
          captureTarget: expect.objectContaining({
            game: "poe2",
            id: poe2WindowSource.id,
            kind: "window",
            label: "Path of Exile 2",
          }),
        }),
      ]),
    );

  await lockCaptureProfile(page);
  const updateCountAfterLock = (await getDashboardE2ECalls(page))
    .captureProfileUpdates.length;
  await expect(page.getByRole("button", { name: "60 FPS" })).toBeDisabled();
  await flushDashboardAsyncWork(page);
  const callsAfterLockedSettingsUpdate = await getDashboardE2ECalls(page);
  expect(callsAfterLockedSettingsUpdate.captureProfileUpdates).toHaveLength(
    updateCountAfterLock,
  );
});

test("removes the Profiles settings tab and keeps transfer in Aura Manager actions", async ({
  page,
}) => {
  await setupDashboardE2E(page);
  await page.goto("/#/settings?tab=profiles");
  await expect(
    page.getByRole("heading", { exact: true, name: "Settings" }),
  ).toBeVisible();
  await expect(
    page.getByRole("tab", { name: "Profiles", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Profile Export / Import" }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: "Aura Manager", exact: true }).click();
  await page.getByText("Profile actions", { exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Export profiles", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Import profiles", exact: true }),
  ).toBeVisible();
});
