import EventEmitter from "node:events";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { WindowName } from "~/main/modules/main-window/MainWindow.types";
import { mockIpcMainHandlers } from "~/main/test/ipc";
import {
  clearIpcWindowRolesForTests,
  registerIpcWindowRole,
} from "~/main/utils/ipc-window-roles";

import { CapturePreviewChannel } from "../CapturePreview.channels";
import { CapturePreviewService } from "../CapturePreview.service";

const mocks = vi.hoisted(() => ({
  createWindow: vi.fn(),
  fromWebContents: vi.fn(),
  getSources: vi.fn(),
  start: vi.fn(),
  stop: vi.fn(),
  update: vi.fn(),
}));
vi.mock("electron", () => ({
  app: { isReady: () => false, whenReady: () => new Promise(() => {}) },
  BrowserWindow: Object.assign(
    // biome-ignore lint/complexity/useArrowFunction: Electron calls this mock with new.
    vi.fn(function (options) {
      return mocks.createWindow(options);
    }),
    { fromWebContents: mocks.fromWebContents },
  ),
  desktopCapturer: { getSources: mocks.getSources },
  screen: { getDisplayMatching: () => ({ scaleFactor: 2 }) },
  session: { defaultSession: { setDisplayMediaRequestHandler: vi.fn() } },
}));
vi.mock("~/main/modules/managed-recorder", () => ({
  ManagedRecorderService: {
    getInstance: () => ({
      startNativePreview: mocks.start,
      stopNativePreview: mocks.stop,
      updateNativePreview: mocks.update,
    }),
  },
}));
vi.mock("~/main/modules/poe-process", () => ({
  PoeProcessService: { getInstance: vi.fn() },
}));

class PreviewWindow extends EventEmitter {
  destroyed = false;
  visible = false;
  readonly focus = vi.fn();
  readonly loadURL = vi.fn(async () => {});
  isDestroyed = () => this.destroyed;
  isVisible = () => this.visible;
  getContentBounds = () => ({ x: 0, y: 0, width: 960, height: 540 });
  getBounds = () => ({ x: 0, y: 0, width: 960, height: 540 });
  getNativeWindowHandle = () => Buffer.from([1, 0, 0, 0]);
  show = () => {
    this.visible = true;
  };
  hide = () => {
    this.visible = false;
  };
  close = () => {
    this.emit("close", { preventDefault: vi.fn() });
  };
  destroy = () => {
    this.destroyed = true;
    this.emit("closed");
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  clearIpcWindowRolesForTests();
  mocks.start.mockResolvedValue(undefined);
});

function setup(platform: NodeJS.Platform = "linux") {
  const { handlers } = mockIpcMainHandlers();
  const service = new CapturePreviewService(platform);
  const preview = new PreviewWindow();
  const owner = new PreviewWindow();
  const sender = { id: 101, isDestroyed: vi.fn(() => false), send: vi.fn() };
  registerIpcWindowRole(sender, WindowName.Main);
  mocks.createWindow.mockReturnValue(preview);
  mocks.fromWebContents.mockReturnValue(owner);
  const invoke = (
    channel: CapturePreviewChannel,
    requestId: unknown = "preview-1",
    freshSelection: unknown = false,
  ) => handlers.get(channel)?.({ sender }, requestId, freshSelection);
  return { service, preview, owner, sender, invoke };
}

