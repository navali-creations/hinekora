import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type AppSettings, createDefaultSettings } from "~/types";

const storeMocks = vi.hoisted(() => ({
  settingsValue: null as AppSettings | null,
  updateSettings: vi.fn(),
}));

vi.mock("~/renderer/store", () => ({
  useSettingsShallow: (selector: unknown) =>
    (selector as (settings: unknown) => unknown)({
      value: storeMocks.settingsValue,
      update: storeMocks.updateSettings,
      updatePreference: vi.fn(),
      preferenceErrors: {},
    }),
}));

import { AppSettingsCard } from "./AppSettingsCard";

let container: HTMLDivElement;
let root: Root;

async function renderAppSettings() {
  await act(async () => {
    root.render(<AppSettingsCard />);
  });
}

describe("AppSettingsCard", () => {
  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    storeMocks.settingsValue = createDefaultSettings();
    storeMocks.updateSettings.mockResolvedValue(undefined);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    document.body.replaceChildren();
    vi.clearAllMocks();
  });

  it("updates startup preferences through settings", async () => {
    await renderAppSettings();
    const launchOnStartupToggle = container.querySelector<HTMLInputElement>(
      'input[aria-label="Launch on startup"]',
    );
    const startMinimizedToggle = container.querySelector<HTMLInputElement>(
      'input[aria-label="Start minimized"]',
    );

    await act(async () => {
      if (!launchOnStartupToggle || !startMinimizedToggle) {
        throw new Error("Expected app preference toggles to render");
      }

      launchOnStartupToggle.click();
      startMinimizedToggle.click();
    });

    expect(storeMocks.updateSettings).toHaveBeenCalledWith({
      appLaunchOnStartup: true,
    });
    expect(storeMocks.updateSettings).toHaveBeenCalledWith({
      appStartMinimized: true,
    });
  });

  it("keeps Linux startup managed by the desktop and preserves minimized launch settings", async () => {
    const original = Object.getOwnPropertyDescriptor(window, "electron");
    Object.defineProperty(window, "electron", {
      configurable: true,
      value: { app: { platform: "linux" } },
    });
    storeMocks.settingsValue = {
      ...createDefaultSettings(),
      appLaunchOnStartup: true,
    };

    try {
      await renderAppSettings();
      const startup = container.querySelector<HTMLInputElement>(
        'input[aria-label="Launch on startup"]',
      );
      const minimized = container.querySelector<HTMLInputElement>(
        'input[aria-label="Start minimized"]',
      );
      expect(startup?.disabled).toBe(true);
      expect(startup?.checked).toBe(false);
      expect(container.textContent).toContain(
        "your desktop's startup applications",
      );
      expect(container.textContent).toContain("Wayland");
      const description = document.getElementById(
        startup?.getAttribute("aria-describedby") ?? "",
      );
      expect(description?.textContent).toContain(
        "does not manage automatic startup on Linux",
      );

      await act(async () => {
        startup?.click();
        minimized?.click();
      });
      expect(storeMocks.updateSettings).toHaveBeenCalledExactlyOnceWith({
        appStartMinimized: true,
      });
    } finally {
      if (original) Object.defineProperty(window, "electron", original);
      else Reflect.deleteProperty(window, "electron");
    }
  });
});
