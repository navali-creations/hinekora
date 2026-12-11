import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createDefaultSettings } from "~/types";

const settingsMocks = vi.hoisted(() => ({
  value: {} as Record<string, unknown>,
  preferenceErrors: {} as Record<string, string>,
  updatePreference: vi.fn(),
}));

vi.mock("~/renderer/store", () => ({
  useSettingsShallow: (selector: (settings: typeof settingsMocks) => unknown) =>
    selector(settingsMocks),
}));

import { UpdateChannelSettingsRow } from "./UpdateChannelSettingsRow";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  settingsMocks.value = createDefaultSettings();
  settingsMocks.preferenceErrors = {};
  settingsMocks.updatePreference.mockResolvedValue(true);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.clearAllMocks();
});

async function renderRow() {
  await act(async () => root.render(<UpdateChannelSettingsRow />));
}

describe("UpdateChannelSettingsRow", () => {
  it("defaults to Stable and saves Beta through preferences", async () => {
    settingsMocks.value = {};
    await renderRow();
    const stable = container.querySelector<HTMLInputElement>(
      'input[value="stable"]',
    );
    const beta = container.querySelector<HTMLInputElement>(
      'input[value="beta"]',
    );
    expect(stable?.checked).toBe(true);
    expect(beta?.checked).toBe(false);
    expect(container.textContent).toContain("Restart Hinekora");
    await act(async () => beta?.click());
    expect(settingsMocks.updatePreference).toHaveBeenCalledWith(
      "appUpdateChannel",
      "beta",
    );
  });

  it("shows the saved Beta channel and can return to Stable", async () => {
    settingsMocks.value.appUpdateChannel = "beta";
    await renderRow();
    expect(
      container.querySelector<HTMLInputElement>('input[value="beta"]')?.checked,
    ).toBe(true);
    await act(async () =>
      container
        .querySelector<HTMLInputElement>('input[value="stable"]')
        ?.click(),
    );
    expect(settingsMocks.updatePreference).toHaveBeenCalledWith(
      "appUpdateChannel",
      "stable",
    );
  });

  it("shows errors returned by the preference store", async () => {
    settingsMocks.preferenceErrors.appUpdateChannel =
      "Could not save this preference.";
    await renderRow();
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      "Could not save this preference.",
    );
  });
});