describe("Linux native capture preview", () => {
  it("ignores a stale Stop and identifies close events across replacement requests", async () => {
    const { invoke, preview, sender } = setup();
    await invoke(CapturePreviewChannel.StartNativePreview, "profile-1-request");
    await invoke(
      CapturePreviewChannel.StartNativePreview,
      "profile-2-request",
      true,
    );
    expect(sender.send).toHaveBeenCalledWith(
      CapturePreviewChannel.NativePreviewClosed,
      "profile-1-request",
    );
    await invoke(CapturePreviewChannel.StopNativePreview, "profile-1-request");
    expect(preview.visible).toBe(true);
    expect(mocks.start).toHaveBeenLastCalledWith(
      preview.getNativeWindowHandle(),
      expect.any(Object),
      true,
    );
    await invoke(CapturePreviewChannel.StopNativePreview, "profile-2-request");
    expect(preview.visible).toBe(false);
    expect(sender.send).toHaveBeenLastCalledWith(
      CapturePreviewChannel.NativePreviewClosed,
      "profile-2-request",
    );
  });

  it("validates request identities and fresh-selection flags", async () => {
    const { invoke } = setup();
    for (const id of [null, "", "x".repeat(129), 42]) {
      expect(
        await invoke(CapturePreviewChannel.StartNativePreview, id),
      ).toMatchObject({ ok: false });
      expect(
        await invoke(CapturePreviewChannel.StopNativePreview, id),
      ).toMatchObject({ ok: false });
    }
    expect(
      await invoke(CapturePreviewChannel.StartNativePreview, "valid", "yes"),
    ).toMatchObject({ ok: false });
    expect(mocks.createWindow).not.toHaveBeenCalled();
  });
  it("offers the portal without enumerating or prompting for desktop capture", async () => {
    const { service } = setup();
    expect(await service.listSources()).toEqual([
      expect.objectContaining({ id: "portal:desktop", kind: "portal" }),
    ]);
    expect(await service.getSourceThumbnail("portal:desktop")).toBeNull();
    expect(mocks.getSources).not.toHaveBeenCalled();
  });
  it("opens a sandboxed preview of the recording source and resizes for display scaling", async () => {
    const { preview, owner, sender, invoke } = setup();
    expect(await invoke(CapturePreviewChannel.StartNativePreview)).toEqual({
      ok: true,
    });
    expect(mocks.createWindow).toHaveBeenCalledOnce();
    expect(mocks.createWindow).toHaveBeenCalledWith(
      expect.objectContaining({
        show: false,
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      }),
    );
    expect(mocks.start).toHaveBeenCalledWith(
      preview.getNativeWindowHandle(),
      {
        x: 0,
        y: 0,
        width: 1920,
        height: 1080,
      },
      false,
    );
    expect(preview.visible).toBe(true);
    await invoke(CapturePreviewChannel.StartNativePreview);
    expect(preview.focus).toHaveBeenCalled();
    preview.emit("resize");
    expect(mocks.update).toHaveBeenCalledWith({
      x: 0,
      y: 0,
      width: 1920,
      height: 1080,
    });
    await invoke(CapturePreviewChannel.StopNativePreview);
    expect(preview.visible).toBe(false);
    expect(preview.destroyed).toBe(false);
    expect(sender.send).toHaveBeenCalledWith(
      CapturePreviewChannel.NativePreviewClosed,
      "preview-1",
    );
    await invoke(CapturePreviewChannel.StartNativePreview);
    expect(mocks.createWindow).toHaveBeenCalledOnce();
    owner.emit("closed");
    expect(preview.destroyed).toBe(true);
    expect(mocks.stop).toHaveBeenCalled();
  });
  it("returns safe failures and hides the preview if OBS cannot start", async () => {
    const { preview, invoke } = setup();
    mocks.start.mockRejectedValue(new Error("Capture permission denied"));
    expect(await invoke(CapturePreviewChannel.StartNativePreview)).toEqual({
      ok: false,
      error: "Capture permission denied",
    });
    expect(preview.visible).toBe(false);
  });
  it("does not start unsupported previews or previews without an owning window", async () => {
    expect(
      await setup("win32").invoke(CapturePreviewChannel.StartNativePreview),
    ).toEqual({
      ok: false,
      error: "Native preview is only available on Linux",
    });
    const { invoke, owner } = setup();
    mocks.fromWebContents.mockReturnValueOnce(null);
    expect(await invoke(CapturePreviewChannel.StartNativePreview)).toEqual({
      ok: false,
      error: "Preview owner is unavailable",
    });
    owner.destroyed = true;
    expect(await invoke(CapturePreviewChannel.StartNativePreview)).toEqual({
      ok: false,
      error: "Preview owner is unavailable",
    });
    expect(mocks.createWindow).not.toHaveBeenCalled();
    await invoke(CapturePreviewChannel.StopNativePreview);
  });
  it("rejects requests from overlay windows", () => {
    const { sender, invoke } = setup();
    registerIpcWindowRole(sender, WindowName.AuraOverlay);
    expect(() => invoke(CapturePreviewChannel.StartNativePreview)).toThrow(
      "not available from this window",
    );
    expect(mocks.createWindow).not.toHaveBeenCalled();
  });

  it("coalesces requests and does not reopen a preview stopped during portal selection", async () => {
    const { invoke, preview } = setup();
    let finish!: () => void;
    mocks.start.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const first = invoke(CapturePreviewChannel.StartNativePreview);
    const second = invoke(CapturePreviewChannel.StartNativePreview);
    await vi.waitFor(() => expect(mocks.start).toHaveBeenCalledOnce());
    await invoke(CapturePreviewChannel.StopNativePreview);
    finish();
    expect(await first).toEqual({ ok: false, error: "Preview was closed" });
    expect(await second).toEqual({ ok: false, error: "Preview was closed" });
    expect(preview.visible).toBe(false);
  });

  it("cancels loading when the owner closes and tolerates a destroyed sender", async () => {
    const { invoke, preview, owner, sender } = setup();
    let finish!: () => void;
    preview.loadURL.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const request = invoke(CapturePreviewChannel.StartNativePreview);
    sender.isDestroyed.mockReturnValue(true);
    preview.close();
    owner.emit("closed");
    finish();
    expect(await request).toEqual({ ok: false, error: "Preview was closed" });
    expect(mocks.start).not.toHaveBeenCalled();
    expect(sender.send).not.toHaveBeenCalled();
    expect(owner.listenerCount("closed")).toBe(0);
    preview.emit("closed");
  });

  it("leaves a replacement preview open when an older request fails", async () => {
    const { invoke, preview } = setup();
    let fail!: (error: Error) => void;
    mocks.start.mockImplementationOnce(
      () =>
        new Promise<void>((_resolve, reject) => {
          fail = reject;
        }),
    );
    const old = invoke(CapturePreviewChannel.StartNativePreview);
    await vi.waitFor(() => expect(mocks.start).toHaveBeenCalled());
    await invoke(CapturePreviewChannel.StopNativePreview);
    expect(await invoke(CapturePreviewChannel.StartNativePreview)).toEqual({
      ok: true,
    });
    fail(new Error("Old portal request cancelled"));
    expect(await old).toEqual({
      ok: false,
      error: "Old portal request cancelled",
    });
    expect(preview.visible).toBe(true);
  });

  it("returns failures when a window cannot be created or has already been destroyed", async () => {
    const { invoke, owner } = setup();
    mocks.createWindow.mockImplementationOnce(() => {
      throw new Error("Window creation failed");
    });
    expect(await invoke(CapturePreviewChannel.StartNativePreview)).toEqual({
      ok: false,
      error: "Window creation failed",
    });
    const { invoke: retry, preview } = setup();
    mocks.start.mockImplementationOnce(async () => {
      preview.destroy();
    });
    expect(await retry(CapturePreviewChannel.StartNativePreview)).toEqual({
      ok: false,
      error: "Preview was closed",
    });
    owner.emit("closed");
  });
});
