import { expect, test } from "@playwright/test";

import { createAuraWorkflowsTestFixture } from "../../types/test-fixtures/aura-workflows";
import {
  expectNoUnexpectedDashboardBridgeCalls,
  getDashboardE2ECalls,
  setupDashboardE2E,
} from "../helpers/dashboard-fixture";

test.afterEach(async ({ page }) => {
  await expectNoUnexpectedDashboardBridgeCalls(page);
});

test("positions cards whose IDs match JavaScript prototype properties", async ({
  page,
}) => {
  const { workflow, profiles } = createAuraWorkflowsTestFixture();
  const ids = ["constructor", "__proto__", "toString"];
  workflow.whens.forEach((when, index) => {
    when.id = ids[index]!;
    workflow.options[index]!.conditions[0]!.whenId = when.id;
  });
  await setupDashboardE2E(page, {
    initialHash: "/#/profile-workflows",
    skipDashboardShellChecks: true,
    auraWorkflows: workflow,
    profile: profiles[0]!,
  });
  for (const id of ids) {
    const card = page.locator(`.react-flow__node[data-id="${id}"]`);
    await expect(card).toHaveAttribute("style", /transform: translate\(/);
    await expect(card).not.toHaveAttribute("style", /NaN|undefined/);
  }
});

test("connects cards using Enter and Space", async ({ page }) => {
  const { workflow, profiles } = createAuraWorkflowsTestFixture();
  workflow.whens.push({ id: "keyboard-game", type: "game" });
  await setupDashboardE2E(page, {
    initialHash: "/#/profile-workflows",
    skipDashboardShellChecks: true,
    auraWorkflows: workflow,
    profile: profiles[0]!,
  });
  const output = page.locator(
    '[data-workflow-node="keyboard-game"] .aw-port-out',
  );
  const input = page.locator('[data-workflow-node="option-game"] .aw-port-in');
  const group = page.locator('[data-workflow-node="option-game"]');
  await output.focus();
  await page.keyboard.press("Enter");
  await expect(output).toHaveAttribute("aria-pressed", "true");
  await input.focus();
  await page.keyboard.press("Space");
  await expect(group.getByRole("combobox")).toHaveCount(2);
  await output.focus();
  await page.keyboard.press("Space");
  await input.focus();
  await page.keyboard.press("Enter");
  await expect(group.getByRole("combobox")).toHaveCount(1);
});

test("dragging a profile card changes saved execution priority", async ({
  page,
}) => {
  const { workflow, profiles } = createAuraWorkflowsTestFixture();
  workflow.rules.push({
    ...workflow.rules[0]!,
    id: "broad-rule",
    profileId: profiles[0]!.id,
    optionIds: ["option-game"],
  });
  await setupDashboardE2E(page, {
    initialHash: "/#/profile-workflows",
    skipDashboardShellChecks: true,
    auraWorkflows: workflow,
    profile: profiles[0]!,
  });
  await expect(
    page.locator('[data-workflow-node="broad-rule"]'),
  ).toBeInViewport();
  const first = await page
    .locator('[data-workflow-node="tv-rule"] .aw-grip')
    .boundingBox();
  const second = await page
    .locator('[data-workflow-node="broad-rule"] .aw-grip')
    .boundingBox();
  await page.mouse.move(second!.x + 25, second!.y + second!.height / 2);
  await page.mouse.down();
  await page.mouse.move(first!.x + 25, first!.y - 30, { steps: 12 });
  await page.mouse.up();
  await expect(
    page.locator('[data-workflow-node="broad-rule"] .aw-grip'),
  ).toHaveText("Rule 1");
  await page.getByRole("button", { name: "Save rules", exact: true }).click();
  const calls = await getDashboardE2ECalls(page);
  expect(
    calls.settingsUpdates
      .findLast((update) => update.auraWorkflows)
      ?.auraWorkflows?.rules.map((rule) => rule.id),
  ).toEqual(["broad-rule", "tv-rule"]);
});

test("initial framing includes the measured height of large grouped cards", async ({
  page,
}) => {
  const { workflow, profiles } = createAuraWorkflowsTestFixture();
  workflow.whens = Array.from({ length: 12 }, (_, index) => ({
    id: `when-${index}`,
    type: "game",
  }));
  workflow.options = [
    {
      ...workflow.options[0]!,
      top: 2000,
      operator: "or",
      conditions: workflow.whens.map((when) => ({
        ...workflow.options[0]!.conditions[0]!,
        whenId: when.id,
      })),
    },
  ];
  workflow.rules[0]!.optionIds = [workflow.options[0]!.id];
  await setupDashboardE2E(page, {
    initialHash: "/#/profile-workflows",
    skipDashboardShellChecks: true,
    auraWorkflows: workflow,
    profile: profiles[0]!,
  });
  await expect(page.locator(".aw-node-is select")).toHaveCount(12);

  await expect
    .poll(async () => {
      const canvas = await page.locator(".aw-canvas").boundingBox();
      const group = await page.locator(".aw-node-is").boundingBox();
      return (
        !!canvas &&
        !!group &&
        group.y >= canvas.y &&
        group.y + group.height <= canvas.y + canvas.height
      );
    })
    .toBe(true);
});

test("uses daisyUI selects and exchanges workflow JSON through the more menu", async ({
  page,
}) => {
  const fixture = createAuraWorkflowsTestFixture();
  fixture.workflow.fallbackProfileId = null;
  const returnedJson = JSON.stringify({
    format: "hinekora-profile-workflows",
    formatVersion: 1,
    fallbackProfileId: null,
    rules: [
      {
        profileId: "tv-profile",
        enabled: true,
        operator: "and",
        groups: [{ type: "game", operator: "or", values: ["poe2"] }],
      },
    ],
  });
  await setupDashboardE2E(page, {
    initialHash: "/#/profile-workflows",
    skipDashboardShellChecks: true,
    profile: fixture.profiles[0]!,
    captureSources: [fixture.source],
  });
  await page.evaluate(
    ({ workflow, returnedJson }) => {
      window.electron.profileWorkflows.copyAiPrompt = async () => {
        document.body.dataset.promptCopied = "true";
        return { ok: true };
      };
      window.electron.profileWorkflows.exportJson = async () => {
        document.body.dataset.workflowExport = "workflow";
        return { ok: true };
      };
      window.electron.profileWorkflows.importJson = async (text) =>
        text === returnedJson
          ? { ok: true, workflow }
          : {
              ok: false,
              error: "The JSON does not match the workflow format.",
            };
    },
    { workflow: fixture.workflow, returnedJson },
  );
  const more = page.getByLabel("More workflow options");
  await more.click();
  const menu = page.locator("details").filter({ has: more });
  const descriptionSize = await menu
    .getByText("Update available screens and windows", { exact: true })
    .evaluate((element) => ({
      height: element.getBoundingClientRect().height,
      lineHeight: Number.parseFloat(getComputedStyle(element).lineHeight),
    }));
  expect(descriptionSize.height).toBeCloseTo(descriptionSize.lineHeight, 0);
  await expect(more).toHaveCSS("cursor", "pointer");
  await expect(
    menu.getByText("Context for your AI assistant", { exact: true }),
  ).toBeVisible();
  await expect(menu.getByRole("button")).toHaveCount(4);
  await expect(menu.getByRole("separator")).toHaveCount(2);
  await expect(
    menu.getByRole("button", { name: "Export AI context JSON…", exact: true }),
  ).toHaveCount(0);
  const exportButton = menu.getByRole("button", {
    name: "Export workflow JSON…",
    exact: true,
  });
  await expect(exportButton).toHaveAccessibleDescription(
    "Save the current rules as JSON",
  );
  await expect(exportButton.locator("svg")).toHaveCount(1);
  await expect(exportButton).toHaveCSS("cursor", "pointer");
  const importButton = menu.getByRole("button", {
    name: "Import workflow JSON…",
    exact: true,
  });
  await expect(importButton).toHaveAccessibleDescription(
    "Build rules from a JSON file or text",
  );
  const separator = menu.getByRole("separator").first();
  const exportBounds = await exportButton.boundingBox();
  const dividerBounds = await separator.boundingBox();
  const importBounds = await importButton.boundingBox();
  expect(dividerBounds!.y).toBeGreaterThan(exportBounds!.y);
  expect(dividerBounds!.y).toBeLessThan(importBounds!.y);
  await page
    .getByRole("button", { name: "Copy AI prompt", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("AI prompt copied");
  await expect(page.locator("body")).toHaveAttribute(
    "data-prompt-copied",
    "true",
  );
  await more.click();
  await page
    .getByRole("button", { name: "Export workflow JSON…", exact: true })
    .click();
  await expect(page.locator("body")).toHaveAttribute(
    "data-workflow-export",
    "workflow",
  );
  await more.click();
  await page
    .getByRole("button", { name: "Import workflow JSON…", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Workflow JSON", { exact: true }).fill("invalid");
  await dialog
    .getByRole("button", { name: "Load into editor", exact: true })
    .click();
  await expect(dialog.getByRole("alert")).toContainText("does not match");
  await expect(page.locator(".aw-node-use")).toHaveCount(0);
  await dialog.getByLabel("Upload JSON file (up to 2 MB)").setInputFiles({
    name: "workflow.json",
    mimeType: "application/json",
    buffer: Buffer.from(returnedJson),
  });
  await expect(dialog.getByLabel("Workflow JSON", { exact: true })).toHaveValue(
    returnedJson,
  );
  await dialog
    .getByRole("button", { name: "Load into editor", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator(".aw-preview-card")).toContainText(
    "Show TV layout profile when",
  );
  for (const name of [
    "Add When condition",
    "Add Is option",
    "Add profile rule",
  ]) {
    const add = page.getByLabel(name, { exact: true });
    await expect(add).toHaveCSS("cursor", "pointer");
    await expect(add).toHaveCSS("border-top-style", "solid");
    await expect(add).not.toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
    const headingOffset = await add.evaluate((element) => {
      const heading = element.closest(".aw-column-head")!.querySelector("h2")!;
      const range = document.createRange();
      range.selectNodeContents(heading);
      const text = range.getBoundingClientRect();
      const control = element.getBoundingClientRect();
      const scale = control.height / (element as HTMLElement).offsetHeight;
      return (
        (text.y + text.height / 2 - control.y - control.height / 2) / scale
      );
    });
    expect(headingOffset).toBeGreaterThan(-2);
    expect(headingOffset).toBeLessThan(2);
  }
  const alignment = await page
    .locator(".aw-node-is .aw-node-head")
    .first()
    .evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element.querySelector(".aw-grip")!);
      const text = range.getBoundingClientRect();
      const icon = element.querySelector("button svg")!.getBoundingClientRect();
      return Math.abs(text.y + text.height / 2 - icon.y - icon.height / 2);
    });
  expect(alignment).toBeLessThan(2);
  const previewText = page.locator(".aw-preview-text");
  const previewBackground = await previewText.evaluate(
    (element) => getComputedStyle(element).backgroundColor,
  );
  await previewText.hover();
  await expect(previewText).toHaveCSS("background-color", previewBackground);
  const ruleCard = page.locator(".aw-node-use");
  await ruleCard.locator(".aw-grip").click();
  await expect(ruleCard).toHaveClass(/aw-selected/);
  const outlines = await ruleCard.evaluate((element) => {
    const card = getComputedStyle(element);
    const tab = getComputedStyle(element.querySelector(".aw-rule-enabled")!);
    return {
      cardBorder: card.borderTopWidth,
      tabBorder: tab.borderTopWidth,
      cardRing: card.boxShadow.split(",")[0],
      tabRing: tab.boxShadow.split(",")[0],
    };
  });
  expect(outlines.cardBorder).toBe(outlines.tabBorder);
  expect(outlines.cardRing).toBe(outlines.tabRing);
  await expect(page.getByLabel("Rule 1 profile")).toHaveClass(
    /select select-sm/,
  );
  await expect(page.getByLabel("Condition 1 category")).toHaveClass(
    /select select-sm/,
  );
  await expect(
    page.getByRole("combobox", { name: "Game", exact: true }),
  ).toHaveClass(/select select-sm/);
  await expect(page.locator(".react-flow__attribution")).toHaveCount(0);
  const previewLink = page.locator(".aw-wire-preview .react-flow__edge-path");
  await expect(previewLink).toHaveCSS("stroke-dasharray", "none");
  await expect(previewLink).toHaveCSS("animation-name", "none");
  expect(
    (await getDashboardE2ECalls(page)).settingsUpdates.filter(
      (update) => update.auraWorkflows,
    ),
  ).toHaveLength(0);
  await page.getByRole("button", { name: "Save rules", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Rules saved.");
  expect(
    (await getDashboardE2ECalls(page)).settingsUpdates.at(-1)?.auraWorkflows
      ?.rules[0]?.profileId,
  ).toBe("tv-profile");
});

test("creates and saves a profile workflow from page actions", async ({
  page,
}) => {
  await setupDashboardE2E(page, {
    initialHash: "/#/crop-overlay",
    skipDashboardShellChecks: true,
  });
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  await expect(
    navigation.getByRole("link", { name: "Profile Rules" }),
  ).toBeVisible();
  const labels = await navigation.getByRole("link").allTextContents();
  expect(labels.indexOf("Profile Rules")).toBe(
    labels.indexOf("Aura Manager") + 1,
  );
  await page.getByText("Profile actions", { exact: true }).click();
  const profileMenu = page
    .locator("details")
    .filter({ has: page.getByText("Profile actions", { exact: true }) });
  await expect(profileMenu.locator("ul > li > a, ul > li > button")).toHaveText(
    [
      "Profile rules",
      /Add new profile/,
      /Rename profile/,
      "Duplicate profile",
      /Save changes/,
      "Export profiles",
      "Import profiles",
      /Delete current profile/,
      "Delete all profiles",
    ],
  );
  await expect(profileMenu.getByRole("separator")).toHaveCount(3);
  await expect(
    page.getByRole("button", { name: "Export profiles", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Import profiles", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Profile rules", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Profile Rules" }),
  ).toBeVisible();
  await expect(
    page.getByLabel("Automatic switching", { exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Add When condition", exact: true })
    .click();
  const whenCategories = page.getByRole("list", {
    name: "When condition categories",
  });
  await expect(
    whenCategories.getByRole("button", { name: "Capture source", exact: true }),
  ).toBeEnabled();
  await expect(
    whenCategories.getByRole("button", { name: "Resolution", exact: true }),
  ).toBeEnabled();
  await whenCategories
    .getByRole("button", { name: "Game", exact: true })
    .click();
  await expect(whenCategories).not.toBeVisible();
  const addIs = page.getByLabel("Add Is option");
  await addIs.click();
  const categories = page.getByRole("list", {
    name: "Is condition categories",
  });
  const gameCategory = categories.getByRole("button", {
    name: "Game",
    exact: true,
  });
  await expect(
    categories.getByRole("button", { name: "Capture source", exact: true }),
  ).toBeDisabled();
  await expect(
    categories.getByRole("button", { name: "Resolution", exact: true }),
  ).toBeDisabled();
  const captureChoice = categories.getByRole("button", {
    name: "Capture source",
    exact: true,
  });
  const captureHelp = captureChoice.locator(".aw-add-option-help");
  await captureHelp.hover();
  await expect(captureChoice).toHaveAccessibleDescription(
    "Add a Capture source condition in the When column first to enable this choice.",
  );
  expect((await captureHelp.boundingBox())!.x).toBeGreaterThanOrEqual(
    (await captureChoice.boundingBox())!.x,
  );
  expect((await captureHelp.boundingBox())!.x).toBeLessThan(
    (await captureChoice.locator(".aw-add-option-label").boundingBox())!.x,
  );
  await expect(page.getByRole("tooltip")).toHaveText(
    "Add a Capture source condition in the When column first to enable this choice.",
  );
  await captureChoice.click({ force: true });
  await expect(categories).toBeVisible();
  await expect(page.locator(".aw-node-is")).toHaveCount(0);
  await categories
    .getByRole("button", { name: "Resolution", exact: true })
    .focus();
  await expect(page.getByRole("tooltip")).toHaveText(
    "Add a Resolution condition in the When column first to enable this choice.",
  );
  const triggerBounds = await addIs.boundingBox();
  const menuBounds = await categories.boundingBox();
  expect(menuBounds!.x).toBeLessThan(triggerBounds!.x);
  expect(
    Math.abs(
      menuBounds!.x +
        menuBounds!.width -
        triggerBounds!.x -
        triggerBounds!.width,
    ),
  ).toBeLessThan(2);
  const spacing = await gameCategory.evaluate((element) => ({
    padding: Number.parseFloat(getComputedStyle(element).paddingInline),
    gap: Number.parseFloat(getComputedStyle(element.closest("ul")!).rowGap),
  }));
  expect(spacing.padding).toBeGreaterThanOrEqual(8);
  expect(spacing.gap).toBeGreaterThanOrEqual(2);
  await expect(gameCategory).toHaveCSS("height", "26px");
  await page.keyboard.press("Escape");
  await expect(categories).not.toBeVisible();
  await addIs.click();
  await gameCategory.click();
  await expect(categories).not.toBeVisible();
  await page
    .getByRole("combobox", { name: "Game", exact: true })
    .selectOption("poe2");
  await page
    .getByRole("button", { name: "Add profile rule", exact: true })
    .click();
  const profiles = page.getByRole("list", { name: "Profile choices" });
  const profileName = await page
    .getByLabel("Fallback profile")
    .locator('option[value="profile-1"]')
    .textContent();
  expect(profileName).toBeTruthy();
  await profiles
    .getByRole("button", { name: profileName!, exact: true })
    .click();
  await expect(profiles).not.toBeVisible();
  await expect(page.getByLabel("Rule 1 profile")).toHaveValue("profile-1");
  const header = page
    .locator("header")
    .filter({ has: page.getByRole("heading", { name: "Profile Rules" }) });
  await header.getByRole("button", { name: "Save rules", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Rules saved.");
  const calls = await getDashboardE2ECalls(page);
  const workflow = calls.settingsUpdates.findLast(
    (update) => update.auraWorkflows,
  )?.auraWorkflows;
  expect(workflow?.rules[0]?.enabled).toBe(true);
  expect(workflow?.rules[0]?.optionIds).toHaveLength(1);
  expect(workflow?.options[0]?.conditions[0]?.game).toBe("poe2");
});

test("groups categories, disconnects duplicate selectors, and deletes selected cards", async ({
  page,
}) => {
  const fixture = createAuraWorkflowsTestFixture();
  fixture.workflow.fallbackProfileId = null;
  fixture.workflow.options.push({
    ...fixture.workflow.options[0]!,
    id: "poe1-option",
    conditions: [
      { ...fixture.workflow.options[0]!.conditions[0]!, game: "poe1" },
    ],
  });
  fixture.workflow.rules[0]!.optionIds.push("poe1-option");
  await setupDashboardE2E(page, {
    initialHash: "/#/profile-workflows",
    skipDashboardShellChecks: true,
    auraWorkflows: fixture.workflow,
    profile: fixture.profiles[0]!,
    captureSources: [fixture.source],
  });
  await expect(page.locator(".aw-preview-card")).toContainText(
    "the selected game is Path of Exile 2 and Path of Exile 1 and the capture resolution",
  );
  await page
    .getByRole("button", { name: "Add When condition", exact: true })
    .click();
  await page
    .getByRole("list", { name: "When condition categories" })
    .getByRole("button", { name: "Game", exact: true })
    .click();
  await expect(page.getByLabel("Condition 4 category")).toHaveValue("game");
  await page.keyboard.press("Escape");
  const newWhen = page.locator(".aw-node-when").last(),
    game = page.locator('[data-workflow-node="option-game"]');
  await newWhen.locator(".aw-port-out").click();
  await game.locator(".aw-port-in").click();
  await expect(game.getByRole("combobox")).toHaveCount(2);
  await newWhen.locator(".aw-port-out").click();
  await game.locator(".aw-port-in").click();
  await expect(game.getByRole("combobox")).toHaveCount(1);
  await page.getByLabel("Rule 1 enabled").uncheck();
  await expect(game).toHaveClass(/aw-disabled/);
  await expect(page.locator(".aw-node.aw-related")).toHaveCount(0);
  await expect(page.locator(".aw-wire-enabled")).toHaveCount(0);
  await game.locator(".aw-grip").click();
  await page.keyboard.press("Delete");
  await expect(game).toHaveCount(0);
  await expect(
    page.locator('.react-flow__edge[data-testid*="option-game"]'),
  ).toHaveCount(0);
  await expect(page.locator(".aw-preview-card")).not.toContainText(
    "Path of Exile 2",
  );
  await expect(page.locator(".aw-preview-card")).toContainText(
    "Path of Exile 1",
  );
  const removedWhenId = await newWhen.getAttribute("data-workflow-node");
  await newWhen.locator(".aw-grip").click();
  await page.keyboard.press("Delete");
  await expect(
    page.locator(`[data-workflow-node="${removedWhenId}"]`),
  ).toHaveCount(0);
  await page.locator(".aw-node-use .aw-grip").click();
  await page.keyboard.press("Delete");
  await expect(page.locator(".aw-node-use")).toHaveCount(0);
  await expect(page.locator(".aw-preview-card")).toHaveCount(0);
});

test("dims incompatible cards during connection drags and restores their workflow state", async ({
  page,
}) => {
  const fixture = createAuraWorkflowsTestFixture();
  fixture.workflow.options.push({
    ...fixture.workflow.options[0]!,
    id: "unlinked-game",
    top: 564,
    conditions: [
      { ...fixture.workflow.options[0]!.conditions[0]!, whenId: null },
    ],
  });
  fixture.workflow.rules.push({
    id: "disabled-rule",
    profileId: "desktop-profile",
    enabled: false,
    operator: "and",
    optionIds: ["option-source"],
    top: 520,
  });
  await setupDashboardE2E(page, {
    initialHash: "/#/profile-workflows",
    skipDashboardShellChecks: true,
    auraWorkflows: fixture.workflow,
    profile: fixture.profiles[0]!,
    captureSources: [fixture.source],
  });
  const gameWhen = page.locator('[data-workflow-node="when-game"]');
  const resolutionWhen = page.locator('[data-workflow-node="when-resolution"]');
  const game = page.locator('[data-workflow-node="option-game"]');
  const resolution = page.locator('[data-workflow-node="option-resolution"]');
  const profile = page.locator('[data-workflow-node="tv-rule"]');
  const inactiveProfile = page.locator('[data-workflow-node="disabled-rule"]');
  await expect(game).toBeVisible();
  await resolution.locator(".aw-grip").click();
  const originBounds = (await gameWhen.locator(".aw-port-out").boundingBox())!;
  await page.mouse.move(
    originBounds.x + originBounds.width / 2,
    originBounds.y + originBounds.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    originBounds.x + originBounds.width / 2 + 24,
    originBounds.y + originBounds.height / 2,
    { steps: 4 },
  );
  await expect(gameWhen).not.toHaveClass(/aw-connection-unavailable/);
  await expect(game).not.toHaveClass(/aw-disabled/);
  await expect(resolution).toHaveClass(/aw-connection-unavailable/);
  await expect(resolution).toHaveClass(/aw-disabled/);
  await expect(resolution).not.toHaveClass(/aw-related/);
  await expect(resolutionWhen).toHaveClass(/aw-connection-unavailable/);
  await expect(profile).toHaveClass(/aw-disabled/);
  await expect(
    page.locator('[data-workflow-node="preview:tv-rule"]'),
  ).toHaveClass(/aw-disabled/);
  await expect(page.getByLabel("Rule 1 enabled")).toBeChecked();
  const wrongTarget = (await resolution.locator(".aw-port-in").boundingBox())!;
  await page.mouse.move(
    wrongTarget.x + wrongTarget.width / 2,
    wrongTarget.y + wrongTarget.height / 2,
    { steps: 8 },
  );
  await page.mouse.up();
  await expect(page.locator(".aw-connection-unavailable")).toHaveCount(0);
  await expect(resolution).not.toHaveClass(/aw-disabled/);
  await expect(inactiveProfile).toHaveClass(/aw-disabled/);
  await expect(
    page.getByRole("button", { name: "Save rules", exact: true }),
  ).toBeDisabled();

  // Inputs support dragging backwards to a matching When card.
  const input = (await resolution.locator(".aw-port-in").boundingBox())!;
  await page.mouse.move(input.x + input.width / 2, input.y + input.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    input.x + input.width / 2 - 24,
    input.y + input.height / 2,
    { steps: 4 },
  );
  await expect(resolutionWhen).not.toHaveClass(/aw-disabled/);
  await expect(gameWhen).toHaveClass(/aw-connection-unavailable/);
  const canvas = (await page.locator(".react-flow").boundingBox())!;
  await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + 30, {
    steps: 8,
  });
  await page.mouse.up();
  await expect(page.locator(".aw-connection-unavailable")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Save rules", exact: true }),
  ).toBeDisabled();

  // A valid drop creates its connection and clears the temporary styling.
  const matchingTarget = page.locator(
    '[data-workflow-node="unlinked-game"] .aw-port-in',
  );
  await gameWhen.locator(".aw-port-out").dragTo(matchingTarget);
  await expect(
    page.locator('.react-flow__edge[data-testid*="unlinked-game"]'),
  ).toHaveCount(1);
  await expect(page.locator(".aw-connection-unavailable")).toHaveCount(0);
  await expect(inactiveProfile).toHaveClass(/aw-disabled/);
  await expect(page.getByLabel("Rule 2 enabled")).not.toBeChecked();
  await expect(
    page.getByRole("button", { name: "Save rules", exact: true }),
  ).toBeEnabled();
});

test("pans an infinite canvas and zooms with the wheel without changing rules", async ({
  page,
}) => {
  const fixture = createAuraWorkflowsTestFixture();
  await setupDashboardE2E(page, {
    initialHash: "/#/profile-workflows",
    skipDashboardShellChecks: true,
    auraWorkflows: fixture.workflow,
    profile: fixture.profiles[0]!,
    captureSources: [fixture.source],
  });
  await expect(page.locator(".react-flow")).toBeVisible();
  const controls = page.locator(".aw-controls");
  await expect(controls.getByRole("button")).toHaveCount(3);
  for (const button of await controls.getByRole("button").all()) {
    await expect(button).toHaveCSS("cursor", "pointer");
    await expect(button).toHaveCSS("width", "28px");
    await expect(button).toHaveCSS("height", "28px");
    const icon = await button.locator("svg").boundingBox();
    expect(icon!.width).toBeGreaterThanOrEqual(14);
    expect(icon!.height).toBeGreaterThanOrEqual(14);
  }
  await expect(controls.locator(".aw-fit-icon")).toHaveCSS("fill", "none");
  const viewport = page.locator(".react-flow__viewport");
  const initial = await viewport.getAttribute("style");
  await controls.getByRole("button", { name: /zoom in/i }).click();
  await expect(viewport).not.toHaveAttribute("style", initial!);
  const zoomedIn = await viewport.getAttribute("style");
  await controls.getByRole("button", { name: /zoom out/i }).click();
  await expect(viewport).not.toHaveAttribute("style", zoomedIn!);
  const before = await viewport.getAttribute("style");
  const canvas = await page.locator(".react-flow").boundingBox();
  expect(canvas).not.toBeNull();
  const x = canvas!.x + canvas!.width / 2,
    y = canvas!.y + canvas!.height - 60;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 100, y - 30, { steps: 10 });
  await page.mouse.up();
  await expect(viewport).not.toHaveAttribute("style", before!);
  const panned = await viewport.getAttribute("style");
  await page.mouse.wheel(0, -240);
  await expect(viewport).not.toHaveAttribute("style", panned!);
  await expect(
    page.getByRole("button", { name: "Save rules", exact: true }),
  ).toBeDisabled();
  expect(
    await page
      .locator(".react-flow")
      .evaluate((element) => getComputedStyle(element).overflow),
  ).toBe("hidden");
  await page.getByRole("button", { name: "Fit workflow", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Add When condition", exact: true }),
  ).toBeInViewport();
});

test("imports and exports profiles from Aura Manager actions", async ({
  page,
}) => {
  await setupDashboardE2E(page, {
    initialHash: "/#/crop-overlay",
    skipDashboardShellChecks: true,
  });
  await page.evaluate(() => {
    window.electron.stateTransfer.exportPortable = async () => ({
      ok: true,
      path: "test-backup.json",
      error: null,
    });
    window.electron.stateTransfer.previewImport = async () => ({
      ok: true,
      preview: {
        profileCount: 2,
        captureProfileCount: 1,
        replayClipCount: 0,
        settingsIncluded: true,
      },
    });
    window.electron.stateTransfer.importPortable = async (mode) => {
      document.body.dataset.importMode = mode;
      return { ok: true, backupPath: null, error: null };
    };
    window.electron.stateTransfer.cancelImport = async () => {
      document.body.dataset.importCanceled = "true";
    };
  });
  await page.getByText("Profile actions", { exact: true }).click();
  await page
    .getByRole("button", { name: "Export profiles", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "Exported to test-backup.json",
  );
  await page.getByText("Profile actions", { exact: true }).click();
  await page
    .getByRole("button", { name: "Import profiles", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: "Import profiles", exact: true }),
  ).toBeVisible();
  await expect(dialog).toContainText("2 aura profiles");
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator("body")).toHaveAttribute(
    "data-import-canceled",
    "true",
  );
  await page.getByText("Profile actions", { exact: true }).click();
  await page
    .getByRole("button", { name: "Import profiles", exact: true })
    .click();
  await expect(dialog).toBeVisible();
  await dialog
    .getByRole("button", { name: "Add to current profiles", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator("body")).toHaveAttribute(
    "data-import-mode",
    "merge",
  );
  await expect(page.getByRole("status")).toContainText("Import applied");
  await page.evaluate(() => {
    window.electron.stateTransfer.previewImport = async () => ({
      ok: false,
      error: "Invalid backup",
    });
  });
  await page.getByText("Profile actions", { exact: true }).click();
  await page
    .getByRole("button", { name: "Import profiles", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole("status")).toContainText(
    "Choose a valid Hinekora profile backup",
  );
});
