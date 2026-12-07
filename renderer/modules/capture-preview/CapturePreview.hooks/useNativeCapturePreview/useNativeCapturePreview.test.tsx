import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useBoundStore } from "~/renderer/store";

import { useNativeCapturePreview } from "./useNativeCapturePreview";

let root: Root;
let container: HTMLDivElement;
let result: ReturnType<typeof useNativeCapturePreview>;
const start = vi.fn();
const stop = vi.fn();
const unsubscribe = vi.fn();
const onClosed = vi.fn();
const subscribe = vi.fn<(callback: (id: string) => void) => () => void>(
  () => unsubscribe,
);
const original = Object.getOwnPropertyDescriptor(window, "electron");

function Probe({ enabled }: { enabled: boolean | string }) {
  result = useNativeCapturePreview(
    enabled ? (typeof enabled === "string" ? enabled : "profile-1") : null,
    onClosed,
  );
  return null;
}
async function render(enabled: boolean | string) {
  await act(async () => {
    root.render(<Probe enabled={enabled} />);
  });
}

beforeEach(() => {
  useBoundStore.setState((state) => {
    state.capturePreview.nativePreview = {
      requestId: null,
      isActive: false,
      isStarting: false,
      error: null,
    };
    state.capturePreview.nativePreviewRequestVersion = 0;
    state.capturePreview.nativePreviewFreshSelection = false;
  });
  vi.clearAllMocks();
  subscribe.mockReset().mockReturnValue(unsubscribe);
  start.mockResolvedValue({ ok: true });
  stop.mockResolvedValue(undefined);
  Object.defineProperty(window, "electron", {
    configurable: true,
    value: {
      capturePreview: {
        startNativePreview: start,
        stopNativePreview: stop,
        onNativePreviewClosed: subscribe,
      },
    },
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  if (original) Object.defineProperty(window, "electron", original);
  else Reflect.deleteProperty(window, "electron");
});

describe("native capture preview lifecycle", () => {
  it("ignores delayed close notifications from a previous profile", async () => {
    const listeners = new Set<(id: string) => void>();
    subscribe.mockImplementation((callback: (id: string) => void) => {
      listeners.add(callback);
      return () => {
        listeners.delete(callback);
      };
    });
    stop.mockImplementation(async (id: string) => {
      await Promise.resolve();
      for (const listener of listeners) listener(id);
    });
    await render("profile-1");
    await render("profile-2");
    expect(onClosed).not.toHaveBeenCalled();
    expect(result.isActive).toBe(true);
    const currentId =
      useBoundStore.getState().capturePreview.nativePreview.requestId;
    await act(async () => {
      for (const listener of listeners) listener(currentId!);
    });
    expect(onClosed).toHaveBeenCalledOnce();
    expect(result.isActive).toBe(false);
  });

  it("requests an explicitly fresh recording source and rejects stale responses", async () => {
    let finish!: (value: { ok: true }) => void;
    start.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await render("profile-1");
    const oldId =
      useBoundStore.getState().capturePreview.nativePreview.requestId;
    await act(async () =>
      useBoundStore.getState().capturePreview.requestNewNativeSource(),
    );
    expect(start).toHaveBeenLastCalledWith(expect.any(String), true);
    const currentId =
      useBoundStore.getState().capturePreview.nativePreview.requestId;
    expect(currentId).not.toBe(oldId);
    await act(async () => finish({ ok: true }));
    expect(
      useBoundStore.getState().capturePreview.nativePreview.requestId,
    ).toBe(currentId);
    expect(result.isActive).toBe(true);
  });
  it("restarts the selection when the capture profile changes", async () => {
    await render("profile-1");
    await render("profile-2");
    expect(start).toHaveBeenCalledTimes(2);
    expect(stop).toHaveBeenCalledOnce();
    expect(result.isActive).toBe(true);
  });
  it("starts only when requested and stops the native window on cleanup", async () => {
    await render(false);
    expect(start).not.toHaveBeenCalled();
    await render(true);
    expect(result.isActive).toBe(true);
    expect(result.isStarting).toBe(false);
    expect(subscribe).toHaveBeenCalledWith(expect.any(Function));
    await render(false);
    expect(stop).toHaveBeenCalledOnce();
    expect(unsubscribe).toHaveBeenCalledOnce();
    expect(result.isActive).toBe(false);
  });
  it("shows permission failures and asynchronous IPC failures", async () => {
    start.mockResolvedValueOnce({
      ok: false,
      error: "Capture permission denied",
    });
    await render(true);
    expect(result.error).toBe("Capture permission denied");
    await render(false);
    start.mockRejectedValueOnce(new Error("Preview unavailable"));
    await render(true);
    expect(result.error).toBe("Preview unavailable");
  });
  it("ignores a late portal response after the preview has been stopped", async () => {
    let finish!: (value: { ok: true }) => void;
    start.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await render(true);
    expect(result.isStarting).toBe(true);
    await render(false);
    await act(async () => {
      finish({ ok: true });
    });
    expect(result.isActive).toBe(false);
  });
});
