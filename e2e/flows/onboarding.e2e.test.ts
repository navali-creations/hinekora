import { expect, type Page, test } from "@playwright/test";

import {
  expectNoUnexpectedDashboardBridgeCalls,
  getDashboardE2ECalls,
  setupDashboardE2E,
} from "../helpers/dashboard-fixture";

test.afterEach(async ({ page }) => {
  await expectNoUnexpectedDashboardBridgeCalls(page);
});

async function openDashboardTour(page: Page, platform: NodeJS.Platform) {
  await setupDashboardE2E(page, {
    platform,
    initialHash: "/#/settings?tab=help",
    skipDashboardShellChecks: true,
  });
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.getByRole("button", { name: "Reset Tour", exact: true }).click();
  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
}

for (const platform of ["linux", "win32"] as const) {
  test(`keeps the ${platform} source tour visible when opened, resized, and scrolled`, async ({
    page,
  }) => {
    await openDashboardTour(page, platform);
    const source = page.getByRole("combobox", {
      name: "Capture source",
      exact: true,
    });
    if (platform === "linux") {
      await expect(source.locator("option")).toHaveCount(1);
      await expect(source).toHaveValue("portal:desktop");
    } else {
      await expect(
        source.locator('option[value="portal:desktop"]'),
      ).toHaveCount(0);
    }
    await page
      .getByRole("button", {
        name: "Beacon trigger for capture-source",
        exact: true,
      })
      .click();
    const popover = page.getByRole("dialog", {
      name: "Capture source",
      exact: true,
    });
    const heading = popover.getByText("Capture source", { exact: true });
    const acknowledge = popover.getByRole("button", {
      name: "Got it",
      exact: true,
    });
    await expect(popover).toBeVisible();
    await expect(popover).toHaveCSS("opacity", "1");
    await expect(popover).toBeInViewport({ ratio: 1 });
    await expect(heading).toBeInViewport({ ratio: 1 });
    await expect(acknowledge).toBeInViewport({ ratio: 1 });

    await page.setViewportSize({ width: 1200, height: 560 });
    await expect(popover).toBeInViewport({ ratio: 1 });
    await expect(heading).toBeInViewport({ ratio: 1 });
    await expect(acknowledge).toBeInViewport({ ratio: 1 });
    const content = popover.getByTestId("onboarding-popover-content");
    await content.hover();
    await page.mouse.wheel(0, 1000);
    await expect
      .poll(() => content.evaluate((el) => el.scrollTop))
      .toBeGreaterThan(0);
    await expect(popover).toBeInViewport({ ratio: 1 });
    await expect(acknowledge).toBeInViewport({ ratio: 1 });
    await acknowledge.click();
    await expect(popover).not.toBeVisible();
    await expect
      .poll(async () =>
        (await getDashboardE2ECalls(page)).settingsUpdates.some((update) =>
          update.onboardingDismissedBeacons?.includes("capture-source"),
        ),
      )
      .toBe(true);
  });

  test(`keeps the other ${platform} dashboard hints within the viewport`, async ({
    page,
  }) => {
    await openDashboardTour(page, platform);
    for (const id of [
      "game-selector",
      "overlay-icon",
      "capture-mode",
      "capture-profiles",
      "capture-settings",
      "start-recording",
    ]) {
      await page
        .getByRole("button", { name: `Beacon trigger for ${id}`, exact: true })
        .click();
      const popover = page.locator("[data-repere-popover]:popover-open");
      await expect(popover).toHaveCSS("opacity", "1");
      await expect(popover).toBeInViewport({ ratio: 1 });
      const acknowledge = popover.getByRole("button", {
        name: "Got it",
        exact: true,
      });
      await expect(acknowledge).toBeInViewport({ ratio: 1 });
      await acknowledge.click();
      await expect(popover).not.toBeVisible();
    }
  });
}
