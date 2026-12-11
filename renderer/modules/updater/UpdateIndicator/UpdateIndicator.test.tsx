import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { UpdaterSlice } from "../Updater.slice/Updater.slice";

const mocks = vi.hoisted(() => ({ state: {} as UpdaterSlice["updater"] }));
vi.mock("~/renderer/store", () => ({
  useUpdaterShallow: (selector: (state: UpdaterSlice["updater"]) => unknown) =>
    selector(mocks.state),
}));

import UpdateIndicator from "./UpdateIndicator";

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  mocks.state = {
    status: "idle",
    updateInfo: null,
    updateAvailable: false,
    isDismissed: false,
    error: null,
    downloadProgress: { percent: 0, transferredBytes: 0, totalBytes: 0 },
    downloadAndInstall: vi.fn(),
    checkForUpdates: vi.fn(),
    dismiss: vi.fn(),
    startListening: vi.fn(),
  };
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
const render = () => act(() => root.render(<UpdateIndicator />));
describe("UpdateIndicator", () => {
  it("shows a retry button for an initial check failure without release metadata", () => {
    mocks.state.status = "error";
    mocks.state.error = "Could not check updates. Try again.";
    render();
    const button = container.querySelector("button")!;
    expect(button.title).toBe("Retry update");
    expect(container.firstElementChild?.getAttribute("data-tip")).toBe(
      mocks.state.error,
    );
    act(() => button.click());
    expect(mocks.state.downloadAndInstall).toHaveBeenCalledOnce();
    mocks.state.error = null;
    render();
    expect(container.firstElementChild?.getAttribute("data-tip")).toBe(
      "Update failed",
    );
  });
  it("shows indeterminate and measured progress before metadata arrives", () => {
    mocks.state.status = "downloading";
    mocks.state.downloadProgress.percent = -1;
    render();
    expect(container.textContent).toContain("Updating...");
    mocks.state.downloadProgress.percent = 52.6;
    render();
    expect(container.textContent).toContain("53%");
  });
  it("hides idle or dismissed updates and labels ready or manual downloads", () => {
    render();
    expect(container.childElementCount).toBe(0);
    mocks.state.updateInfo = {
      updateAvailable: true,
      currentVersion: "1.0.0",
      latestVersion: "1.1.0-beta.3",
      manualDownload: false,
      publishedAt: "",
      releaseName: "",
      releaseNotes: "",
      releaseUrl: "",
    };
    mocks.state.updateAvailable = true;
    mocks.state.status = "ready";
    render();
    expect(container.querySelector("button")?.title).toBe(
      "Restart to apply Hinekora v1.1.0-beta.3",
    );
    mocks.state.status = "idle";
    render();
    expect(container.querySelector("button")?.title).toBe(
      "Update to Hinekora v1.1.0-beta.3",
    );
    mocks.state.updateInfo.manualDownload = true;
    render();
    expect(container.querySelector("button")?.title).toBe(
      "View Hinekora v1.1.0-beta.3 on GitHub",
    );
    mocks.state.isDismissed = true;
    render();
    expect(container.childElementCount).toBe(0);
  });
});
