import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useBoundStore } from "~/renderer/store";

import { AuraCaptureStatus } from "./AuraCaptureStatus";

describe("AuraCaptureStatus", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    useBoundStore.getState().auraOverlay.setCaptureState(null);
    useBoundStore.getState().cropEditor.setAuraOverlayLocked(false);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it("leaves Windows capture without system-picker controls", async () => {
    await act(async () => root.render(<AuraCaptureStatus />));
    expect(container.innerHTML).toBe("");
  });

  it("requests a new source after cancellation", async () => {
    const aura = useBoundStore.getState().auraOverlay;
    aura.setCaptureState({
      error: "Cancelled",
      isActive: false,
      isStarting: false,
    });
    await act(async () => root.render(<AuraCaptureStatus />));
    expect(container.textContent).toContain("Aura capture stopped");
    const version = useBoundStore.getState().auraOverlay.captureRequestVersion;
    await act(async () => container.querySelector("button")?.click());
    expect(useBoundStore.getState().auraOverlay.captureRequestVersion).toBe(
      version + 1,
    );
  });

  it("disables reselection while the system picker is open", async () => {
    useBoundStore.getState().auraOverlay.setCaptureState({
      error: null,
      isActive: false,
      isStarting: true,
    });
    await act(async () => root.render(<AuraCaptureStatus />));
    expect(container.textContent).toContain("system dialog");
    expect(container.querySelector("button")?.disabled).toBe(true);
  });

  it("shows source controls only while unlocked and keeps locked mirroring unobstructed", async () => {
    useBoundStore.getState().auraOverlay.setCaptureState({
      error: null,
      isActive: true,
      isStarting: false,
    });
    await act(async () => root.render(<AuraCaptureStatus />));
    expect(container.querySelector("button")?.textContent).toBe(
      "Change aura source",
    );
    await act(async () =>
      useBoundStore.getState().cropEditor.setAuraOverlayLocked(true),
    );
    expect(container.innerHTML).toBe("");
    await act(async () =>
      useBoundStore.getState().auraOverlay.setCaptureState({
        error: "Source closed",
        isActive: false,
        isStarting: false,
      }),
    );
    expect(container.textContent).toContain("Unlock auras to choose a source");
    expect(container.querySelector("button")).toBeNull();
  });

  it("explains which source to choose before capture starts", async () => {
    useBoundStore.getState().auraOverlay.setCaptureState({
      error: null,
      isActive: false,
      isStarting: false,
    });
    await act(async () => root.render(<AuraCaptureStatus />));
    expect(container.textContent).toContain("Choose the game window or screen");
    expect(container.querySelector("button")?.disabled).toBe(false);
  });
});
