import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../Onboarding.components/Popover/Popover", () => ({
  Popover: ({ children }: { children: React.ReactNode }) => children,
}));

import { CaptureSourceBeacon } from "./CaptureSourceBeacon";

describe("CaptureSourceBeacon", () => {
  it.each(["linux", "win32"])(
    "describes the available source flow on %s",
    async (platform) => {
      const original = Object.getOwnPropertyDescriptor(window, "electron");
      Object.defineProperty(window, "electron", {
        configurable: true,
        value: { app: { platform } },
      });
      const container = document.createElement("div");
      const root = createRoot(container);
      try {
        await act(async () => {
          root.render(
            <CaptureSourceBeacon
              {...({} as React.ComponentProps<typeof CaptureSourceBeacon>)}
            />,
          );
        });
        if (platform === "linux") {
          expect(container.textContent).toContain(
            "desktop opens a sharing dialog",
          );
          expect(container.textContent).toContain(
            "Aura capture has its own sharing permission",
          );
          expect(container.textContent).not.toContain(
            "becomes active automatically",
          );
          expect(container.textContent).not.toContain(
            "Refresh reloads available windows",
          );
        } else {
          expect(container.textContent).toContain(
            "becomes active automatically",
          );
          expect(container.textContent).toContain(
            "Refresh reloads available windows",
          );
          expect(container.textContent).not.toContain(
            "desktop opens a sharing dialog",
          );
        }
      } finally {
        act(() => root.unmount());
        if (original) Object.defineProperty(window, "electron", original);
        else Reflect.deleteProperty(window, "electron");
      }
    },
  );
});
