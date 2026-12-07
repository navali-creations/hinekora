import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";

import type noobs from "noobs";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from "vitest";

import { BookmarksService } from "~/main/modules/bookmarks";
import { CaptureProfilesService } from "~/main/modules/capture-profiles";
import { DatabaseService } from "~/main/modules/database";
import { WindowName } from "~/main/modules/main-window/MainWindow.types";
import { RecordingStorageService } from "~/main/modules/recording-storage";
import { SettingsStoreService } from "~/main/modules/settings-store";
import { mockIpcMainHandlers } from "~/main/test/ipc";
import * as AppLog from "~/main/utils/app-log";
import { isAsarVirtualPath } from "~/main/utils/asar-path";
import {
  clearIpcWindowRolesForTests,
  registerIpcWindowRole,
} from "~/main/utils/ipc-window-roles";

import {
  type AppSettings,
  type CaptureProfile,
  createDefaultCaptureProfile,
  createDefaultSettings,
  type GameId,
  getCurrentLeague,
  type ManagedRecorderStatus,
  type ManagedRunRecordingSession,
} from "~/types";
import { ManagedRecorderChannel } from "../ManagedRecorder.channels";
import { pendingRunRecordingFinalizationFileName } from "../ManagedRecorder.finalization-store";
import {
  describeNoobsRuntimeLocation,
  ManagedRecorderService,
} from "../ManagedRecorder.service";

const electronMocks = vi.hoisted(() => ({
  getAllDisplays: vi.fn(),
  getAllWindows: vi.fn(),
  getPath: vi.fn(),
  getPrimaryDisplay: vi.fn(),
  ipcMainHandle: vi.fn(),
  isPackaged: false,
}));

const noobsMocks = vi.hoisted(() => ({
  importNoobsModule: vi.fn(),
  loadNoobsApi: vi.fn(),
}));

const pollerMocks = vi.hoisted(() => ({
  refreshPoeProcessState: vi.fn(),
}));

vi.mock("electron", () => ({
  app: {
    get isPackaged() {
      return electronMocks.isPackaged;
    },
    getPath: electronMocks.getPath,
  },
  BrowserWindow: {
    getAllWindows: electronMocks.getAllWindows,
  },
  ipcMain: {
    handle: electronMocks.ipcMainHandle,
  },
  screen: {
    getAllDisplays: electronMocks.getAllDisplays,
    getPrimaryDisplay: electronMocks.getPrimaryDisplay,
  },
}));

vi.mock("../ManagedRecorder.noobs", () => ({
  importNoobsModule: noobsMocks.importNoobsModule,
  loadNoobsApi: noobsMocks.loadNoobsApi,
}));

vi.mock("~/main/pollers", () => ({
  refreshPoeProcessState: pollerMocks.refreshPoeProcessState,
  isProcessStateForGame: (
    state: {
      game?: GameId | null;
      isRunning: boolean;
      processName: string;
    },
    game: GameId,
  ) => {
    if (!state.isRunning) {
      return false;
    }

    return state.game === game;
  },
}));

let directory: string;
let send: Mock<(channel: string, payload: unknown) => void>;

beforeEach(() => {
  DatabaseService.resetForTests();
  RecordingStorageService.resetForTests();
  directory = mkdtempSync(join(tmpdir(), "hinekora-managed-recorder-"));
  send = vi.fn<(channel: string, payload: unknown) => void>();
  electronMocks.getAllDisplays.mockReturnValue([]);
  const webContents = { id: 1, send };
  registerIpcWindowRole(webContents, WindowName.Main);
  electronMocks.getAllWindows.mockReturnValue([
    { isDestroyed: () => false, webContents },
  ]);
  electronMocks.ipcMainHandle.mockReset();
  electronMocks.getPath.mockImplementation((name: string) =>
    name === "videos" ? join(directory, "videos") : directory,
  );
  electronMocks.getPrimaryDisplay.mockReturnValue({
    bounds: { x: 0, y: 0, width: 1920, height: 1080 },
    id: 1,
    scaleFactor: 1,
    size: { width: 1920, height: 1080 },
    workArea: { x: 0, y: 0, width: 1920, height: 1080 },
  });
  electronMocks.isPackaged = false;
  noobsMocks.loadNoobsApi.mockReset();
  noobsMocks.importNoobsModule.mockReset();
  pollerMocks.refreshPoeProcessState.mockResolvedValue({
    game: "poe1",
    isRunning: true,
    processName: "PathOfExileSteam.exe",
  });
  vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
    get: () => ({
      ...createDefaultSettings(),
      recordingStoragePath: directory,
      recordingFps: 60,
      recordingOutputResolution: "1920x1080",
      recordingEncoder: "hardware_h264",
    }),
  } as unknown as SettingsStoreService);
  vi.spyOn(CaptureProfilesService, "getInstance").mockReturnValue({
    list: () => [
      {
        ...createDefaultCaptureProfile({ name: "Default", game: "poe1" }),
        captureTarget: {
          kind: "display",
          id: "primary",
          label: "Primary display",
          width: 1920,
          height: 1080,
        },
      },
    ],
  } as unknown as CaptureProfilesService);
});

afterEach(() => {
  vi.useRealTimers();
  electronMocks.getAllDisplays.mockReset();
  electronMocks.getAllWindows.mockReset();
  electronMocks.getPath.mockReset();
  electronMocks.getPrimaryDisplay.mockReset();
  noobsMocks.loadNoobsApi.mockReset();
  noobsMocks.importNoobsModule.mockReset();
  pollerMocks.refreshPoeProcessState.mockReset();
  clearIpcWindowRolesForTests();
  vi.restoreAllMocks();
  RecordingStorageService.resetForTests();
  DatabaseService.resetForTests();
  delete process.env.HINEKORA_NOOBS_PATH;
  rmSync(directory, { force: true, recursive: true });
});

function createService(): ManagedRecorderService {
  return new ManagedRecorderService("win32");
}

function endPerformanceSensitiveActivity(
  service: ManagedRecorderService,
): void {
  const internals = service as unknown as {
    startupGameCheckActive: boolean;
    syncRecordingStorageActivity(): void;
  };
  internals.startupGameCheckActive = false;
  internals.syncRecordingStorageActivity();
}

function createRunRecordingSession(
  overrides: Partial<ManagedRunRecordingSession> = {},
): ManagedRunRecordingSession {
  return {
    framesPerSecond: 60,
    path: null,
    sourceGame: "poe1",
    sourceLeague: getCurrentLeague("poe1"),
    startedAt: "2026-09-05T10:00:00.000Z",
    state: "recording",
    stoppedAt: null,
    ...overrides,
  };
}

function createNoobsApi() {
  return {
    AddSourceToScene: vi.fn<(sourceName: string) => void>(),
    CreateSource: vi.fn<(name: string, type: string) => string>(
      () => "source-1",
    ),
    DeleteSource: vi.fn<(sourceName: string) => void>(),
    ForceStopRecording: vi.fn(),
    GetLastRecording: vi.fn<() => string | null>(() => null),
    GetSourcePos: vi.fn(() => ({ x: 0, y: 0, width: 1280, height: 720 })),
    GetSourceProperties: vi.fn<(sourceName: string) => unknown[]>(() => []),
    GetSourceSettings: vi.fn<(sourceName: string) => Record<string, unknown>>(
      () => ({}),
    ),
    Init: vi.fn(),
    InitPreview: vi.fn<typeof noobs.InitPreview>(),
    ConfigurePreview: vi.fn<typeof noobs.ConfigurePreview>(),
    ShowPreview: vi.fn<typeof noobs.ShowPreview>(),
    DisablePreview: vi.fn<typeof noobs.DisablePreview>(),
    ListVideoEncoders: vi.fn(() => ["h264_texture_amf", "obs_x264"]),
    RemoveSourceFromScene: vi.fn<(sourceName: string) => void>(),
    ResetVideoContext: vi.fn(),
    SetBuffering: vi.fn<typeof noobs.SetBuffering>(),
    SetRecordingCfg: vi.fn(),
    SetSourcePos: vi.fn(),
    SetSourceSettings:
      vi.fn<(sourceName: string, settings: Record<string, unknown>) => void>(),
    SetSourceVolume: vi.fn<(sourceName: string, volume: number) => void>(),
    SetVideoEncoder: vi.fn(),
    StartBuffer: vi.fn(),
    StartRecording: vi.fn(),
    StopRecording: vi.fn(),
  };
}

describe("ManagedRecorderService", () => {
  it("signals performance-sensitive game activity to storage maintenance", async () => {
    vi.useFakeTimers();
    const activityChanged = vi.spyOn(
      RecordingStorageService,
      "setPerformanceSensitiveActivityActive",
    );
    pollerMocks.refreshPoeProcessState.mockResolvedValueOnce({
      game: null,
      isRunning: false,
      processName: "",
    });
    const service = createService();
    service.initializeAutoStart();
    await vi.advanceTimersByTimeAsync(0);

    await service.setGameRunningState(true);
    expect(activityChanged).toHaveBeenLastCalledWith(true);

    await service.setGameRunningState(false);
    expect(activityChanged).toHaveBeenLastCalledWith(false);
  });

  it("creates and reuses the singleton instance", () => {
    const singletonAccess = ManagedRecorderService as unknown as {
      instance: ManagedRecorderService | null;
    };
    singletonAccess.instance = null;

    const first = ManagedRecorderService.getInstance();
    const second = ManagedRecorderService.getInstance();

    expect(first).toBe(second);
    singletonAccess.instance = null;
  });

  it("refreshes status from settings without touching noobs", () => {
    const service = createService();

    expect(service.getStatus()).toMatchObject({
      initialized: false,
      outputDirectory: directory,
      fps: 60,
    });
  });

  it("preserves the configured output frame rate while a buffer is active", () => {
    let settings: AppSettings = {
      ...createDefaultSettings(),
      recordingFps: 120,
      recordingStoragePath: directory,
    };
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => settings,
    } as unknown as SettingsStoreService);
    const service = createService();
    const internals = service as unknown as {
      activeRecordingMode: "buffer" | "run" | null;
      refreshStatusFromSettings(): void;
      status: ManagedRecorderStatus;
    };
    internals.activeRecordingMode = "buffer";
    internals.status = {
      ...service.getStatus(),
      bufferActive: true,
      fps: 60,
    };
    settings = { ...settings, recordingFps: 30 };

    internals.refreshStatusFromSettings();

    expect(service.getStatus().fps).toBe(60);

    internals.activeRecordingMode = null;
    internals.refreshStatusFromSettings();
    expect(service.getStatus().fps).toBe(30);
  });

  it("notifies main-process observers when recorder state changes", () => {
    const service = createService();
    const listener = vi.fn();

    const unsubscribe = service.onDidChange(listener);
    service.setCaptureMode("session");

    expect(listener).toHaveBeenCalledWith({
      captureMode: "session",
      status: expect.objectContaining({
        bufferActive: false,
        runRecordingActive: false,
      }),
    });

    unsubscribe();
    service.setCaptureMode("rewind");

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("logs recorder observer failures without interrupting publication", () => {
    const service = createService();
    const logWarn = vi.spyOn(AppLog, "logWarn").mockImplementation(() => {});
    const failingListener = vi.fn(() => {
      throw new Error("observer failed");
    });
    const succeedingListener = vi.fn();

    service.onDidChange(failingListener);
    service.onDidChange(succeedingListener);
    service.setCaptureMode("session");

    expect(succeedingListener).toHaveBeenCalledWith({
      captureMode: "session",
      status: expect.objectContaining({
        bufferActive: false,
        runRecordingActive: false,
      }),
    });
    expect(logWarn).toHaveBeenCalledWith(
      "managed-recorder",
      "Recorder change listener failed",
      {
        error: "observer failed",
      },
    );
  });

  it("refreshes status with native output labels and default storage paths", () => {
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => ({
        ...createDefaultSettings(),
        recordingStoragePath: null,
        recordingOutputResolution: "native",
        recordingFps: 30,
      }),
    } as unknown as SettingsStoreService);
    const service = createService();

    expect(service.getStatus()).toMatchObject({
      outputDirectory: expect.stringContaining("Hinekora"),
      outputResolution: "Native source",
      fps: 30,
    });
  });

  it("guards mutually exclusive buffer and run recording modes", async () => {
    const service = createService();
    const internals = service as unknown as {
      status: ReturnType<ManagedRecorderService["getStatus"]>;
    };
    internals.status = {
      ...service.getStatus(),
      runRecordingActive: true,
    };

    await expect(service.startBuffer()).resolves.toMatchObject({
      error: "Stop full run recording before starting the replay buffer",
    });

    internals.status = {
      ...service.getStatus(),
      runRecordingActive: false,
      bufferActive: true,
    };
    await expect(service.startRunRecording()).resolves.toMatchObject({
      error: "Stop the replay buffer before starting full run recording",
    });
  });

  it("serializes concurrent buffer and run recording start requests", async () => {
    const service = createService();
    const noobs = createNoobsApi();
    const internals = service as unknown as {
      initialize(): Promise<void>;
      noobs: ReturnType<typeof createNoobsApi>;
    };
    internals.noobs = noobs;
    internals.initialize = vi.fn().mockResolvedValue(undefined);

    await Promise.all([service.startBuffer(), service.startRunRecording()]);

    expect(noobs.StartBuffer).toHaveBeenCalledTimes(1);
    expect(noobs.StartRecording).not.toHaveBeenCalled();
    expect(service.getStatus()).toMatchObject({
      bufferActive: true,
      recording: true,
      runRecordingActive: false,
    });
  });

  it("reports a blocked start while another recording mode is starting", async () => {
    const service = createService();
    const noobs = createNoobsApi();
    const internals = service as unknown as {
      initialize(): Promise<void>;
      noobs: ReturnType<typeof createNoobsApi>;
    };
    internals.noobs = noobs;
    internals.initialize = vi.fn().mockResolvedValue(undefined);

    const [, runStatus] = await Promise.all([
      service.startBuffer(),
      service.startRunRecording(),
    ]);

    expect(runStatus.error).toBe("Replay buffer is already starting");
  });

  it("resolves recording start block messages for stopping and stale starting states", () => {
    const service = createService();
    const internals = service as unknown as {
      finishRecordingStart(mode: "buffer" | "run"): void;
      resolveRecordingStartBlockedMessage(mode: "buffer" | "run"): string;
      startingRecordingMode: "buffer" | "run" | null;
      status: ManagedRecorderStatus;
    };
    internals.status = {
      ...service.getStatus(),
      isStoppingRecording: true,
    };

    expect(internals.resolveRecordingStartBlockedMessage("buffer")).toBe(
      "Wait for the current recording to stop before starting another recording",
    );

    internals.status = {
      ...service.getStatus(),
      isStoppingRecording: false,
    };
    internals.startingRecordingMode = "run";
    expect(internals.resolveRecordingStartBlockedMessage("buffer")).toBe(
      "Full run recording is already starting",
    );

    internals.startingRecordingMode = "buffer";
    expect(internals.resolveRecordingStartBlockedMessage("buffer")).toBe(
      "Recording is already starting",
    );

    internals.startingRecordingMode = "run";
    internals.finishRecordingStart("buffer");
    expect(internals.startingRecordingMode).toBe("run");
  });

  it("serializes concurrent run recording and buffer start requests", async () => {
    const service = createService();
    const noobs = createNoobsApi();
    const internals = service as unknown as {
      initialize(): Promise<void>;
      noobs: ReturnType<typeof createNoobsApi>;
    };
    internals.noobs = noobs;
    internals.initialize = vi.fn().mockResolvedValue(undefined);

    await Promise.all([service.startRunRecording(), service.startBuffer()]);

    expect(noobs.StartRecording).toHaveBeenCalledTimes(1);
    expect(noobs.StartBuffer).not.toHaveBeenCalled();
    expect(service.getStatus()).toMatchObject({
      bufferActive: false,
      recording: true,
      runRecordingActive: true,
    });
  });

  it("blocks recording starts when the active game is not running", async () => {
    pollerMocks.refreshPoeProcessState.mockResolvedValue({
      isRunning: false,
      processName: "",
    });
    const service = createService();
    const internals = service as unknown as {
      initialize(): Promise<void>;
    };
    internals.initialize = vi.fn().mockResolvedValue(undefined);

    await expect(service.startBuffer()).resolves.toMatchObject({
      bufferActive: false,
      error: "Path of Exile 1 is not running",
      gameRunning: false,
    });
    await expect(service.startRunRecording()).resolves.toMatchObject({
      error: "Path of Exile 1 is not running",
      runRecordingActive: false,
    });
    expect(pollerMocks.refreshPoeProcessState).toHaveBeenCalledWith("poe1");
    expect(internals.initialize).not.toHaveBeenCalled();
  });

  it("returns current status for already-active recorder modes", async () => {
    const service = createService();
    const internals = service as unknown as {
      status: ManagedRecorderStatus;
    };
    internals.status = {
      ...service.getStatus(),
      activeGame: "poe2",
      bufferActive: true,
      recording: true,
    };

    await expect(service.startBuffer()).resolves.toMatchObject({
      bufferActive: true,
      recording: true,
    });
    await expect(service.stopRunRecording()).resolves.toMatchObject({
      runRecordingActive: false,
    });

    internals.status = {
      ...service.getStatus(),
      runRecordingActive: true,
      recording: true,
    };
    await expect(service.startRunRecording()).resolves.toMatchObject({
      runRecordingActive: true,
      recording: true,
    });
  });

  it("starts replay buffers at 1080p H.264 instead of the run recording format", async () => {
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => ({
        ...createDefaultSettings(),
        recordingStoragePath: directory,
        recordingFps: 60,
        recordingOutputResolution: "2560x1440",
        recordingEncoder: "hardware_av1",
      }),
    } as unknown as SettingsStoreService);
    const service = createService();
    const noobs = createNoobsApi();
    noobs.ListVideoEncoders.mockReturnValue([
      "obs_nvenc_av1_tex",
      "h264_texture_amf",
      "obs_x264",
    ]);
    const internals = service as unknown as {
      initialize(): Promise<void>;
      noobs: ReturnType<typeof createNoobsApi>;
    };
    internals.noobs = noobs;
    internals.initialize = vi.fn().mockResolvedValue(undefined);

    await expect(service.startBuffer()).resolves.toMatchObject({
      bufferActive: true,
      recording: true,
      isStartingRecording: false,
      activeGame: "poe1",
      activeSessionDirectory: join(directory, "Death Clips"),
      outputResolution: "1920x1080",
      encoder: "h264_texture_amf",
      error: null,
    });

    expect(noobs.SetBuffering).toHaveBeenCalledExactlyOnceWith(true, 90, 1024);
    expect(noobs.StartBuffer).toHaveBeenCalled();
    expect(noobs.ResetVideoContext).toHaveBeenCalledWith(60, 1920, 1080);
    expect(noobs.SetRecordingCfg).toHaveBeenCalledWith(
      join(directory, "Death Clips"),
      "mp4",
    );
    expect(noobs.SetVideoEncoder).toHaveBeenCalledWith(
      "h264_texture_amf",
      expect.objectContaining({ rate_control: "CQP" }),
    );
  });

  it("falls back to software x264 when hardware H.264 is unavailable", async () => {
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => ({
        ...createDefaultSettings(),
        recordingStoragePath: directory,
        recordingFps: 30,
        recordingOutputResolution: "1280x720",
        recordingEncoder: "hardware_av1",
        recordingClipQuality: "high",
      }),
    } as unknown as SettingsStoreService);
    const beginRewindSession = vi.fn();
    vi.spyOn(BookmarksService, "getInstance").mockReturnValue({
      beginRewindSession,
    } as unknown as BookmarksService);
    const service = createService();
    const noobs = createNoobsApi();
    noobs.ListVideoEncoders.mockReturnValue(["obs_x264"]);
    const internals = service as unknown as {
      initialize(): Promise<void>;
      noobs: ReturnType<typeof createNoobsApi>;
      status: ManagedRecorderStatus;
    };
    internals.noobs = noobs;
    internals.initialize = vi.fn().mockResolvedValue(undefined);
    internals.status = { ...service.getStatus(), activeGame: null };

    await service.startBuffer();

    expect(noobs.SetVideoEncoder).toHaveBeenCalledWith(
      "obs_x264",
      expect.objectContaining({
        rate_control: "CRF",
        crf: 26,
      }),
    );
    expect(beginRewindSession).toHaveBeenCalledWith(
      expect.objectContaining({ game: "poe1" }),
    );
  });

  it("configures selected audio input and output sources", () => {
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => ({
        ...createDefaultSettings(),
        recordingAudioInputDeviceId: "{input-device}",
        recordingAudioOutputDeviceId: "{output-device}",
      }),
    } as unknown as SettingsStoreService);
    const service = createService();
    const noobs = createNoobsApi();
    noobs.CreateSource.mockImplementation((name: string) => `${name} Source`);
    noobs.GetSourceSettings.mockReturnValue({ existing: true });
    const internals = service as unknown as {
      configureAudioSources(): void;
      noobs: ReturnType<typeof createNoobsApi>;
    };
    internals.noobs = noobs;

    internals.configureAudioSources();

    expect(noobs.CreateSource).toHaveBeenCalledWith(
      "Hinekora Audio Output",
      "wasapi_output_capture",
    );
    expect(noobs.CreateSource).toHaveBeenCalledWith(
      "Hinekora Audio Input",
      "wasapi_input_capture",
    );
    expect(noobs.SetSourceSettings).toHaveBeenCalledWith(
      "Hinekora Audio Output Source",
      expect.objectContaining({
        existing: true,
        device_id: "{output-device}",
      }),
    );
    expect(noobs.SetSourceSettings).toHaveBeenCalledWith(
      "Hinekora Audio Input Source",
      expect.objectContaining({
        existing: true,
        device_id: "{input-device}",
      }),
    );
    expect(noobs.SetSourceVolume).toHaveBeenCalledWith(
      "Hinekora Audio Output Source",
      1,
    );
    expect(noobs.SetSourceVolume).toHaveBeenCalledWith(
      "Hinekora Audio Input Source",
      1,
    );
    expect(noobs.AddSourceToScene).toHaveBeenCalledWith(
      "Hinekora Audio Output Source",
    );
    expect(noobs.AddSourceToScene).toHaveBeenCalledWith(
      "Hinekora Audio Input Source",
    );

    noobs.CreateSource.mockClear();
    noobs.SetSourceSettings.mockClear();
    noobs.SetSourceVolume.mockClear();
    noobs.AddSourceToScene.mockClear();
    noobs.RemoveSourceFromScene.mockClear();
    noobs.DeleteSource.mockClear();

    internals.configureAudioSources();

    expect(noobs.CreateSource).not.toHaveBeenCalled();
    expect(noobs.SetSourceSettings).not.toHaveBeenCalled();
    expect(noobs.SetSourceVolume).not.toHaveBeenCalled();
    expect(noobs.AddSourceToScene).not.toHaveBeenCalled();

    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => createDefaultSettings(),
    } as unknown as SettingsStoreService);

    internals.configureAudioSources();

    expect(noobs.RemoveSourceFromScene).toHaveBeenCalledWith(
      "Hinekora Audio Output Source",
    );
    expect(noobs.RemoveSourceFromScene).toHaveBeenCalledWith(
      "Hinekora Audio Input Source",
    );
    expect(noobs.DeleteSource).toHaveBeenCalledWith(
      "Hinekora Audio Output Source",
    );
    expect(noobs.DeleteSource).toHaveBeenCalledWith(
      "Hinekora Audio Input Source",
    );
  });

  it("throws when selected audio devices cannot be configured by OBS runtime", () => {
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => ({
        ...createDefaultSettings(),
        recordingAudioOutputDeviceId: "{output-device}",
      }),
    } as unknown as SettingsStoreService);
    const service = createService();
    const noobs = createNoobsApi();
    delete (noobs as Partial<ReturnType<typeof createNoobsApi>>)
      .GetSourceSettings;
    const internals = service as unknown as {
      configureAudioSources(): void;
      noobs: Partial<ReturnType<typeof createNoobsApi>>;
    };
    internals.noobs = noobs;

    expect(() => internals.configureAudioSources()).toThrow(
      "Packaged OBS runtime cannot configure audio sources",
    );
  });

  it.each([
    { deviceId: null, expected: "disabled" },
    { deviceId: "default", expected: "available" },
    { deviceId: "{output-device}", expected: "available" },
    { deviceId: "{disconnected-output-device}", expected: "unavailable" },
  ] as const)(
    "reports audio output state for $deviceId",
    async ({ deviceId, expected }) => {
      vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
        get: () => ({
          ...createDefaultSettings(),
          recordingAudioOutputDeviceId: deviceId,
        }),
      } as unknown as SettingsStoreService);
      const service = createService();
      const listAudioDevices = vi
        .spyOn(service, "listAudioDevices")
        .mockResolvedValue({
          input: [],
          output: [{ id: "{output-device}", label: "Available speakers" }],
        });
      await expect(service.getAudioOutputState()).resolves.toBe(expected);
      if (deviceId === null || deviceId === "default") {
        expect(listAudioDevices).not.toHaveBeenCalled();
      }
    },
  );

  it("exposes only the audio output state to clip previews and rejects unrelated windows", async () => {
    const { handlers } = mockIpcMainHandlers();
    const service = createService();
    vi.spyOn(service, "getAudioOutputState").mockResolvedValue("unavailable");
    const clipPreviewContents = { id: 23 };
    registerIpcWindowRole(clipPreviewContents, WindowName.ClipPreviewOverlay);
    await expect(
      handlers.get(ManagedRecorderChannel.GetAudioOutputState)?.({
        sender: clipPreviewContents,
      }),
    ).resolves.toBe("unavailable");
    const auraContents = { id: 24 };
    registerIpcWindowRole(auraContents, WindowName.AuraOverlay);
    expect(() =>
      handlers.get(ManagedRecorderChannel.GetAudioOutputState)?.({
        sender: auraContents,
      }),
    ).toThrow("is not available from this window");
  });

  it("lists audio devices through OBS audio source probes", async () => {
    const service = createService();
    const noobs = createNoobsApi();
    noobs.CreateSource.mockImplementation((name: string) => name);
    noobs.GetSourceProperties.mockImplementation((sourceName: string) => [
      {
        name: "device_id",
        items: sourceName.includes("Input")
          ? [
              { name: "Default", value: "default" },
              { name: "Microphone", value: "{mic-device}" },
            ]
          : [
              { name: "Default", value: "default" },
              { name: "Headphones", value: "{output-device}" },
            ],
      },
    ]);
    const internals = service as unknown as {
      ensureNoobsRuntimeInitialized(): Promise<string>;
      noobs: ReturnType<typeof createNoobsApi>;
    };
    internals.noobs = noobs;
    internals.ensureNoobsRuntimeInitialized = vi
      .fn()
      .mockResolvedValue(join(directory, "runtime"));

    await expect(service.listAudioDevices()).resolves.toEqual({
      input: [
        { id: "default", label: "Default" },
        { id: "{mic-device}", label: "Microphone" },
      ],
      output: [
        { id: "default", label: "Default" },
        { id: "{output-device}", label: "Headphones" },
      ],
    });
    expect(noobs.CreateSource).toHaveBeenCalledWith(
      "Hinekora Audio Input Probe",
      "wasapi_input_capture",
    );
    expect(noobs.CreateSource).toHaveBeenCalledWith(
      "Hinekora Audio Output Probe",
      "wasapi_output_capture",
    );
    expect(noobs.DeleteSource).toHaveBeenCalledWith(
      "Hinekora Audio Input Probe",
    );
    expect(noobs.DeleteSource).toHaveBeenCalledWith(
      "Hinekora Audio Output Probe",
    );

    await service.listAudioDevices();
    expect(noobs.CreateSource).toHaveBeenCalledTimes(2);

    await service.listAudioDevices({ forceRefresh: true });
    expect(noobs.CreateSource).toHaveBeenCalledTimes(4);
  });

  it("refreshes cached availability after disconnects, probe failures, and reconnects", async () => {
    let now = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => now);
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => ({
        ...createDefaultSettings(),
        recordingAudioOutputDeviceId: "{output-device}",
      }),
    } as unknown as SettingsStoreService);
    const service = createService();
    const noobs = createNoobsApi();
    let connected = true;
    noobs.CreateSource.mockImplementation((name: string) => name);
    noobs.GetSourceProperties.mockImplementation((sourceName: string) => [
      {
        name: "device_id",
        items:
          connected && sourceName.includes("Output")
            ? [{ name: "Headphones", value: "{output-device}" }]
            : [],
      },
    ]);
    const internals = service as unknown as {
      ensureNoobsRuntimeInitialized(): Promise<string>;
      noobs: ReturnType<typeof createNoobsApi>;
      waitForAudioDeviceProbeRetry(): Promise<void>;
    };
    internals.noobs = noobs;
    const initializeRuntime = vi
      .fn()
      .mockResolvedValue(join(directory, "runtime"));
    internals.ensureNoobsRuntimeInitialized = initializeRuntime;
    internals.waitForAudioDeviceProbeRetry = vi
      .fn()
      .mockResolvedValue(undefined);

    await expect(service.getAudioOutputState()).resolves.toBe("available");
    connected = false;
    await expect(service.getAudioOutputState()).resolves.toBe("available");
    expect(initializeRuntime).toHaveBeenCalledTimes(1);
    now += 5_001;
    await expect(service.getAudioOutputState()).resolves.toBe("unavailable");
    await expect(service.getAudioOutputState()).resolves.toBe("unavailable");
    expect(initializeRuntime).toHaveBeenCalledTimes(2);

    connected = true;
    now += 5_001;
    await expect(service.getAudioOutputState()).resolves.toBe("available");
    now += 5_001;
    initializeRuntime.mockRejectedValueOnce(
      new Error("private native failure"),
    );
    await expect(service.getAudioOutputState()).rejects.toThrow(
      "Audio output availability could not be refreshed",
    );
    await expect(service.getAudioOutputState()).rejects.toThrow(
      "Audio output availability could not be refreshed",
    );
    expect(initializeRuntime).toHaveBeenCalledTimes(4);
    now += 5_001;
    await expect(service.getAudioOutputState()).resolves.toBe("available");
    expect(initializeRuntime).toHaveBeenCalledTimes(5);
  });

  it("shares an in-flight audio device list request", async () => {
    const service = createService();
    const noobs = createNoobsApi();
    let resolveRuntime!: (runtimePath: string) => void;
    noobs.CreateSource.mockImplementation((name: string) => name);
    noobs.GetSourceProperties.mockImplementation((sourceName: string) => [
      {
        name: "device_id",
        items: sourceName.includes("Output")
          ? [{ name: "Headphones", value: "{output-device}" }]
          : [],
      },
    ]);
    const internals = service as unknown as {
      ensureNoobsRuntimeInitialized(): Promise<string>;
      noobs: ReturnType<typeof createNoobsApi>;
    };
    internals.noobs = noobs;
    internals.ensureNoobsRuntimeInitialized = vi.fn().mockImplementation(
      () =>
        new Promise<string>((resolveInitialize) => {
          resolveRuntime = resolveInitialize;
        }),
    );

    const firstRequest = service.listAudioDevices();
    const secondRequest = service.listAudioDevices({ forceRefresh: true });
    resolveRuntime(join(directory, "runtime"));

    await expect(Promise.all([firstRequest, secondRequest])).resolves.toEqual([
      {
        input: [],
        output: [{ id: "{output-device}", label: "Headphones" }],
      },
      {
        input: [],
        output: [{ id: "{output-device}", label: "Headphones" }],
      },
    ]);
    expect(internals.ensureNoobsRuntimeInitialized).toHaveBeenCalledTimes(1);
  });

  it("falls back to empty and cached audio devices when probing fails", async () => {
    const service = createService();
    const noobs = createNoobsApi();
    noobs.CreateSource.mockImplementation((name: string) => name);
    noobs.GetSourceProperties.mockImplementation((sourceName: string) => [
      {
        name: "device_id",
        items: sourceName.includes("Output")
          ? [{ name: "Headphones", value: "{output-device}" }]
          : [],
      },
    ]);
    const internals = service as unknown as {
      ensureNoobsRuntimeInitialized(): Promise<string>;
      noobs: ReturnType<typeof createNoobsApi>;
    };
    internals.noobs = noobs;
    internals.ensureNoobsRuntimeInitialized = vi
      .fn()
      .mockRejectedValueOnce(new Error("runtime missing"))
      .mockResolvedValueOnce(join(directory, "runtime"))
      .mockRejectedValueOnce(new Error("runtime unavailable"));

    await expect(
      service.listAudioDevices({ forceRefresh: true }),
    ).resolves.toEqual({
      input: [],
      output: [],
    });
    await expect(service.listAudioDevices()).resolves.toEqual({
      input: [],
      output: [],
    });
    expect(internals.ensureNoobsRuntimeInitialized).toHaveBeenCalledTimes(1);
    await expect(
      service.listAudioDevices({ forceRefresh: true }),
    ).resolves.toEqual({
      input: [],
      output: [{ id: "{output-device}", label: "Headphones" }],
    });
    await expect(
      service.listAudioDevices({ forceRefresh: true }),
    ).resolves.toEqual({
      input: [],
      output: [{ id: "{output-device}", label: "Headphones" }],
    });
  });

  it("returns empty audio devices when OBS audio source APIs are unavailable", async () => {
    vi.useFakeTimers();
    const service = createService();
    const internals = service as unknown as {
      ensureNoobsRuntimeInitialized(): Promise<string>;
      noobs: Partial<ReturnType<typeof createNoobsApi>>;
    };
    internals.noobs = {};
    internals.ensureNoobsRuntimeInitialized = vi
      .fn()
      .mockResolvedValue(join(directory, "runtime"));

    const request = service.listAudioDevices({ forceRefresh: true });
    await vi.runAllTimersAsync();

    await expect(request).resolves.toEqual({
      input: [],
      output: [],
    });
  });

  it("throttles repeated empty audio device probes until explicit refresh", async () => {
    const service = createService();
    const internals = service as unknown as {
      ensureNoobsRuntimeInitialized(): Promise<string>;
      noobs: Partial<ReturnType<typeof createNoobsApi>>;
      waitForAudioDeviceProbeRetry(): Promise<void>;
    };
    internals.noobs = {};
    internals.ensureNoobsRuntimeInitialized = vi
      .fn()
      .mockResolvedValue(join(directory, "runtime"));
    internals.waitForAudioDeviceProbeRetry = vi
      .fn()
      .mockResolvedValue(undefined);

    await expect(service.listAudioDevices()).resolves.toEqual({
      input: [],
      output: [],
    });
    await expect(service.listAudioDevices()).resolves.toEqual({
      input: [],
      output: [],
    });
    expect(internals.ensureNoobsRuntimeInitialized).toHaveBeenCalledTimes(1);

    await expect(
      service.listAudioDevices({ forceRefresh: true }),
    ).resolves.toEqual({
      input: [],
      output: [],
    });
    expect(internals.ensureNoobsRuntimeInitialized).toHaveBeenCalledTimes(2);
  });

  it("does not delete audio probes when source creation fails", async () => {
    const service = createService();
    const noobs = createNoobsApi();
    noobs.CreateSource.mockImplementation(() => {
      throw new Error("create failed");
    });
    const internals = service as unknown as {
      ensureNoobsRuntimeInitialized(): Promise<string>;
      noobs: ReturnType<typeof createNoobsApi>;
      waitForAudioDeviceProbeRetry(): Promise<void>;
    };
    internals.noobs = noobs;
    internals.ensureNoobsRuntimeInitialized = vi
      .fn()
      .mockResolvedValue(join(directory, "runtime"));
    internals.waitForAudioDeviceProbeRetry = vi
      .fn()
      .mockResolvedValue(undefined);

    await expect(
      service.listAudioDevices({ forceRefresh: true }),
    ).resolves.toEqual({
      input: [],
      output: [],
    });
    expect(noobs.DeleteSource).not.toHaveBeenCalled();
  });

  it("retries and avoids caching empty audio output probe results", async () => {
    const service = createService();
    const noobs = createNoobsApi();
    noobs.CreateSource.mockImplementation((name: string) => name);
    noobs.GetSourceProperties.mockImplementation((sourceName: string) => [
      {
        name: "device_id",
        items:
          sourceName.includes("Output") &&
          noobs.GetSourceProperties.mock.calls.filter(([name]) =>
            name.includes("Output"),
          ).length > 1
            ? [{ name: "Headphones", value: "{output-device}" }]
            : [],
      },
    ]);
    const internals = service as unknown as {
      ensureNoobsRuntimeInitialized(): Promise<string>;
      noobs: ReturnType<typeof createNoobsApi>;
      waitForAudioDeviceProbeRetry(): Promise<void>;
    };
    internals.noobs = noobs;
    internals.ensureNoobsRuntimeInitialized = vi
      .fn()
      .mockResolvedValue(join(directory, "runtime"));
    internals.waitForAudioDeviceProbeRetry = vi
      .fn()
      .mockResolvedValue(undefined);

    await expect(service.listAudioDevices()).resolves.toEqual({
      input: [],
      output: [{ id: "{output-device}", label: "Headphones" }],
    });
    expect(internals.waitForAudioDeviceProbeRetry).toHaveBeenCalled();
    expect(noobs.CreateSource).toHaveBeenCalledTimes(4);

    await service.listAudioDevices();
    expect(noobs.CreateSource).toHaveBeenCalledTimes(4);
  });

  it("lists audio devices without publishing recorder initialized status", async () => {
    const runtimePath = join(directory, "runtime");
    mkdirSync(runtimePath, { recursive: true });
    process.env.HINEKORA_NOOBS_PATH = runtimePath;
    const service = createService();
    const noobs = createNoobsApi();
    noobsMocks.loadNoobsApi.mockResolvedValue(noobs);
    noobs.CreateSource.mockImplementation((name: string) => name);
    noobs.GetSourceProperties.mockImplementation((sourceName: string) => [
      {
        name: "device_id",
        items: sourceName.includes("Input")
          ? [{ name: "Microphone", value: "{mic-device}" }]
          : [{ name: "Headphones", value: "{output-device}" }],
      },
    ]);

    send.mockClear();

    await expect(service.listAudioDevices()).resolves.toEqual({
      input: [{ id: "{mic-device}", label: "Microphone" }],
      output: [{ id: "{output-device}", label: "Headphones" }],
    });

    expect(noobs.Init).toHaveBeenCalledWith(
      runtimePath,
      join(directory, "managed-recorder-logs"),
      expect.any(Function),
    );
    expect(noobs.SetBuffering).toHaveBeenCalledExactlyOnceWith(true, 90, 1024);
    expect(service.getStatus()).toMatchObject({
      available: true,
      initialized: false,
      runtimePath,
    });
    expect(send).not.toHaveBeenCalled();

    const internals = service as unknown as {
      initialize(): Promise<void>;
    };
    noobs.Init.mockClear();

    await internals.initialize();

    expect(noobs.Init).not.toHaveBeenCalled();
    expect(service.getStatus()).toMatchObject({
      initialized: true,
      error: null,
    });
  });

  it("keeps the starting game and league when registering saved runs", async () => {
    const savedPath = join(directory, "run.mp4");
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => ({
        ...createDefaultSettings(),
        recordingStoragePath: directory,
        recordingFps: 60,
        recordingOutputResolution: "2560x1440",
        recordingEncoder: "hardware_av1",
      }),
    } as unknown as SettingsStoreService);
    const service = createService();
    const noobs = createNoobsApi();
    noobs.ListVideoEncoders.mockReturnValue([
      "obs_nvenc_av1_tex",
      "h264_texture_amf",
      "obs_x264",
    ]);
    noobs.GetLastRecording.mockReturnValue(savedPath);
    const registeredRecording = {
      createdAt: "2026-07-03T20:00:00.000Z",
      durationSeconds: 30,
      exists: true,
      fileName: "run.mp4",
      framesPerSecond: 60,
      id: "registered-run",
      path: savedPath,
      sizeBytes: 1024,
      sourceGame: "poe1" as const,
      sourceLeague: getCurrentLeague("poe1"),
      startedAt: "2026-07-03T20:00:00.000Z",
      stoppedAt: "2026-07-03T20:00:30.000Z",
      updatedAt: "2026-07-03T20:00:30.000Z",
    };
    const beginRecordingSession = vi.fn();
    const finalizeRecordingSession = vi.fn();
    vi.spyOn(BookmarksService, "getInstance").mockReturnValue({
      beginRecordingSession,
      discardRecordingSession: vi.fn(),
      finalizeRecordingSession,
    } as unknown as BookmarksService);
    const registerRunRecording = vi.fn(() => ({ id: registeredRecording.id }));
    const getRecording = vi.fn(() => ({ recording: registeredRecording }));
    const scheduleCleanup = vi.fn();
    vi.spyOn(RecordingStorageService, "getInstance").mockReturnValue({
      scheduleCleanup,
      getRecording,
      isManagedRunRecordingPath: vi.fn(() => true),
      registerRunRecording,
    } as unknown as RecordingStorageService);
    const internals = service as unknown as {
      initialize(): Promise<void>;
      noobs: ReturnType<typeof createNoobsApi>;
      status: ManagedRecorderStatus;
      waitForRecordingStop(): Promise<void>;
      waitForSavedRecording(): Promise<string | null>;
    };
    internals.noobs = noobs;
    internals.initialize = vi.fn().mockResolvedValue(undefined);
    internals.waitForRecordingStop = vi.fn().mockResolvedValue(undefined);
    internals.waitForSavedRecording = vi.fn().mockResolvedValue(savedPath);
    internals.status = { ...service.getStatus(), activeGame: null, fps: 60 };

    await expect(service.startRunRecording()).resolves.toMatchObject({
      recording: true,
      runRecordingActive: true,
      bufferActive: false,
      activeGame: "poe1",
      activeSessionDirectory: join(directory, "Full Recordings"),
      outputResolution: "2560x1440",
      encoder: "obs_nvenc_av1_tex",
      runRecordingSession: {
        framesPerSecond: 60,
        sourceGame: "poe1",
        sourceLeague: getCurrentLeague("poe1"),
        state: "recording",
        stoppedAt: null,
      },
      error: null,
    });
    expect(noobs.ResetVideoContext).toHaveBeenCalledWith(60, 2560, 1440);
    expect(noobs.SetVideoEncoder).toHaveBeenCalledWith(
      "obs_nvenc_av1_tex",
      expect.objectContaining({ rate_control: "CQP" }),
    );
    const runStartedAt = service.getStatus().runRecordingSession?.startedAt;
    expect(runStartedAt).toBeDefined();
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => ({
        ...createDefaultSettings(),
        activeGame: "poe2",
        activeLeague: "Runes of Aldur",
        recordingStoragePath: directory,
        recordingFps: 60,
        recordingOutputResolution: "1920x1080",
        recordingEncoder: "hardware_h264",
      }),
    } as unknown as SettingsStoreService);
    vi.spyOn(CaptureProfilesService, "getInstance").mockReturnValue({
      list: () => [
        {
          ...createDefaultCaptureProfile({ name: "Default", game: "poe2" }),
          captureTarget: {
            kind: "display",
            id: "primary",
            label: "Primary display",
            width: 1920,
            height: 1080,
          },
        },
      ],
    } as unknown as CaptureProfilesService);
    (service as unknown as { status: ManagedRecorderStatus }).status = {
      ...service.getStatus(),
      initialized: true,
    };

    await expect(service.stopRunRecording()).resolves.toMatchObject({
      recording: false,
      runRecordingActive: false,
      activeGame: null,
      lastRecordingPath: savedPath,
      runRecordingSession: null,
      error: null,
    });

    expect(noobs.SetBuffering).toHaveBeenCalledWith(false, 90, 1024);
    expect(noobs.StartRecording).toHaveBeenCalledWith(0);
    expect(noobs.StopRecording).toHaveBeenCalled();
    expect(beginRecordingSession).toHaveBeenCalledWith(
      expect.objectContaining({
        game: "poe1",
        league: getCurrentLeague("poe1"),
      }),
    );
    expect(registerRunRecording).toHaveBeenCalledWith(
      expect.objectContaining({
        framesPerSecond: 60,
        path: savedPath,
        startedAt: runStartedAt,
        sourceGame: "poe1",
        sourceLeague: getCurrentLeague("poe1"),
      }),
    );
    expect(getRecording).toHaveBeenCalledWith(registeredRecording.id);
    expect(finalizeRecordingSession).toHaveBeenCalledWith(registeredRecording);
    expect(scheduleCleanup).toHaveBeenCalledWith({
      estimatedAddedBytes: 0,
      force: true,
      usageAlreadyAccounted: true,
      protectedDirectories: [],
      protectedPaths: [savedPath],
    });
  });

  it("captures the stop timestamp before waiting for the recording file", async () => {
    vi.useFakeTimers({ now: new Date("2026-09-05T10:00:00.000Z") });
    const savedPath = join(directory, "timestamped-run.mp4");
    const startedAt = "2026-09-05T09:59:00.000Z";
    const service = createService();
    const noobs = createNoobsApi();
    const registerRunRecording = vi.fn(() => ({ id: "timestamped-run" }));
    vi.spyOn(RecordingStorageService, "getInstance").mockReturnValue({
      getRecording: vi.fn(() => ({ recording: { id: "timestamped-run" } })),
      isManagedRunRecordingPath: vi.fn(() => true),
      registerRunRecording,
      scheduleCleanup: vi.fn(),
    } as unknown as RecordingStorageService);
    vi.spyOn(BookmarksService, "getInstance").mockReturnValue({
      finalizeRecordingSession: vi.fn(),
    } as unknown as BookmarksService);
    const internals = service as unknown as {
      noobs: ReturnType<typeof createNoobsApi>;
      status: ManagedRecorderStatus;
      waitForRecordingStop(): Promise<void>;
      waitForSavedRecording(): Promise<string | null>;
    };
    internals.noobs = noobs;
    internals.status = {
      ...service.getStatus(),
      activeGame: "poe2",
      activeSessionDirectory: directory,
      initialized: true,
      recording: true,
      runRecordingActive: true,
      runRecordingSession: {
        framesPerSecond: 60,
        path: null,
        sourceGame: "poe2",
        sourceLeague: "Standard",
        startedAt,
        state: "recording",
        stoppedAt: null,
      },
    };
    internals.waitForRecordingStop = vi.fn(async () => {
      vi.setSystemTime(new Date("2026-09-05T10:00:10.000Z"));
    });
    internals.waitForSavedRecording = vi.fn(async () => {
      expect(service.getStatus().runRecordingSession).toMatchObject({
        state: "processing",
        stoppedAt: "2026-09-05T10:00:10.000Z",
      });
      vi.setSystemTime(new Date("2026-09-05T10:00:40.000Z"));
      return savedPath;
    });

    await service.stopRunRecording();

    expect(registerRunRecording).toHaveBeenCalledWith(
      expect.objectContaining({
        startedAt,
        stoppedAt: "2026-09-05T10:00:10.000Z",
      }),
    );
  });

  it("retries run recording finalization with the original metadata", async () => {
    vi.useFakeTimers();
    const savedPath = join(directory, "stopped-run.mp4");
    const startedAt = new Date(Date.now() - 30_000).toISOString();
    const service = createService();
    const noobs = createNoobsApi();
    const registeredRecording = {
      createdAt: startedAt,
      durationSeconds: 30,
      exists: true,
      fileName: "stopped-run.mp4",
      framesPerSecond: 60,
      id: "recovered-run",
      path: savedPath,
      sizeBytes: 1024,
      sourceGame: "poe1" as const,
      sourceLeague: getCurrentLeague("poe1"),
      startedAt,
      stoppedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const registerRunRecording = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new Error("recording registration failed");
      })
      .mockReturnValue({ id: registeredRecording.id });
    const getRecording = vi.fn(() => ({ recording: registeredRecording }));
    const scheduleCleanup = vi.fn();
    vi.spyOn(RecordingStorageService, "getInstance").mockReturnValue({
      getRecording,
      isManagedRunRecordingPath: vi.fn(() => true),
      registerRunRecording,
      scheduleCleanup,
    } as unknown as RecordingStorageService);
    const finalizeRecordingSession = vi.fn();
    const finalizeRecoveredRecordingSession = vi.fn();
    vi.spyOn(BookmarksService, "getInstance").mockReturnValue({
      finalizeRecordingSession,
      finalizeRecoveredRecordingSession,
      discardRecordingSession: vi.fn(),
    } as unknown as BookmarksService);
    const internals = service as unknown as {
      noobs: ReturnType<typeof createNoobsApi>;
      status: ManagedRecorderStatus;
      waitForRecordingStop(): Promise<void>;
      waitForSavedRecording(): Promise<string | null>;
    };
    internals.noobs = noobs;
    internals.status = {
      ...service.getStatus(),
      activeGame: "poe1",
      activeSessionDirectory: directory,
      initialized: true,
      recording: true,
      runRecordingActive: true,
      runRecordingSession: createRunRecordingSession({ startedAt }),
    };
    internals.waitForRecordingStop = vi.fn().mockResolvedValue(undefined);
    internals.waitForSavedRecording = vi.fn().mockResolvedValue(savedPath);

    await expect(service.stopRunRecording()).resolves.toMatchObject({
      activeGame: null,
      activeSessionDirectory: null,
      error: "recording registration failed",
      isStoppingRecording: false,
      lastRecordingPath: savedPath,
      recording: false,
      runRecordingActive: false,
      runRecordingSession: null,
    });

    expect(registerRunRecording).toHaveBeenCalledOnce();
    expect(finalizeRecordingSession).not.toHaveBeenCalled();
    expect(scheduleCleanup).not.toHaveBeenCalled();
    expect(
      existsSync(join(directory, pendingRunRecordingFinalizationFileName)),
    ).toBe(true);

    endPerformanceSensitiveActivity(service);

    expect(registerRunRecording).toHaveBeenCalledTimes(2);
    expect(registerRunRecording.mock.calls[1]?.[0]).toEqual(
      registerRunRecording.mock.calls[0]?.[0],
    );
    expect(getRecording).toHaveBeenCalledWith(registeredRecording.id);
    expect(finalizeRecordingSession).not.toHaveBeenCalled();
    expect(finalizeRecoveredRecordingSession).toHaveBeenCalledWith(
      registeredRecording,
    );
    expect(service.getStatus().error).toBeNull();
    expect(
      existsSync(join(directory, pendingRunRecordingFinalizationFileName)),
    ).toBe(false);
    expect(scheduleCleanup).toHaveBeenCalledWith({
      estimatedAddedBytes: 0,
      force: true,
      usageAlreadyAccounted: true,
      protectedDirectories: [],
      protectedPaths: [savedPath],
    });
  });

  it("keeps failed run finalization queued and blocks a new recording", async () => {
    vi.useFakeTimers();
    const savedPath = join(directory, "pending-run.mp4");
    const startedAt = new Date(Date.now() - 30_000).toISOString();
    const service = createService();
    const noobs = createNoobsApi();
    const registerRunRecording = vi.fn(() => {
      throw new Error("database unavailable");
    });
    vi.spyOn(RecordingStorageService, "getInstance").mockReturnValue({
      isManagedRunRecordingPath: vi.fn(() => true),
      registerRunRecording,
    } as unknown as RecordingStorageService);
    vi.spyOn(BookmarksService, "getInstance").mockReturnValue({
      finalizeRecordingSession: vi.fn(),
    } as unknown as BookmarksService);
    const internals = service as unknown as {
      noobs: ReturnType<typeof createNoobsApi>;
      status: ManagedRecorderStatus;
      waitForRecordingStop(): Promise<void>;
      waitForSavedRecording(): Promise<string | null>;
    };
    internals.noobs = noobs;
    internals.status = {
      ...service.getStatus(),
      activeGame: "poe1",
      activeSessionDirectory: directory,
      initialized: true,
      recording: true,
      runRecordingActive: true,
      runRecordingSession: createRunRecordingSession({ startedAt }),
    };
    internals.waitForRecordingStop = vi.fn().mockResolvedValue(undefined);
    internals.waitForSavedRecording = vi.fn().mockResolvedValue(savedPath);

    await service.stopRunRecording();
    const status = await service.startRunRecording();

    expect(status).toMatchObject({
      error: "database unavailable",
      recording: false,
      runRecordingActive: false,
    });
    expect(noobs.StartRecording).not.toHaveBeenCalled();
    expect(registerRunRecording).toHaveBeenCalledTimes(2);
    expect(service.flushPendingRunRecordingFinalization()).toBe(false);
    expect(registerRunRecording).toHaveBeenCalledTimes(3);
    expect(
      existsSync(join(directory, pendingRunRecordingFinalizationFileName)),
    ).toBe(true);
  });

  it("allows rewind tracking after a stopped run is awaiting recovery", async () => {
    vi.useFakeTimers();
    const savedPath = join(directory, "pending-before-rewind.mp4");
    const startedAt = new Date(Date.now() - 30_000).toISOString();
    const service = createService();
    const noobs = createNoobsApi();
    const registerRunRecording = vi.fn(() => {
      throw new Error("database unavailable");
    });
    vi.spyOn(RecordingStorageService, "getInstance").mockReturnValue({
      isManagedRunRecordingPath: vi.fn(() => true),
      registerRunRecording,
    } as unknown as RecordingStorageService);
    const beginRewindSession = vi.fn();
    const discardRecordingSession = vi.fn();
    vi.spyOn(BookmarksService, "getInstance").mockReturnValue({
      beginRewindSession,
      discardRecordingSession,
    } as unknown as BookmarksService);
    const internals = service as unknown as {
      initialize(): Promise<void>;
      noobs: ReturnType<typeof createNoobsApi>;
      status: ManagedRecorderStatus;
      waitForRecordingStop(): Promise<void>;
      waitForSavedRecording(): Promise<string | null>;
    };
    internals.initialize = vi.fn().mockResolvedValue(undefined);
    internals.noobs = noobs;
    internals.status = {
      ...service.getStatus(),
      activeGame: "poe1",
      activeSessionDirectory: directory,
      initialized: true,
      recording: true,
      runRecordingActive: true,
      runRecordingSession: createRunRecordingSession({ startedAt }),
    };
    internals.waitForRecordingStop = vi.fn().mockResolvedValue(undefined);
    internals.waitForSavedRecording = vi.fn().mockResolvedValue(savedPath);

    await service.stopRunRecording();
    await service.startBuffer();

    expect(discardRecordingSession).toHaveBeenCalledOnce();
    expect(beginRewindSession).toHaveBeenCalledOnce();
    expect(registerRunRecording).toHaveBeenCalledOnce();
    expect(service.getStatus()).toMatchObject({
      bufferActive: true,
      recording: true,
      runRecordingActive: false,
    });
  });

  it("defers failed finalization during sensitive activity and keeps capped backoff", async () => {
    vi.useFakeTimers();
    const input = {
      framesPerSecond: 60,
      path: join(directory, "retry-run.mp4"),
      sourceGame: "poe1" as const,
      sourceLeague: getCurrentLeague("poe1"),
      startedAt: "2026-09-05T10:00:00.000Z",
      stoppedAt: "2026-09-05T11:00:00.000Z",
    };
    writeFileSync(
      join(directory, pendingRunRecordingFinalizationFileName),
      JSON.stringify({ input, version: 1 }),
      "utf8",
    );
    const registerRunRecording = vi.fn(() => {
      throw new Error("database unavailable");
    });
    vi.spyOn(RecordingStorageService, "getInstance").mockReturnValue({
      isManagedRunRecordingPath: vi.fn(() => true),
      registerRunRecording,
    } as unknown as RecordingStorageService);

    const service = createService();

    await vi.advanceTimersByTimeAsync(1_000);
    expect(registerRunRecording).not.toHaveBeenCalled();
    endPerformanceSensitiveActivity(service);
    expect(registerRunRecording).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(registerRunRecording).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(registerRunRecording).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(4_000 + 8_000 + 16_000 + 30_000);
    expect(registerRunRecording).toHaveBeenCalledTimes(6);
  });

  it("restores and finalizes pending recording metadata after restart", async () => {
    vi.useFakeTimers();
    const input = {
      framesPerSecond: 60,
      path: join(directory, "restored-run.mp4"),
      sourceGame: "poe2" as const,
      sourceLeague: "Standard",
      startedAt: "2026-09-05T10:00:00.000Z",
      stoppedAt: "2026-09-05T11:00:00.000Z",
    };
    writeFileSync(
      join(directory, pendingRunRecordingFinalizationFileName),
      JSON.stringify({ input, version: 1 }),
      "utf8",
    );
    const recording = {
      ...input,
      createdAt: input.startedAt,
      durationSeconds: 3_600,
      exists: true,
      fileName: "restored-run.mp4",
      id: "restored-run",
      sizeBytes: 1_024,
      updatedAt: input.stoppedAt,
    };
    const registerRunRecording = vi.fn(() => ({ id: recording.id }));
    const scheduleCleanup = vi.fn();
    vi.spyOn(RecordingStorageService, "getInstance").mockReturnValue({
      getRecording: vi.fn(() => ({ recording })),
      isManagedRunRecordingPath: vi.fn(() => true),
      registerRunRecording,
      scheduleCleanup,
    } as unknown as RecordingStorageService);
    const finalizeRecoveredRecordingSession = vi.fn();
    vi.spyOn(BookmarksService, "getInstance").mockReturnValue({
      finalizeRecoveredRecordingSession,
    } as unknown as BookmarksService);

    const service = createService();
    endPerformanceSensitiveActivity(service);

    expect(registerRunRecording).toHaveBeenCalledWith(input);
    expect(finalizeRecoveredRecordingSession).toHaveBeenCalledWith(recording);
    expect(
      existsSync(join(directory, pendingRunRecordingFinalizationFileName)),
    ).toBe(false);
    expect(scheduleCleanup).toHaveBeenCalledWith(
      expect.objectContaining({ protectedPaths: [input.path] }),
    );
  });

  it("discards invalid persisted finalization metadata on startup", () => {
    const recoveryPath = join(
      directory,
      pendingRunRecordingFinalizationFileName,
    );
    writeFileSync(recoveryPath, "not-json", "utf8");
    const logWarn = vi.spyOn(AppLog, "logWarn").mockImplementation(() => {});

    createService();

    expect(existsSync(recoveryPath)).toBe(false);
    expect(logWarn).toHaveBeenCalledWith(
      "managed-recorder",
      "Invalid run recording finalization recovery was discarded",
      expect.objectContaining({ error: expect.any(String) }),
    );
  });

  it("flushes successfully when no recording finalization is pending", () => {
    expect(createService().flushPendingRunRecordingFinalization()).toBe(true);
  });

  it("retries finalization when registered metadata cannot be read back", async () => {
    vi.useFakeTimers();
    const savedPath = join(directory, "missing-metadata-run.mp4");
    const startedAt = new Date(Date.now() - 30_000).toISOString();
    const service = createService();
    const noobs = createNoobsApi();
    const registerRunRecording = vi.fn(() => ({ id: "missing-metadata" }));
    const getRecording = vi.fn(() => null);
    vi.spyOn(RecordingStorageService, "getInstance").mockReturnValue({
      getRecording,
      isManagedRunRecordingPath: vi.fn(() => true),
      registerRunRecording,
    } as unknown as RecordingStorageService);
    const internals = service as unknown as {
      noobs: ReturnType<typeof createNoobsApi>;
      status: ManagedRecorderStatus;
      waitForRecordingStop(): Promise<void>;
      waitForSavedRecording(): Promise<string | null>;
    };
    internals.noobs = noobs;
    internals.status = {
      ...service.getStatus(),
      activeGame: "poe1",
      activeSessionDirectory: directory,
      initialized: true,
      recording: true,
      runRecordingActive: true,
      runRecordingSession: createRunRecordingSession({ startedAt }),
    };
    internals.waitForRecordingStop = vi.fn().mockResolvedValue(undefined);
    internals.waitForSavedRecording = vi.fn().mockResolvedValue(savedPath);

    await expect(service.stopRunRecording()).resolves.toMatchObject({
      error: "Registered run recording metadata is unavailable",
      runRecordingActive: false,
    });

    endPerformanceSensitiveActivity(service);
    expect(registerRunRecording).toHaveBeenCalledTimes(2);
    expect(getRecording).toHaveBeenCalledTimes(2);
  });

  it("cleans up safely when an unsaved run bookmark session cannot be discarded", async () => {
    const service = createService();
    const noobs = createNoobsApi();
    const discardRecordingSession = vi.fn(() => {
      throw new Error("bookmark cleanup failed");
    });
    const scheduleCleanup = vi.fn();
    const logWarn = vi.spyOn(AppLog, "logWarn").mockImplementation(() => {});
    vi.spyOn(BookmarksService, "getInstance").mockReturnValue({
      discardRecordingSession,
    } as unknown as BookmarksService);
    vi.spyOn(RecordingStorageService, "getInstance").mockReturnValue({
      scheduleCleanup,
    } as unknown as RecordingStorageService);
    const internals = service as unknown as {
      noobs: ReturnType<typeof createNoobsApi>;
      status: ManagedRecorderStatus;
      waitForRecordingStop(): Promise<void>;
    };
    internals.noobs = noobs;
    internals.status = {
      ...service.getStatus(),
      initialized: true,
      recording: true,
      runRecordingActive: true,
    };
    internals.waitForRecordingStop = vi.fn().mockResolvedValue(undefined);

    await expect(service.stopRunRecording()).resolves.toMatchObject({
      error: "bookmark cleanup failed",
      recording: false,
      runRecordingActive: false,
    });

    expect(discardRecordingSession).toHaveBeenCalledTimes(2);
    expect(scheduleCleanup).toHaveBeenCalledWith({
      estimatedAddedBytes: 0,
      force: false,
      protectedDirectories: [],
      protectedPaths: [],
    });
    expect(logWarn).toHaveBeenCalledWith(
      "managed-recorder",
      "Recording bookmark session cleanup failed",
      { error: "bookmark cleanup failed" },
    );
  });

  it("stops replay buffers without saving the active buffer", async () => {
    const previousPath = join(directory, "previous.mp4");
    const service = createService();
    const noobs = createNoobsApi();
    const scheduleCleanup = vi.fn();
    vi.spyOn(RecordingStorageService, "getInstance").mockReturnValue({
      scheduleCleanup,
    } as unknown as RecordingStorageService);
    const startedAt = new Date(Date.now() - 5_000).toISOString();
    const internals = service as unknown as {
      noobs: ReturnType<typeof createNoobsApi>;
      status: ManagedRecorderStatus;
      waitForRecordingStop(): Promise<void>;
    };
    internals.noobs = noobs;
    internals.status = {
      ...service.getStatus(),
      activeSessionDirectory: directory,
      activeGame: "poe1",
      bufferActive: true,
      initialized: true,
      lastRecordingPath: previousPath,
      recording: true,
      recordingStartedAt: startedAt,
    };
    internals.waitForRecordingStop = vi.fn().mockResolvedValue(undefined);

    await expect(service.stopBuffer()).resolves.toMatchObject({
      bufferActive: false,
      recording: false,
      lastRecordingPath: previousPath,
      activeGame: null,
      activeSessionDirectory: null,
      error: null,
    });

    expect(noobs.StopRecording).toHaveBeenCalled();
    expect(noobs.StartRecording).not.toHaveBeenCalled();
    expect(noobs.GetLastRecording).not.toHaveBeenCalled();
    expect(scheduleCleanup).toHaveBeenCalledWith({
      estimatedAddedBytes: 0,
      force: false,
      protectedDirectories: [],
      protectedPaths: [],
    });
  });

  it("reports stop-buffer failures without dropping active state", async () => {
    const service = createService();
    const noobs = createNoobsApi();
    const internals = service as unknown as {
      noobs: ReturnType<typeof createNoobsApi>;
      status: ManagedRecorderStatus;
      waitForRecordingStop(): Promise<void>;
    };
    internals.noobs = noobs;
    internals.status = {
      ...service.getStatus(),
      activeSessionDirectory: directory,
      bufferActive: true,
      initialized: true,
      recording: true,
      recordingStartedAt: new Date().toISOString(),
    };
    internals.waitForRecordingStop = vi
      .fn()
      .mockRejectedValue(new Error("stuck"));

    await expect(service.stopBuffer()).resolves.toMatchObject({
      bufferActive: true,
      isStoppingRecording: false,
      recording: true,
      recordingStartedAt: internals.status.recordingStartedAt,
      error: "stuck",
    });
  });

  it("coalesces concurrent replay-buffer stop requests", async () => {
    const service = createService();
    const noobs = createNoobsApi();
    let releaseStop!: () => void;
    const stopped = new Promise<void>((resolveStop) => {
      releaseStop = resolveStop;
    });
    const internals = service as unknown as {
      noobs: ReturnType<typeof createNoobsApi>;
      status: ManagedRecorderStatus;
      waitForRecordingStop(): Promise<void>;
    };
    internals.noobs = noobs;
    internals.status = {
      ...service.getStatus(),
      bufferActive: true,
      initialized: true,
      recording: true,
    };
    internals.waitForRecordingStop = vi.fn(() => stopped);

    const firstStop = service.stopBuffer();
    const secondStop = service.stopBuffer();

    expect(secondStop).toBe(firstStop);
    expect(noobs.StopRecording).toHaveBeenCalledOnce();
    releaseStop();
    await expect(Promise.all([firstStop, secondStop])).resolves.toEqual([
      expect.objectContaining({ bufferActive: false }),
      expect.objectContaining({ bufferActive: false }),
    ]);
    expect(noobs.StopRecording).toHaveBeenCalledOnce();
  });

  it("coalesces concurrent full-recording stop requests", async () => {
    const service = createService();
    const noobs = createNoobsApi();
    let releaseStop!: () => void;
    const stopped = new Promise<void>((resolveStop) => {
      releaseStop = resolveStop;
    });
    const internals = service as unknown as {
      noobs: ReturnType<typeof createNoobsApi>;
      status: ManagedRecorderStatus;
      waitForRecordingStop(): Promise<void>;
    };
    internals.noobs = noobs;
    internals.status = {
      ...service.getStatus(),
      initialized: true,
      recording: true,
      runRecordingActive: true,
    };
    internals.waitForRecordingStop = vi.fn(() => stopped);

    const firstStop = service.stopRunRecording();
    const secondStop = service.stopRunRecording();

    expect(secondStop).toBe(firstStop);
    expect(noobs.StopRecording).toHaveBeenCalledOnce();
    releaseStop();
    await expect(Promise.all([firstStop, secondStop])).resolves.toEqual([
      expect.objectContaining({ runRecordingActive: false }),
      expect.objectContaining({ runRecordingActive: false }),
    ]);
    expect(noobs.StopRecording).toHaveBeenCalledOnce();
  });

  it("clears rewind state when bookmark finalization fails after stopping", async () => {
    const service = createService();
    const noobs = createNoobsApi();
    vi.spyOn(BookmarksService, "getInstance").mockReturnValue({
      endRewindSession: () => {
        throw new Error("bookmark finalization failed");
      },
    } as unknown as BookmarksService);
    const startedAt = new Date(Date.now() - 5_000).toISOString();
    const internals = service as unknown as {
      noobs: ReturnType<typeof createNoobsApi>;
      status: ManagedRecorderStatus;
      waitForRecordingStop(): Promise<void>;
    };
    internals.noobs = noobs;
    internals.status = {
      ...service.getStatus(),
      activeGame: "poe1",
      activeSessionDirectory: directory,
      bufferActive: true,
      initialized: true,
      recording: true,
      recordingStartedAt: startedAt,
      runRecordingActive: false,
      runRecordingSession: null,
    };
    internals.waitForRecordingStop = vi.fn().mockResolvedValue(undefined);

    await expect(service.stopBuffer()).resolves.toMatchObject({
      activeGame: null,
      activeSessionDirectory: null,
      bufferActive: false,
      error: "bookmark finalization failed",
      isStoppingRecording: false,
      recording: false,
      recordingStartedAt: null,
      runRecordingActive: false,
      runRecordingSession: null,
    });
  });

  it("stops replay buffers even when no packaged recorder is active", async () => {
    const service = createService();
    const scheduleCleanup = vi.fn();
    vi.spyOn(RecordingStorageService, "getInstance").mockReturnValue({
      scheduleCleanup,
    } as unknown as RecordingStorageService);
    const internals = service as unknown as {
      noobs: null;
      status: ManagedRecorderStatus;
    };
    internals.noobs = null;
    internals.status = {
      ...service.getStatus(),
      activeSessionDirectory: directory,
      bufferActive: true,
      initialized: false,
      recording: true,
      recordingStartedAt: new Date().toISOString(),
    };

    await expect(service.stopBuffer()).resolves.toMatchObject({
      bufferActive: false,
      recording: false,
      activeSessionDirectory: null,
      error: null,
    });
    expect(scheduleCleanup).toHaveBeenCalledWith({
      estimatedAddedBytes: 0,
      force: false,
      protectedDirectories: [],
      protectedPaths: [],
    });
  });

  it("stops full recordings even when no packaged recorder is active", async () => {
    const service = createService();
    const discardRecordingSession = vi.fn();
    const scheduleCleanup = vi.fn();
    vi.spyOn(BookmarksService, "getInstance").mockReturnValue({
      discardRecordingSession,
    } as unknown as BookmarksService);
    vi.spyOn(RecordingStorageService, "getInstance").mockReturnValue({
      scheduleCleanup,
    } as unknown as RecordingStorageService);
    const internals = service as unknown as {
      noobs: null;
      status: ManagedRecorderStatus;
    };
    internals.noobs = null;
    internals.status = {
      ...service.getStatus(),
      initialized: false,
      recording: true,
      runRecordingActive: true,
    };

    await expect(service.stopRunRecording()).resolves.toMatchObject({
      recording: false,
      runRecordingActive: false,
      error: null,
    });
    expect(discardRecordingSession).toHaveBeenCalledOnce();
    expect(scheduleCleanup).toHaveBeenCalledWith({
      estimatedAddedBytes: 0,
      force: false,
      protectedDirectories: [],
      protectedPaths: [],
    });
  });

  it("waits for an active replay save before stopping rewind when the game closes", async () => {
    pollerMocks.refreshPoeProcessState.mockResolvedValue({
      isRunning: false,
      processName: "",
    });
    const service = createService();
    const internals = service as unknown as {
      activeReplaySaveRequest: Promise<{
        ok: boolean;
        path: string | null;
        error: string | null;
      }> | null;
      status: ManagedRecorderStatus;
    };
    let resolveReplaySave!: (result: {
      ok: boolean;
      path: string | null;
      error: string | null;
    }) => void;
    internals.activeReplaySaveRequest = new Promise((resolveSave) => {
      resolveReplaySave = resolveSave;
    });
    internals.status = {
      ...service.getStatus(),
      activeSessionDirectory: directory,
      bufferActive: true,
      gameRunning: true,
      initialized: true,
      recording: true,
      recordingStartedAt: new Date().toISOString(),
    };
    const stopBuffer = vi
      .spyOn(service, "stopBuffer")
      .mockImplementation(async () => {
        internals.status = {
          ...internals.status,
          bufferActive: false,
          recording: false,
        };
        return internals.status;
      });

    const offlineStop = service.setGameRunningState(false);
    await Promise.resolve();
    expect(stopBuffer).not.toHaveBeenCalled();

    resolveReplaySave({
      ok: true,
      path: join(directory, "clip.mp4"),
      error: null,
    });
    await expect(offlineStop).resolves.toBe(false);
    expect(stopBuffer).toHaveBeenCalledTimes(1);
  });

  it("stops full run recordings when the active game closes", async () => {
    pollerMocks.refreshPoeProcessState.mockResolvedValue({
      isRunning: false,
      processName: "",
    });
    const service = createService();
    const internals = service as unknown as {
      status: ManagedRecorderStatus;
    };
    internals.status = {
      ...service.getStatus(),
      activeSessionDirectory: directory,
      gameRunning: true,
      initialized: true,
      recording: true,
      runRecordingActive: true,
      runRecordingSession: createRunRecordingSession({
        startedAt: new Date().toISOString(),
      }),
    };
    const stopRunRecording = vi
      .spyOn(service, "stopRunRecording")
      .mockImplementation(async () => {
        internals.status = {
          ...internals.status,
          recording: false,
          runRecordingActive: false,
        };
        return internals.status;
      });

    await expect(service.setGameRunningState(false)).resolves.toBe(false);
    expect(stopRunRecording).toHaveBeenCalledTimes(1);
  });

  it("keeps the previous game-running state when the lookup fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    pollerMocks.refreshPoeProcessState.mockRejectedValue(
      new Error("process check failed"),
    );
    const service = createService();
    const internals = service as unknown as {
      status: ManagedRecorderStatus;
    };
    internals.status = {
      ...service.getStatus(),
      gameRunning: true,
    };

    await expect(
      service.refreshGameRunningStatus({ forceRefresh: true }),
    ).resolves.toBe(true);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining(
        "WARN [managed-recorder] Active game running check failed",
      ),
      { error: "process check failed" },
    );
  });

  it("clears stale game-running state when the forced direct lookup misses", async () => {
    pollerMocks.refreshPoeProcessState.mockResolvedValue({
      isRunning: false,
      processName: "",
    });
    const service = createService();
    const internals = service as unknown as {
      status: ManagedRecorderStatus;
    };
    internals.status = {
      ...service.getStatus(),
      gameRunning: true,
    };

    await expect(
      service.refreshGameRunningStatus({ forceRefresh: true }),
    ).resolves.toBe(false);
    expect(service.getStatus()).toMatchObject({ gameRunning: false });
  });

  it("does not carry a running state across active game changes", async () => {
    pollerMocks.refreshPoeProcessState.mockResolvedValue({
      game: "poe1",
      isRunning: true,
      processName: "PathOfExileSteam.exe",
    });
    let settings: AppSettings = {
      ...createDefaultSettings(),
      activeGame: "poe1",
      recordingAutoStartMode: "recording",
      recordingStoragePath: directory,
    };
    const settingsChangeListeners: Array<(settings: AppSettings) => void> = [];
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => settings,
      onDidChange: (listener: (settings: AppSettings) => void) => {
        settingsChangeListeners.push(listener);

        return vi.fn();
      },
    } as unknown as SettingsStoreService);
    const service = createService();
    const internals = service as unknown as {
      status: ManagedRecorderStatus;
    };
    internals.status = {
      ...service.getStatus(),
      gameRunning: true,
    };
    const startRunRecording = vi
      .spyOn(service, "startRunRecording")
      .mockResolvedValue(internals.status);

    settings = {
      ...settings,
      activeGame: "poe2",
    };
    expect(settingsChangeListeners).toHaveLength(1);
    settingsChangeListeners[0]!(settings);

    await vi.waitFor(() => {
      expect(pollerMocks.refreshPoeProcessState).toHaveBeenCalledWith("poe2");
    });
    await vi.waitFor(() => {
      expect(service.getStatus()).toMatchObject({ gameRunning: false });
    });
    expect(startRunRecording).not.toHaveBeenCalled();
  });

  it("reuses an in-flight game-running refresh", async () => {
    let resolveProcessState!: (state: {
      game?: GameId;
      isRunning: boolean;
      processName: string;
    }) => void;
    pollerMocks.refreshPoeProcessState.mockImplementation(
      () =>
        new Promise<{
          game?: GameId;
          isRunning: boolean;
          processName: string;
        }>((resolve) => {
          resolveProcessState = resolve;
        }),
    );
    const service = createService();

    const first = service.refreshGameRunningStatus({ forceRefresh: true });
    const second = service.refreshGameRunningStatus({ forceRefresh: false });

    expect(pollerMocks.refreshPoeProcessState).toHaveBeenCalledTimes(1);
    resolveProcessState({ isRunning: false, processName: "" });
    await expect(first).resolves.toBe(false);
    await expect(second).resolves.toBe(false);
  });

  it("starts a fresh forced game-running refresh and ignores the stale earlier result", async () => {
    const resolvers: Array<
      (state: {
        game?: GameId;
        isRunning: boolean;
        processName: string;
      }) => void
    > = [];
    pollerMocks.refreshPoeProcessState.mockImplementation(
      () =>
        new Promise<{
          game?: GameId;
          isRunning: boolean;
          processName: string;
        }>((resolve) => {
          resolvers.push(resolve);
        }),
    );
    const service = createService();

    const staleRefresh = service.refreshGameRunningStatus({
      forceRefresh: false,
    });
    const forcedRefresh = service.refreshGameRunningStatus({
      forceRefresh: true,
    });

    expect(pollerMocks.refreshPoeProcessState).toHaveBeenCalledTimes(2);
    resolvers[1]!({
      game: "poe1",
      isRunning: true,
      processName: "PathOfExileSteam.exe",
    });
    await expect(forcedRefresh).resolves.toBe(true);
    expect(service.getStatus()).toMatchObject({ gameRunning: true });

    resolvers[0]!({ isRunning: false, processName: "" });
    await expect(staleRefresh).resolves.toBe(true);
    expect(service.getStatus()).toMatchObject({ gameRunning: true });
  });

  it("updates game-running state directly from the process monitor", async () => {
    const service = createService();
    const internals = service as unknown as {
      status: ManagedRecorderStatus;
    };
    internals.status = {
      ...service.getStatus(),
      error: "Path of Exile 1 is not running",
      gameRunning: false,
    };

    await expect(service.setGameRunningState(true)).resolves.toBe(true);

    expect(service.getStatus()).toMatchObject({
      error: null,
      gameRunning: true,
    });
  });

  it("starts the configured rewind buffer on app startup", async () => {
    const settings: AppSettings = {
      ...createDefaultSettings(),
      recordingAutoStartMode: "rewind",
      recordingStoragePath: directory,
    };
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => settings,
    } as unknown as SettingsStoreService);
    const service = createService();
    const status = service.getStatus();
    const startBuffer = vi
      .spyOn(service, "startBuffer")
      .mockResolvedValue(status);

    service.initializeAutoStart();

    await vi.waitFor(() => {
      expect(startBuffer).toHaveBeenCalledTimes(1);
    });
  });

  it("gates storage usage while the startup game check is pending", async () => {
    vi.useFakeTimers();
    let resolveProcessState!: (state: {
      isRunning: boolean;
      processName: string;
    }) => void;
    pollerMocks.refreshPoeProcessState.mockReturnValue(
      new Promise((resolvePromise) => {
        resolveProcessState = resolvePromise;
      }),
    );
    const settings: AppSettings = {
      ...createDefaultSettings(),
      recordingAutoStartMode: "off",
      recordingStoragePath: directory,
    };
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => settings,
    } as unknown as SettingsStoreService);
    const activityChanged = vi.spyOn(
      RecordingStorageService,
      "setPerformanceSensitiveActivityActive",
    );

    const service = createService();
    expect(activityChanged).toHaveBeenLastCalledWith(true);

    service.initializeAutoStart();
    resolveProcessState({ isRunning: false, processName: "" });

    await vi.advanceTimersByTimeAsync(2_999);
    expect(activityChanged).toHaveBeenLastCalledWith(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(activityChanged).toHaveBeenLastCalledWith(false);
  });

  it("waits for the process monitor instead of starting on app startup when the game is missing", async () => {
    pollerMocks.refreshPoeProcessState.mockResolvedValue({
      isRunning: false,
      processName: "",
    });
    const settings: AppSettings = {
      ...createDefaultSettings(),
      recordingAutoStartMode: "rewind",
      recordingStoragePath: directory,
    };
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => settings,
    } as unknown as SettingsStoreService);
    const service = createService();
    const internals = service as unknown as {
      clearStartupGameCheck(): void;
      status: ManagedRecorderStatus;
    };
    const startBuffer = vi
      .spyOn(service, "startBuffer")
      .mockResolvedValue(internals.status);

    service.initializeAutoStart();
    await vi.waitFor(() => {
      expect(pollerMocks.refreshPoeProcessState).toHaveBeenCalled();
    });

    expect(startBuffer).not.toHaveBeenCalled();
    expect(internals.status.gameRunning).toBe(false);
    expect(internals.status.error).not.toBe("Path of Exile 1 is not running");
    internals.clearStartupGameCheck();
  });

  it("starts the configured full recording when the active game appears", async () => {
    const settings: AppSettings = {
      ...createDefaultSettings(),
      recordingAutoStartMode: "recording",
      recordingStoragePath: directory,
    };
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => settings,
    } as unknown as SettingsStoreService);
    const service = createService();
    const startRunRecording = vi
      .spyOn(service, "startRunRecording")
      .mockResolvedValue(service.getStatus());
    const internals = service as unknown as {
      status: ManagedRecorderStatus;
    };
    internals.status = {
      ...service.getStatus(),
      gameRunning: false,
    };

    await expect(service.setGameRunningState(true)).resolves.toBe(true);
    await expect(service.setGameRunningState(true)).resolves.toBe(true);

    expect(startRunRecording).toHaveBeenCalledTimes(1);
  });

  it("retries automatic startup when the selected window is not available yet", async () => {
    vi.useFakeTimers();
    const settings: AppSettings = {
      ...createDefaultSettings(),
      recordingAutoStartMode: "rewind",
      recordingStoragePath: directory,
      selectedCaptureProfileId: "profile-1",
    };
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => settings,
    } as unknown as SettingsStoreService);
    vi.spyOn(CaptureProfilesService, "getInstance").mockReturnValue({
      list: () => [
        {
          ...createDefaultCaptureProfile({ name: "PoE 1", game: "poe1" }),
          id: "profile-1",
          captureTarget: {
            kind: "window",
            id: "window:poe:previous",
            label: "Path of Exile",
            game: "poe1",
          },
        },
      ],
    } as unknown as CaptureProfilesService);
    const service = createService();
    const noobs = createNoobsApi();
    const internals = service as unknown as {
      ensureNoobsRuntimeInitialized(): Promise<string>;
      noobs: ReturnType<typeof createNoobsApi>;
    };
    internals.noobs = noobs;
    internals.ensureNoobsRuntimeInitialized = vi
      .fn()
      .mockResolvedValue(join(directory, "runtime"));
    noobs.GetSourceProperties.mockReturnValueOnce([
      { name: "window", items: [] },
    ]);
    noobs.GetSourceProperties.mockReturnValue([
      {
        name: "window",
        items: [{ name: "Path of Exile", value: "window:poe:live" }],
      },
    ]);

    await service.setGameRunningState(true);
    expect(service.getStatus()).toMatchObject({
      error: "Selected capture window is not available yet",
      recording: false,
    });
    expect(noobs.DeleteSource).toHaveBeenCalledWith("source-1");
    expect(noobs.StartBuffer).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(2_500);

    await vi.waitFor(() => {
      expect(noobs.StartBuffer).toHaveBeenCalledTimes(1);
    });
    expect(service.getStatus()).toMatchObject({
      error: null,
      recording: true,
    });
  });

  it("logs automatic startup failures during initialization", async () => {
    const logWarn = vi.spyOn(AppLog, "logWarn").mockImplementation(() => {});
    const service = createService();
    const internals = service as unknown as {
      attemptConfiguredAutoStartWhenGameRunning(): Promise<ManagedRecorderStatus | null>;
    };
    internals.attemptConfiguredAutoStartWhenGameRunning = vi
      .fn()
      .mockRejectedValue(new Error("startup failed"));

    service.initializeAutoStart();

    await vi.waitFor(() => {
      expect(logWarn).toHaveBeenCalledWith(
        "managed-recorder",
        "Automatic recorder startup failed",
        { error: "startup failed" },
      );
    });
  });

  it("short-circuits automatic startup when disabled, offline, or already active", async () => {
    let settings: AppSettings = {
      ...createDefaultSettings(),
      recordingAutoStartMode: "off",
      recordingStoragePath: directory,
    };
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => settings,
    } as unknown as SettingsStoreService);
    const service = createService();
    const internals = service as unknown as {
      attemptConfiguredAutoStart(
        reason: "game-running" | "settings-changed" | "startup",
      ): Promise<ManagedRecorderStatus | null>;
      attemptConfiguredAutoStartWhenGameRunning(
        reason: "game-running" | "settings-changed" | "startup",
      ): Promise<ManagedRecorderStatus | null>;
      status: ManagedRecorderStatus;
    };

    await expect(
      internals.attemptConfiguredAutoStartWhenGameRunning("startup"),
    ).resolves.toBeNull();

    settings = {
      ...settings,
      recordingAutoStartMode: "rewind",
    };
    internals.status = {
      ...service.getStatus(),
      gameRunning: false,
    };
    await expect(
      internals.attemptConfiguredAutoStart("startup"),
    ).resolves.toBeNull();

    internals.status = {
      ...service.getStatus(),
      gameRunning: true,
      recording: true,
    };
    await expect(internals.attemptConfiguredAutoStart("startup")).resolves.toBe(
      internals.status,
    );
    await expect(
      internals.attemptConfiguredAutoStartWhenGameRunning("startup"),
    ).resolves.toBe(internals.status);
  });

  it("logs automatic startup recheck failures after an in-flight start", async () => {
    const logWarn = vi.spyOn(AppLog, "logWarn").mockImplementation(() => {});
    const settings: AppSettings = {
      ...createDefaultSettings(),
      recordingAutoStartMode: "rewind",
      recordingStoragePath: directory,
    };
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => settings,
    } as unknown as SettingsStoreService);
    const service = createService();
    const internals = service as unknown as {
      attemptConfiguredAutoStart(
        reason: "game-running" | "settings-changed" | "startup",
      ): Promise<ManagedRecorderStatus | null>;
      attemptConfiguredAutoStartWhenGameRunning(): Promise<ManagedRecorderStatus | null>;
      autoStartRequestNeedsRecheck: boolean;
      status: ManagedRecorderStatus;
    };
    internals.status = {
      ...service.getStatus(),
      gameRunning: true,
    };
    let resolveStart!: (status: ManagedRecorderStatus) => void;
    vi.spyOn(service, "startBuffer").mockImplementation(
      () =>
        new Promise<ManagedRecorderStatus>((resolve) => {
          resolveStart = resolve;
        }),
    );

    const startRequest = internals.attemptConfiguredAutoStart("startup");
    await vi.waitFor(() => {
      expect(service.startBuffer).toHaveBeenCalledTimes(1);
    });

    internals.autoStartRequestNeedsRecheck = true;
    internals.attemptConfiguredAutoStartWhenGameRunning = vi
      .fn()
      .mockRejectedValue(new Error("recheck failed"));
    resolveStart(internals.status);
    await startRequest;

    await vi.waitFor(() => {
      expect(logWarn).toHaveBeenCalledWith(
        "managed-recorder",
        "Automatic recorder startup recheck failed",
        { error: "recheck failed" },
      );
    });
  });

  it("schedules, skips, clears, and logs automatic startup retries", async () => {
    vi.useFakeTimers();
    const logWarn = vi.spyOn(AppLog, "logWarn").mockImplementation(() => {});
    const service = createService();
    const internals = service as unknown as {
      attemptConfiguredAutoStartWhenGameRunning(): Promise<ManagedRecorderStatus | null>;
      autoStartRetryTimer: NodeJS.Timeout | null;
      clearAutoStartRetry(): void;
      scheduleAutoStartRetry(
        reason: "game-running" | "settings-changed" | "startup",
      ): void;
      status: ManagedRecorderStatus;
    };
    internals.status = {
      ...service.getStatus(),
      gameRunning: false,
    };

    internals.scheduleAutoStartRetry("startup");
    expect(internals.autoStartRetryTimer).toBeNull();

    internals.status = {
      ...service.getStatus(),
      gameRunning: true,
    };
    internals.attemptConfiguredAutoStartWhenGameRunning = vi
      .fn()
      .mockRejectedValue(new Error("retry failed"));
    internals.scheduleAutoStartRetry("startup");
    const timer = internals.autoStartRetryTimer;
    expect(timer).not.toBeNull();

    internals.scheduleAutoStartRetry("startup");
    expect(internals.autoStartRetryTimer).toBe(timer);

    internals.clearAutoStartRetry();
    expect(internals.autoStartRetryTimer).toBeNull();
    internals.scheduleAutoStartRetry("startup");

    await vi.advanceTimersByTimeAsync(2_500);

    await vi.waitFor(() => {
      expect(logWarn).toHaveBeenCalledWith(
        "managed-recorder",
        "Automatic recorder startup retry failed",
        { error: "retry failed" },
      );
    });
    expect(internals.autoStartRetryTimer).toBeNull();
  });

  it("starts the configured recorder mode when automatic startup is enabled", async () => {
    let settings: AppSettings = {
      ...createDefaultSettings(),
      recordingAutoStartMode: "off",
      recordingStoragePath: directory,
    };
    const settingsChangeListeners: Array<(settings: AppSettings) => void> = [];
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => settings,
      onDidChange: (listener: (settings: AppSettings) => void) => {
        settingsChangeListeners.push(listener);

        return vi.fn();
      },
    } as unknown as SettingsStoreService);
    const service = createService();
    const internals = service as unknown as {
      status: ManagedRecorderStatus;
    };
    const startBuffer = vi
      .spyOn(service, "startBuffer")
      .mockResolvedValue(internals.status);
    settings = {
      ...settings,
      recordingAutoStartMode: "rewind",
    };

    expect(settingsChangeListeners).toHaveLength(1);
    settingsChangeListeners[0]!(settings);

    await vi.waitFor(() => {
      expect(startBuffer).toHaveBeenCalledTimes(1);
    });
  });

  it("clears pending automatic startup work when settings disable startup", () => {
    vi.useFakeTimers();
    let settings: AppSettings = {
      ...createDefaultSettings(),
      recordingAutoStartMode: "rewind",
      recordingStoragePath: directory,
    };
    const settingsChangeListeners: Array<(settings: AppSettings) => void> = [];
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => settings,
      onDidChange: (listener: (settings: AppSettings) => void) => {
        settingsChangeListeners.push(listener);

        return vi.fn();
      },
    } as unknown as SettingsStoreService);
    const service = createService();
    const internals = service as unknown as {
      autoStartRequest: Promise<ManagedRecorderStatus | null> | null;
      autoStartRequestNeedsRecheck: boolean;
      autoStartRetryTimer: NodeJS.Timeout | null;
      scheduleAutoStartRetry(
        reason: "game-running" | "settings-changed" | "startup",
      ): void;
      status: ManagedRecorderStatus;
    };
    internals.status = {
      ...service.getStatus(),
      gameRunning: true,
    };
    internals.scheduleAutoStartRetry("settings-changed");
    expect(internals.autoStartRetryTimer).not.toBeNull();
    internals.autoStartRequest = Promise.resolve(service.getStatus());

    settings = {
      ...settings,
      recordingAutoStartMode: "off",
    };
    expect(settingsChangeListeners).toHaveLength(1);
    settingsChangeListeners[0]!(settings);

    expect(internals.autoStartRequestNeedsRecheck).toBe(true);
    expect(internals.autoStartRetryTimer).toBeNull();
  });

  it("ignores unchanged automatic startup configuration and clears changed disabled configuration", () => {
    vi.useFakeTimers();
    const settings: AppSettings = {
      ...createDefaultSettings(),
      recordingAutoStartMode: "off",
      recordingStoragePath: directory,
    };
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => settings,
    } as unknown as SettingsStoreService);
    const service = createService();
    const internals = service as unknown as {
      attemptConfiguredAutoStartWhenGameRunning(): Promise<ManagedRecorderStatus | null>;
      autoStartRequest: Promise<ManagedRecorderStatus | null> | null;
      autoStartRequestNeedsRecheck: boolean;
      autoStartRetryTimer: NodeJS.Timeout | null;
      createAutoStartConfigurationKey(): string;
      handleAutoStartConfigurationChange(
        reason: "game-running" | "settings-changed" | "startup",
      ): void;
      previousAutoStartConfigurationKey: string;
      scheduleAutoStartRetry(
        reason: "game-running" | "settings-changed" | "startup",
      ): void;
      status: ManagedRecorderStatus;
    };
    internals.attemptConfiguredAutoStartWhenGameRunning = vi.fn();
    internals.previousAutoStartConfigurationKey =
      internals.createAutoStartConfigurationKey();

    internals.handleAutoStartConfigurationChange("settings-changed");

    expect(
      internals.attemptConfiguredAutoStartWhenGameRunning,
    ).not.toHaveBeenCalled();

    internals.status = {
      ...service.getStatus(),
      gameRunning: true,
    };
    internals.scheduleAutoStartRetry("settings-changed");
    internals.autoStartRequest = Promise.resolve(service.getStatus());
    internals.previousAutoStartConfigurationKey = "stale";

    internals.handleAutoStartConfigurationChange("settings-changed");

    expect(internals.autoStartRequestNeedsRecheck).toBe(true);
    expect(internals.autoStartRetryTimer).toBeNull();
  });

  it("logs automatic startup failures after configuration changes", async () => {
    const logWarn = vi.spyOn(AppLog, "logWarn").mockImplementation(() => {});
    const settings: AppSettings = {
      ...createDefaultSettings(),
      recordingAutoStartMode: "rewind",
      recordingStoragePath: directory,
      selectedCaptureProfileId: "profile-1",
    };
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => settings,
    } as unknown as SettingsStoreService);
    const service = createService();
    const internals = service as unknown as {
      attemptConfiguredAutoStartWhenGameRunning(): Promise<ManagedRecorderStatus | null>;
      handleAutoStartConfigurationChange(
        reason: "game-running" | "settings-changed" | "startup",
      ): void;
      previousAutoStartConfigurationKey: string;
    };
    internals.attemptConfiguredAutoStartWhenGameRunning = vi
      .fn()
      .mockRejectedValue(new Error("config failed"));
    internals.previousAutoStartConfigurationKey = "stale";

    internals.handleAutoStartConfigurationChange("settings-changed");

    await vi.waitFor(() => {
      expect(logWarn).toHaveBeenCalledWith(
        "managed-recorder",
        "Automatic recorder startup failed",
        { error: "config failed" },
      );
    });
  });

  it("rechecks automatic startup after settings change during an in-flight start", async () => {
    let settings: AppSettings = {
      ...createDefaultSettings(),
      recordingAutoStartMode: "rewind",
      recordingStoragePath: directory,
      selectedCaptureProfileId: "profile-1",
    };
    const settingsChangeListeners: Array<(settings: AppSettings) => void> = [];
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => settings,
      onDidChange: (listener: (settings: AppSettings) => void) => {
        settingsChangeListeners.push(listener);

        return vi.fn();
      },
    } as unknown as SettingsStoreService);
    const service = createService();
    const internals = service as unknown as {
      autoStartRequestNeedsRecheck: boolean;
      status: ManagedRecorderStatus;
    };
    let resolveFirstStart!: (status: ManagedRecorderStatus) => void;
    const startBuffer = vi
      .spyOn(service, "startBuffer")
      .mockImplementationOnce(
        () =>
          new Promise<ManagedRecorderStatus>((resolve) => {
            resolveFirstStart = resolve;
          }),
      )
      .mockImplementationOnce(async () => internals.status);

    const firstStart = service.setGameRunningState(true);
    await vi.waitFor(() => {
      expect(startBuffer).toHaveBeenCalledTimes(1);
    });

    settings = {
      ...settings,
      selectedCaptureProfileId: "profile-2",
    };
    expect(settingsChangeListeners).toHaveLength(1);
    settingsChangeListeners[0]!(settings);
    await vi.waitFor(() => {
      expect(internals.autoStartRequestNeedsRecheck).toBe(true);
    });

    resolveFirstStart(internals.status);
    await firstStart;

    await vi.waitFor(() => {
      expect(startBuffer).toHaveBeenCalledTimes(2);
    });
  });

  it("re-evaluates automatic startup when the selected profile target changes", async () => {
    const settings: AppSettings = {
      ...createDefaultSettings(),
      recordingAutoStartMode: "rewind",
      recordingStoragePath: directory,
      selectedCaptureProfileId: "profile-1",
    };
    const profileChangeListeners: Array<() => void> = [];
    let profiles: CaptureProfile[] = [
      {
        ...createDefaultCaptureProfile({ name: "PoE 1", game: "poe1" }),
        id: "profile-1",
        captureTarget: {
          kind: "display" as const,
          id: "primary",
          label: "Primary display",
        },
      },
    ];
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => settings,
      onDidChange: vi.fn(),
    } as unknown as SettingsStoreService);
    vi.spyOn(CaptureProfilesService, "getInstance").mockReturnValue({
      list: () => profiles,
      onDidChange: (listener: () => void) => {
        profileChangeListeners.push(listener);

        return vi.fn();
      },
    } as unknown as CaptureProfilesService);
    const service = createService();
    const internals = service as unknown as {
      status: ManagedRecorderStatus;
    };
    const startBuffer = vi
      .spyOn(service, "startBuffer")
      .mockResolvedValue(internals.status);
    profiles = [
      {
        ...profiles[0]!,
        captureTarget: {
          kind: "window" as const,
          id: "window:poe:pending",
          label: "Path of Exile 1",
          game: "poe1" as const,
        },
      },
    ];

    expect(profileChangeListeners).toHaveLength(1);
    profileChangeListeners[0]!();

    await vi.waitFor(() => {
      expect(startBuffer).toHaveBeenCalledTimes(1);
    });
  });

  it("waits for the process monitor when automatic startup is enabled while the game is missing", async () => {
    pollerMocks.refreshPoeProcessState.mockResolvedValue({
      isRunning: false,
      processName: "",
    });
    let settings: AppSettings = {
      ...createDefaultSettings(),
      recordingAutoStartMode: "off",
      recordingStoragePath: directory,
    };
    const settingsChangeListeners: Array<(settings: AppSettings) => void> = [];
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => settings,
      onDidChange: (listener: (settings: AppSettings) => void) => {
        settingsChangeListeners.push(listener);

        return vi.fn();
      },
    } as unknown as SettingsStoreService);
    const service = createService();
    const internals = service as unknown as {
      status: ManagedRecorderStatus;
    };
    const startBuffer = vi
      .spyOn(service, "startBuffer")
      .mockResolvedValue(internals.status);
    settings = {
      ...settings,
      recordingAutoStartMode: "rewind",
    };

    expect(settingsChangeListeners).toHaveLength(1);
    settingsChangeListeners[0]!(settings);
    await vi.waitFor(() => {
      expect(pollerMocks.refreshPoeProcessState).toHaveBeenCalled();
    });

    expect(startBuffer).not.toHaveBeenCalled();
    expect(internals.status.gameRunning).toBe(false);
    expect(internals.status.error).not.toBe("Path of Exile 1 is not running");
  });

  it("reuses an active offline-stop request and logs stop failures", async () => {
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const service = createService();
    const internals = service as unknown as {
      offlineStopRequest: Promise<void> | null;
      stopActiveRecordingForMissingGame(): Promise<void>;
      stopActiveRecordingForMissingGameOnce(): Promise<void>;
    };
    const activeRequest = Promise.resolve();
    internals.offlineStopRequest = activeRequest;

    await expect(
      internals.stopActiveRecordingForMissingGame(),
    ).resolves.toBeUndefined();
    expect(internals.offlineStopRequest).toBe(activeRequest);

    internals.offlineStopRequest = null;
    internals.stopActiveRecordingForMissingGameOnce = vi
      .fn()
      .mockRejectedValue(new Error("stop failed"));
    await expect(
      internals.stopActiveRecordingForMissingGame(),
    ).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining(
        "ERROR [managed-recorder] Game-offline recorder stop failed",
      ),
      { error: "stop failed" },
    );
    expect(internals.offlineStopRequest).toBeNull();
  });

  it("clears only active game not-running errors", () => {
    const service = createService();
    const internals = service as unknown as {
      clearGameNotRunningError(): string | null;
      status: ManagedRecorderStatus;
    };
    internals.status = {
      ...service.getStatus(),
      error: "Path of Exile 1 is not running",
    };

    expect(internals.clearGameNotRunningError()).toBeNull();

    internals.status = {
      ...service.getStatus(),
      error: "Manual error",
    };
    expect(internals.clearGameNotRunningError()).toBe("Manual error");

    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => ({
        ...createDefaultSettings(),
        activeGame: "poe2",
        recordingStoragePath: directory,
      }),
    } as unknown as SettingsStoreService);
    const poe2Service = createService();
    const poe2Internals = poe2Service as unknown as {
      clearGameNotRunningError(): string | null;
      status: ManagedRecorderStatus;
    };
    poe2Internals.status = {
      ...poe2Service.getStatus(),
      error: "Path of Exile 2 is not running",
    };

    expect(poe2Internals.clearGameNotRunningError()).toBeNull();
  });

  it("reports startup failures without leaving recorder modes active", async () => {
    const service = createService();
    const internals = service as unknown as {
      initialize(): Promise<void>;
    };
    internals.initialize = vi.fn().mockRejectedValue(new Error("boom"));

    await expect(service.startBuffer()).resolves.toMatchObject({
      bufferActive: false,
      recording: false,
      isStartingRecording: false,
      activeSessionDirectory: null,
      error: "boom",
    });
  });

  it("reports missing noobs after initialization seams succeed", async () => {
    const service = createService();
    const internals = service as unknown as {
      initialize(): Promise<void>;
      noobs: null;
    };
    internals.noobs = null;
    internals.initialize = vi.fn().mockResolvedValue(undefined);

    await expect(service.startBuffer()).resolves.toMatchObject({
      bufferActive: false,
      recording: false,
      error: "noobs module is not installed",
    });
  });

  it("fails replay saves when the buffer is inactive", async () => {
    const service = createService();
    const internals = service as unknown as {
      initialize(): Promise<void>;
      status: ManagedRecorderStatus;
    };
    internals.initialize = vi.fn().mockResolvedValue(undefined);
    internals.status = {
      ...service.getStatus(),
      bufferActive: false,
      recording: false,
    };

    await expect(service.saveReplay(10)).resolves.toEqual({
      ok: false,
      path: null,
      error: "Managed replay buffer is not active",
    });
  });

  it("reuses an in-flight replay save request", async () => {
    const service = createService();
    const savedPath = join(directory, "clip.mp4");
    const result = { ok: true, path: savedPath, error: null };
    let resolveReplay!: (saveResult: typeof result) => void;
    const internals = service as unknown as {
      activeReplaySaveRequest: Promise<unknown> | null;
      runSaveReplay(
        seconds: number,
        kind: "death" | "manual",
      ): Promise<typeof result>;
    };
    internals.runSaveReplay = vi.fn(
      () =>
        new Promise<typeof result>((resolveSave) => {
          resolveReplay = resolveSave;
        }),
    );

    const first = service.saveReplay(10);
    const second = service.saveReplay(12);

    expect(internals.runSaveReplay).toHaveBeenCalledTimes(1);
    expect(internals.runSaveReplay).toHaveBeenCalledWith(10, "death");
    resolveReplay(result);
    await expect(first).resolves.toEqual(result);
    await expect(second).resolves.toEqual(result);
    expect(internals.activeReplaySaveRequest).toBeNull();
  });

  it("does not clear a newer replay save request when a stale request finishes", async () => {
    const service = createService();
    const savedPath = join(directory, "clip.mp4");
    const result = { ok: true, path: savedPath, error: null };
    let resolveReplay!: (saveResult: typeof result) => void;
    const newerRequest = Promise.resolve({
      ok: false,
      path: null,
      error: "newer request",
    });
    const internals = service as unknown as {
      activeReplaySaveRequest: Promise<unknown> | null;
      runSaveReplay(
        seconds: number,
        kind: "death" | "manual",
      ): Promise<typeof result>;
    };
    internals.runSaveReplay = vi.fn(
      () =>
        new Promise<typeof result>((resolveSave) => {
          resolveReplay = resolveSave;
        }),
    );

    const staleRequest = service.saveReplay(10);
    internals.activeReplaySaveRequest = newerRequest;
    resolveReplay(result);

    await expect(staleRequest).resolves.toEqual(result);
    expect(internals.activeReplaySaveRequest).toBe(newerRequest);
    await newerRequest;
  });

  it("saves active replay buffers and restarts status", async () => {
    const savedPath = join(directory, "clip.mp4");
    const service = createService();
    const internals = service as unknown as {
      initialize(): Promise<void>;
      saveBufferedReplay(
        seconds: number,
        options: { kind: "death" | "manual"; restartBufferAfterSave: boolean },
      ): Promise<string>;
      status: ManagedRecorderStatus;
    };
    internals.initialize = vi.fn().mockResolvedValue(undefined);
    internals.saveBufferedReplay = vi.fn().mockResolvedValue(savedPath);
    internals.status = {
      ...service.getStatus(),
      activeGame: "poe2",
      bufferActive: true,
      recording: true,
    };

    await expect(service.saveReplay(12)).resolves.toEqual({
      ok: true,
      path: savedPath,
      error: null,
    });

    expect(internals.saveBufferedReplay).toHaveBeenCalledWith(12, {
      kind: "death",
      restartBufferAfterSave: true,
    });
    expect(service.getStatus()).toMatchObject({
      bufferActive: true,
      recording: true,
      activeGame: "poe2",
      lastRecordingPath: savedPath,
      error: null,
    });
  });

  it("uses the configured game when saving replay buffers without a session game", async () => {
    const savedPath = join(directory, "clip-fallback.mp4");
    const service = createService();
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => ({
        ...createDefaultSettings(),
        activeGame: "poe2",
        recordingStoragePath: directory,
        recordingFps: 60,
        recordingOutputResolution: "1920x1080",
        recordingEncoder: "hardware_h264",
      }),
    } as unknown as SettingsStoreService);
    const internals = service as unknown as {
      initialize(): Promise<void>;
      saveBufferedReplay(
        seconds: number,
        options: { kind: "death" | "manual"; restartBufferAfterSave: boolean },
      ): Promise<string>;
      status: ManagedRecorderStatus;
    };
    internals.initialize = vi.fn().mockResolvedValue(undefined);
    internals.saveBufferedReplay = vi.fn().mockResolvedValue(savedPath);
    internals.status = {
      ...service.getStatus(),
      activeGame: null,
      bufferActive: true,
      recording: true,
    };

    await expect(service.saveReplay(12)).resolves.toEqual({
      ok: true,
      path: savedPath,
      error: null,
    });

    expect(service.getStatus()).toMatchObject({
      activeGame: "poe2",
      bufferActive: true,
      recording: true,
      lastRecordingPath: savedPath,
    });
  });

  it("converts buffered replay recordings and resumes the replay buffer", async () => {
    const savedPath = join(directory, "clip.mp4");
    const service = createService();
    const noobs = createNoobsApi();
    const recordingStartedAt = new Date(Date.now() - 20_000).toISOString();
    const internals = service as unknown as {
      noobs: ReturnType<typeof createNoobsApi>;
      restartReplayBufferAfterSave(
        sessionDirectory: string,
        recordingStartedAt: string | null,
        activeGame: GameId | null,
      ): void;
      saveBufferedReplay(
        seconds: number,
        options: { kind: "death" | "manual"; restartBufferAfterSave: boolean },
      ): Promise<string>;
      status: ManagedRecorderStatus;
      stopReplayConversionRecording(path: string): Promise<void>;
      waitForRecordingFileDetection(
        outputDirectory: string,
        modifiedAfterMs: number,
        waitMs: number,
        ignoredPaths?: Set<string>,
      ): Promise<string | null>;
      waitForReplayConversionStopDelay(): Promise<void>;
      waitForStableRecordingFile(
        path: string,
        deadlineMs: number,
      ): Promise<boolean>;
    };
    internals.noobs = noobs;
    internals.status = {
      ...service.getStatus(),
      activeGame: "poe2",
      activeSessionDirectory: directory,
      recordingStartedAt,
      outputResolution: "1920x1080",
    };
    internals.waitForRecordingFileDetection = vi
      .fn()
      .mockResolvedValue(savedPath);
    internals.waitForReplayConversionStopDelay = vi
      .fn()
      .mockResolvedValue(undefined);
    internals.stopReplayConversionRecording = vi
      .fn()
      .mockResolvedValue(undefined);
    internals.waitForStableRecordingFile = vi.fn().mockResolvedValue(true);
    const restartReplayBufferAfterSave = vi.spyOn(
      internals,
      "restartReplayBufferAfterSave",
    );

    await expect(
      internals.saveBufferedReplay(999, {
        kind: "death",
        restartBufferAfterSave: true,
      }),
    ).resolves.toBe(savedPath);

    expect(noobs.StartRecording).toHaveBeenCalledWith(60);
    expect(noobs.SetRecordingCfg).toHaveBeenCalledTimes(1);
    expect(noobs.SetRecordingCfg).toHaveBeenCalledWith(directory, "mp4");
    expect(noobs.SetRecordingCfg.mock.invocationCallOrder[0]).toBeGreaterThan(
      vi.mocked(internals.stopReplayConversionRecording).mock
        .invocationCallOrder[0] ?? 0,
    );
    expect(internals.waitForRecordingFileDetection).toHaveBeenCalledWith(
      directory,
      expect.any(Number),
      expect.any(Number),
      expect.any(Set),
    );
    expect(internals.stopReplayConversionRecording).toHaveBeenCalledWith(
      savedPath,
    );
    expect(restartReplayBufferAfterSave).toHaveBeenCalledWith(
      directory,
      recordingStartedAt,
      "poe2",
    );
  });

  it("reports replay conversion timeouts and unstable files", async () => {
    const savedPath = join(directory, "unstable.mp4");
    const service = createService();
    const noobs = createNoobsApi();
    const internals = service as unknown as {
      noobs: ReturnType<typeof createNoobsApi>;
      saveBufferedReplay(
        seconds: number,
        options: { kind: "death" | "manual"; restartBufferAfterSave: boolean },
      ): Promise<string>;
      status: ManagedRecorderStatus;
      stopReplayConversionRecording(path: string): Promise<void>;
      waitForRecordingFileDetection(): Promise<string | null>;
      waitForReplayConversionStopDelay(): Promise<void>;
      waitForStableRecordingFile(
        path: string,
        deadlineMs: number,
      ): Promise<boolean>;
    };
    internals.noobs = noobs;
    internals.status = {
      ...service.getStatus(),
      activeSessionDirectory: directory,
      recordingStartedAt: new Date().toISOString(),
      outputResolution: "1920x1080",
    };
    internals.waitForRecordingFileDetection = vi.fn().mockResolvedValue(null);

    await expect(
      internals.saveBufferedReplay(10, {
        kind: "death",
        restartBufferAfterSave: false,
      }),
    ).rejects.toThrow("Managed recorder did not write a recording file");

    internals.waitForRecordingFileDetection = vi
      .fn()
      .mockResolvedValue(savedPath);
    internals.waitForReplayConversionStopDelay = vi
      .fn()
      .mockResolvedValue(undefined);
    internals.stopReplayConversionRecording = vi
      .fn()
      .mockResolvedValue(undefined);
    internals.waitForStableRecordingFile = vi.fn().mockResolvedValue(false);

    await expect(
      internals.saveBufferedReplay(10, {
        kind: "death",
        restartBufferAfterSave: false,
      }),
    ).rejects.toThrow("Managed recorder did not finalize the recording file");
  });

  it("saves buffered replay recordings without restarting the replay buffer", async () => {
    const savedPath = join(directory, "clip-no-restart.mp4");
    const service = createService();
    const noobs = createNoobsApi();
    const internals = service as unknown as {
      noobs: ReturnType<typeof createNoobsApi>;
      restartReplayBufferAfterSave(
        sessionDirectory: string,
        recordingStartedAt: string | null,
        activeGame: GameId | null,
      ): void;
      saveBufferedReplay(
        seconds: number,
        options: { kind: "death" | "manual"; restartBufferAfterSave: boolean },
      ): Promise<string>;
      status: ManagedRecorderStatus;
      stopReplayConversionRecording(path: string): Promise<void>;
      waitForRecordingFileDetection(): Promise<string | null>;
      waitForReplayConversionStopDelay(): Promise<void>;
      waitForStableRecordingFile(
        path: string,
        deadlineMs: number,
      ): Promise<boolean>;
    };
    internals.noobs = noobs;
    internals.status = {
      ...service.getStatus(),
      activeSessionDirectory: directory,
      recordingStartedAt: new Date().toISOString(),
      outputResolution: "1920x1080",
    };
    internals.waitForRecordingFileDetection = vi
      .fn()
      .mockResolvedValue(savedPath);
    internals.waitForReplayConversionStopDelay = vi
      .fn()
      .mockResolvedValue(undefined);
    internals.stopReplayConversionRecording = vi
      .fn()
      .mockResolvedValue(undefined);
    internals.waitForStableRecordingFile = vi.fn().mockResolvedValue(true);
    const restartReplayBufferAfterSave = vi.spyOn(
      internals,
      "restartReplayBufferAfterSave",
    );

    await expect(
      internals.saveBufferedReplay(10, {
        kind: "death",
        restartBufferAfterSave: false,
      }),
    ).resolves.toBe(savedPath);
    expect(restartReplayBufferAfterSave).not.toHaveBeenCalled();
  });

  it("moves manual replay saves after conversion without reconfiguring active output", async () => {
    const activeDirectory = join(directory, "Death Clips");
    const manualDirectory = join(directory, "Manual Replays");
    const savedPath = join(activeDirectory, "manual-replay.mp4");
    const service = createService();
    const noobs = createNoobsApi();
    const internals = service as unknown as {
      noobs: ReturnType<typeof createNoobsApi>;
      saveBufferedReplay(
        seconds: number,
        options: { kind: "death" | "manual"; restartBufferAfterSave: boolean },
      ): Promise<string>;
      status: ManagedRecorderStatus;
      stopReplayConversionRecording(path: string): Promise<void>;
      waitForRecordingFileDetection(): Promise<string | null>;
      waitForReplayConversionStopDelay(): Promise<void>;
      waitForStableRecordingFile(
        path: string,
        deadlineMs: number,
      ): Promise<boolean>;
    };
    mkdirSync(activeDirectory, { recursive: true });
    writeFileSync(savedPath, "video");
    internals.noobs = noobs;
    internals.status = {
      ...service.getStatus(),
      activeSessionDirectory: activeDirectory,
      recordingStartedAt: new Date().toISOString(),
      outputResolution: "1920x1080",
    };
    internals.waitForRecordingFileDetection = vi
      .fn()
      .mockResolvedValue(savedPath);
    internals.waitForReplayConversionStopDelay = vi
      .fn()
      .mockResolvedValue(undefined);
    internals.stopReplayConversionRecording = vi
      .fn()
      .mockResolvedValue(undefined);
    internals.waitForStableRecordingFile = vi.fn().mockResolvedValue(true);

    await expect(
      internals.saveBufferedReplay(10, {
        kind: "manual",
        restartBufferAfterSave: false,
      }),
    ).resolves.toBe(join(manualDirectory, "manual-replay.mp4"));

    expect(noobs.SetRecordingCfg).not.toHaveBeenCalled();
    expect(existsSync(savedPath)).toBe(false);
    expect(existsSync(join(manualDirectory, "manual-replay.mp4"))).toBe(true);
  });

  it("waits for detected and finalized recording files", async () => {
    const savedPath = join(directory, "detected.mp4");
    const service = createService();
    const internals = service as unknown as {
      resolveSavedRecordingPath(
        outputDirectory: string,
        modifiedAfterMs: number,
        ignoredPaths?: Set<string>,
      ): string | null;
      waitForRecordingFileDetection(
        outputDirectory: string,
        modifiedAfterMs: number,
        waitMs: number,
        ignoredPaths?: Set<string>,
      ): Promise<string | null>;
      waitForRecordingFilePoll(): Promise<void>;
      waitForSavedRecording(
        outputDirectory: string,
        modifiedAfterMs: number,
        waitMs?: number,
        ignoredPaths?: Set<string>,
      ): Promise<string | null>;
      waitForStableRecordingFile(
        path: string,
        deadlineMs: number,
      ): Promise<boolean>;
    };
    let lookupCount = 0;
    internals.resolveSavedRecordingPath = vi.fn(() => {
      lookupCount += 1;
      return lookupCount > 1 ? savedPath : null;
    });
    internals.waitForRecordingFilePoll = vi.fn().mockResolvedValue(undefined);

    await expect(
      internals.waitForRecordingFileDetection(directory, 0, 1_000),
    ).resolves.toBe(savedPath);

    internals.resolveSavedRecordingPath = vi.fn(() => savedPath);
    internals.waitForStableRecordingFile = vi.fn().mockResolvedValue(true);
    await expect(
      internals.waitForSavedRecording(directory, 0, 1_000),
    ).resolves.toBe(savedPath);

    internals.waitForStableRecordingFile = vi.fn().mockResolvedValue(false);
    await expect(
      internals.waitForSavedRecording(directory, 0, 1_000),
    ).resolves.toBeNull();
  });

  it("configures capture sources and cleans stale sources defensively", () => {
    const service = createService();
    const noobs = createNoobsApi();
    const internals = service as unknown as {
      captureSourceKey: string | null;
      captureSourceName: string | null;
      configureCaptureSource(): void;
      createDisplaySourceSettings(
        sourceName: string,
        settings: Record<string, unknown>,
        target: unknown,
      ): Record<string, unknown>;
      noobs: ReturnType<typeof createNoobsApi>;
      removeCaptureSource(): void;
    };
    internals.noobs = noobs;

    internals.configureCaptureSource();
    expect(noobs.CreateSource).toHaveBeenCalledWith(
      "Hinekora Capture",
      expect.any(String),
    );
    expect(noobs.SetSourceSettings).toHaveBeenCalledWith(
      "source-1",
      expect.objectContaining({
        capture_cursor: true,
        force_sdr: false,
      }),
    );
    expect(noobs.AddSourceToScene).toHaveBeenCalledWith("source-1");

    noobs.CreateSource.mockClear();
    internals.configureCaptureSource();
    expect(noobs.CreateSource).not.toHaveBeenCalled();

    internals.captureSourceName = "source-1";
    internals.captureSourceKey = "display:old";
    internals.removeCaptureSource();
    expect(noobs.RemoveSourceFromScene).toHaveBeenCalledWith("source-1");
    expect(noobs.DeleteSource).toHaveBeenCalledWith("source-1");
  });

  it("throws when capture source helpers are unavailable", () => {
    const service = createService();
    const internals = service as unknown as {
      configureCaptureSource(): void;
      noobs: Partial<ReturnType<typeof createNoobsApi>>;
    };
    internals.noobs = {
      CreateSource: vi.fn(),
    };

    expect(() => internals.configureCaptureSource()).toThrow(
      "Packaged OBS runtime cannot configure capture sources",
    );
  });

  it("configures window capture source settings", () => {
    const service = createService();
    const noobs = createNoobsApi();
    const internals = service as unknown as {
      createWindowSourceSettings(
        sourceName: string,
        settings: Record<string, unknown>,
        target: unknown,
      ): Record<string, unknown>;
      noobs: ReturnType<typeof createNoobsApi>;
    };
    internals.noobs = noobs;
    (noobs.GetSourceProperties as Mock<() => unknown[]>).mockReturnValue([
      {
        name: "method",
        items: [{ name: "Windows 10 (1903 and up)", value: 2 }],
      },
      {
        name: "window",
        items: [
          {
            name: "[PathOfExileSteam.exe]: Path of Exile 2",
            value: "Path of Exile 2:POEWindowClass:PathOfExileSteam.exe",
          },
        ],
      },
    ]);

    expect(
      internals.createWindowSourceSettings(
        "source-1",
        { existing: true },
        {
          kind: "window",
          id: "window:123:0",
          label: "Path of Exile 2",
        },
      ),
    ).toMatchObject({
      existing: true,
      method: 2,
      window: "Path of Exile 2:POEWindowClass:PathOfExileSteam.exe",
      client_area: true,
      force_sdr: false,
    });
  });

  it("fits active capture sources to the target canvas", () => {
    const service = createService();
    const noobs = createNoobsApi();
    const internals = service as unknown as {
      captureSourceName: string | null;
      captureSourceResolution: { width: number; height: number } | null;
      fitCaptureSourceToCanvas(canvas: { width: number; height: number }): void;
      noobs: ReturnType<typeof createNoobsApi>;
      readCaptureSourceResolution(
        sourceName: string,
      ): { width: number; height: number } | null;
      resolveCaptureTarget(): unknown;
    };
    internals.noobs = noobs;
    internals.captureSourceName = "source-1";
    noobs.GetSourcePos.mockReturnValue({
      x: 0,
      y: 0,
      width: 2560,
      height: 1440,
    });

    internals.fitCaptureSourceToCanvas({ width: 1920, height: 1080 });

    expect(noobs.SetSourcePos).toHaveBeenCalledWith(
      "source-1",
      expect.objectContaining({ scaleX: 0.75, scaleY: 0.75 }),
    );

    noobs.SetSourcePos.mockClear();
    internals.captureSourceResolution = { width: 1280, height: 720 };
    internals.readCaptureSourceResolution = vi.fn(() => null);
    internals.fitCaptureSourceToCanvas({ width: 1920, height: 1080 });
    expect(noobs.SetSourcePos).toHaveBeenCalledWith(
      "source-1",
      expect.objectContaining({ scaleX: 1.5, scaleY: 1.5 }),
    );

    noobs.SetSourcePos.mockClear();
    internals.captureSourceResolution = null;
    internals.resolveCaptureTarget = vi.fn(() => ({
      kind: "window",
      id: "window:missing:0",
      label: "Missing window",
    }));
    internals.fitCaptureSourceToCanvas({ width: 1920, height: 1080 });
    expect(noobs.SetSourcePos).toHaveBeenCalledWith(
      "source-1",
      expect.objectContaining({ scaleX: 1, scaleY: 1 }),
    );
  });

  it("configures packaged OBS process environment", () => {
    const runtimePath = join(directory, "runtime");
    const binPath = join(runtimePath, "bin");
    mkdirSync(binPath, { recursive: true });
    writeFileSync(join(binPath, "obs-ffmpeg-mux.exe"), "mux");
    const service = createService();
    const internals = service as unknown as {
      configureNoobsProcessEnvironment(runtimePath: string): void;
    };
    const previousPath = process.env.Path;
    const previousUpperPath = process.env.PATH;
    const previousMux = process.env.FFMPEG_MUX;

    try {
      process.env.Path = "C:\\Windows";
      process.env.PATH = "C:\\Windows";
      internals.configureNoobsProcessEnvironment(runtimePath);

      expect(process.env.Path?.toLowerCase()).toContain(binPath.toLowerCase());
      expect(process.env.PATH?.toLowerCase()).toContain(binPath.toLowerCase());
      expect(process.env.FFMPEG_MUX).toBe(join(binPath, "obs-ffmpeg-mux.exe"));
    } finally {
      process.env.Path = previousPath;
      process.env.PATH = previousUpperPath;
      if (previousMux === undefined) {
        delete process.env.FFMPEG_MUX;
      } else {
        process.env.FFMPEG_MUX = previousMux;
      }
    }
  });

  it("ignores noobs runtime environment overrides in packaged builds", () => {
    const runtimePath = join(directory, "env-runtime");
    mkdirSync(runtimePath, { recursive: true });
    process.env.HINEKORA_NOOBS_PATH = runtimePath;
    electronMocks.isPackaged = true;
    const service = new ManagedRecorderService("win32") as unknown as {
      resolveNoobsRuntimePath(): string | null;
    };

    expect(service.resolveNoobsRuntimePath()).not.toBe(resolve(runtimePath));
  });

  it("resolves replay output directories and packaged noobs resources", () => {
    const resourcesPath = join(directory, "resources");
    const resourcesRuntimePath = join(
      resourcesPath,
      "node_modules",
      "noobs",
      "dist",
    );
    const unpackedRuntimePath = join(
      resourcesPath,
      "app.asar.unpacked",
      "node_modules",
      "noobs",
      "dist",
    );
    mkdirSync(resourcesRuntimePath, { recursive: true });
    mkdirSync(unpackedRuntimePath, { recursive: true });
    const originalResourcesPath = process.resourcesPath;
    const service = createService() as unknown as {
      resolveNoobsRuntimePath(): string | null;
      resolveOutputDirectoryForReplayKind(kind: "death" | "manual"): string;
    };

    try {
      Object.defineProperty(process, "resourcesPath", {
        configurable: true,
        value: resourcesPath,
      });

      expect(service.resolveOutputDirectoryForReplayKind("death")).toBe(
        join(directory, "Death Clips"),
      );
      expect(service.resolveOutputDirectoryForReplayKind("manual")).toBe(
        join(directory, "Manual Replays"),
      );
      electronMocks.isPackaged = true;
      expect(service.resolveNoobsRuntimePath()).toBe(unpackedRuntimePath);
      Object.defineProperty(process, "resourcesPath", {
        configurable: true,
        value: undefined,
      });
      electronMocks.isPackaged = false;
      expect(service.resolveNoobsRuntimePath()).toContain(
        join("node_modules", "noobs", "dist"),
      );
    } finally {
      Object.defineProperty(process, "resourcesPath", {
        configurable: true,
        value: originalResourcesPath,
      });
    }
  });

  it("returns null when no OBS runtime candidate exists", async () => {
    vi.resetModules();
    vi.doMock("node:fs", async (importOriginal) => {
      const actual = await importOriginal<typeof import("node:fs")>();

      return {
        ...actual,
        existsSync: () => false,
      };
    });

    try {
      const { ManagedRecorderService: MockedManagedRecorderService } =
        await import("../ManagedRecorder.service");
      const service = Object.create(MockedManagedRecorderService.prototype) as {
        resolveNoobsRuntimePath(): string | null;
      };

      expect(service.resolveNoobsRuntimePath()).toBeNull();
    } finally {
      vi.doUnmock("node:fs");
      vi.resetModules();
    }
  });

  it("classifies noobs runtime paths", () => {
    expect(isAsarVirtualPath("C:\\app\\resources\\app.asar\\dist")).toBe(true);
    expect(
      isAsarVirtualPath("C:\\app\\resources\\app.asar.unpacked\\dist"),
    ).toBe(false);
    expect(
      describeNoobsRuntimeLocation(
        "C:\\app\\resources\\app.asar.unpacked\\node_modules\\noobs\\dist",
      ),
    ).toBe("asar-unpacked");
    expect(
      describeNoobsRuntimeLocation(
        "C:\\app\\resources\\app.asar\\node_modules\\noobs\\dist",
      ),
    ).toBe("asar-virtual");
    expect(
      describeNoobsRuntimeLocation("C:\\repo\\node_modules\\noobs\\dist"),
    ).toBe("node-modules");
    expect(describeNoobsRuntimeLocation("C:\\runtime")).toBe("custom");
  });

  it("initializes the packaged runtime through existing seams", async () => {
    const runtimePath = join(directory, "runtime");
    mkdirSync(join(runtimePath, "bin"), { recursive: true });

    const missingRuntime = createService() as unknown as {
      initialize(): Promise<void>;
      resolveNoobsRuntimePath(): string | null;
    };
    missingRuntime.resolveNoobsRuntimePath = vi.fn(() => null);
    await expect(missingRuntime.initialize()).rejects.toThrow(
      "Packaged OBS runtime is missing",
    );

    noobsMocks.loadNoobsApi.mockResolvedValueOnce(null);
    const missingNoobs = new ManagedRecorderService("win32") as unknown as {
      configureNoobsProcessEnvironment(runtimePath: string): void;
      configureCaptureSource(): void;
      initialize(): Promise<void>;
      noobs: ReturnType<typeof createNoobsApi> | null;
      resolveNoobsRuntimePath(): string | null;
      status: ManagedRecorderStatus;
    };
    missingNoobs.resolveNoobsRuntimePath = vi.fn(() => runtimePath);
    missingNoobs.configureNoobsProcessEnvironment = vi.fn();
    missingNoobs.configureCaptureSource = vi.fn();
    missingNoobs.noobs = null;
    missingNoobs.status = {
      ...createService().getStatus(),
      initialized: true,
    };
    await expect(missingNoobs.initialize()).rejects.toThrow(
      "noobs module is not installed",
    );

    const noobs = createNoobsApi();
    noobsMocks.loadNoobsApi.mockResolvedValueOnce(noobs);
    const initialized = new ManagedRecorderService("win32") as unknown as {
      configureNoobsProcessEnvironment(runtimePath: string): void;
      configureCaptureSource(): void;
      getStatus(): ManagedRecorderStatus;
      initialize(): Promise<void>;
      noobs: ReturnType<typeof createNoobsApi> | null;
      resolveNoobsRuntimePath(): string | null;
      status: ManagedRecorderStatus;
    };
    initialized.resolveNoobsRuntimePath = vi.fn(() => runtimePath);
    initialized.configureNoobsProcessEnvironment = vi.fn();
    initialized.configureCaptureSource = vi.fn();
    initialized.noobs = null;
    initialized.status = {
      ...createService().getStatus(),
      initialized: true,
    };

    await initialized.initialize();

    expect(noobsMocks.loadNoobsApi).toHaveBeenCalledWith(
      noobsMocks.importNoobsModule,
      "win32",
    );
    expect(initialized.configureNoobsProcessEnvironment).toHaveBeenCalledWith(
      runtimePath,
    );
    expect(initialized.configureCaptureSource).toHaveBeenCalled();
    expect(initialized.getStatus()).toMatchObject({
      available: true,
      initialized: true,
      runtimePath,
      outputDirectory: directory,
      error: null,
    });
  });

  it("initializes noobs runtime, logging, and buffering on first initialization", async () => {
    const runtimePath = join(directory, "runtime");
    const previousPath = process.env.Path;
    const previousUpperPath = process.env.PATH;
    const previousMux = process.env.FFMPEG_MUX;
    mkdirSync(runtimePath, { recursive: true });
    process.env.HINEKORA_NOOBS_PATH = runtimePath;
    const noobs = createNoobsApi();
    noobsMocks.loadNoobsApi.mockResolvedValue(noobs);
    const service = createService();
    const internals = service as unknown as {
      initialize(): Promise<void>;
    };

    try {
      await internals.initialize();

      expect(noobs.Init).toHaveBeenCalledWith(
        runtimePath,
        join(directory, "managed-recorder-logs"),
        expect.any(Function),
      );
      expect(noobs.SetBuffering).toHaveBeenCalledExactlyOnceWith(
        true,
        90,
        1024,
      );
      expect(noobs.CreateSource).toHaveBeenCalled();
      expect(service.getStatus()).toMatchObject({
        available: true,
        initialized: true,
        runtimePath,
        outputDirectory: directory,
        error: null,
      });

      noobs.Init.mockClear();
      await internals.initialize();
      expect(noobs.Init).not.toHaveBeenCalled();
      expect(noobs.SetBuffering).toHaveBeenCalledExactlyOnceWith(
        true,
        90,
        1024,
      );
    } finally {
      process.env.Path = previousPath;
      process.env.PATH = previousUpperPath;
      if (previousMux === undefined) {
        delete process.env.FFMPEG_MUX;
      } else {
        process.env.FFMPEG_MUX = previousMux;
      }
    }
  });

  it("keeps noobs runtime initialization defensive and restores cwd", () => {
    const service = createService();
    const noobs = createNoobsApi();
    const runtimePath = join(directory, "runtime");
    const logPath = join(directory, "logs");
    const previousCwd = process.cwd();
    const internals = service as unknown as {
      handleSignal(signal: unknown): void;
      initializeNoobsRuntime(runtimePath: string, logPath: string): void;
      noobs: ReturnType<typeof createNoobsApi> | null;
    };
    const handleSignal = vi
      .spyOn(internals, "handleSignal")
      .mockImplementation(() => undefined);

    internals.noobs = null;
    expect(() =>
      internals.initializeNoobsRuntime(runtimePath, logPath),
    ).toThrow("noobs module is not installed");

    internals.noobs = noobs;
    internals.initializeNoobsRuntime(runtimePath, logPath);

    expect(noobs.Init).toHaveBeenCalledWith(
      runtimePath,
      logPath,
      expect.any(Function),
    );
    const signalHandler = noobs.Init.mock.calls[0]?.[2] as
      | ((signal: unknown) => void)
      | undefined;
    signalHandler?.({ type: "output", id: "start", code: 0 });
    expect(handleSignal).toHaveBeenCalledWith({
      type: "output",
      id: "start",
      code: 0,
    });
    expect(process.cwd()).toBe(previousCwd);
  });

  it("resolves recording-stop waits from timeout or signal callbacks", async () => {
    vi.useFakeTimers();
    const service = createService();
    const internals = service as unknown as {
      recordingStopWaiter: (() => void) | null;
      waitForRecordingStop(): Promise<void>;
    };

    const signaled = internals.waitForRecordingStop();
    internals.recordingStopWaiter?.();
    await expect(signaled).resolves.toBeUndefined();

    const timedOut = internals.waitForRecordingStop();
    vi.advanceTimersByTime(5_000);
    await expect(timedOut).resolves.toBeUndefined();

    const doubleSignal = createService();
    const doubleInternals = doubleSignal as unknown as {
      recordingStopWaiter: (() => void) | null;
      waitForRecordingStop(): Promise<void>;
    };
    const doublePromise = doubleInternals.waitForRecordingStop();
    const waiter = doubleInternals.recordingStopWaiter;
    waiter?.();
    waiter?.();
    await expect(doublePromise).resolves.toBeUndefined();
  });

  it("waits for replay conversion and file polling timers", async () => {
    vi.useFakeTimers();
    const service = createService();
    const internals = service as unknown as {
      waitForRecordingFilePoll(): Promise<void>;
      waitForReplayConversionStopDelay(): Promise<void>;
    };

    const conversionDelay = internals.waitForReplayConversionStopDelay();
    await vi.runOnlyPendingTimersAsync();
    await expect(conversionDelay).resolves.toBeUndefined();

    const filePoll = internals.waitForRecordingFilePoll();
    await vi.runOnlyPendingTimersAsync();
    await expect(filePoll).resolves.toBeUndefined();
  });

  it("waits for stable files and times out when files never appear", async () => {
    const service = createService();
    const internals = service as unknown as {
      readRecordingFileSnapshot(path: string): {
        size: number;
        mtimeMs: number;
      } | null;
      resolveSavedRecordingPath(
        outputDirectory: string,
        modifiedAfterMs: number,
        ignoredPaths?: Set<string>,
      ): string | null;
      waitForRecordingFileDetection(
        outputDirectory: string,
        modifiedAfterMs: number,
        waitMs: number,
      ): Promise<string | null>;
      waitForRecordingFilePoll(): Promise<void>;
      waitForSavedRecording(
        outputDirectory: string,
        modifiedAfterMs: number,
        waitMs?: number,
      ): Promise<string | null>;
      waitForStableRecordingFile(
        path: string,
        deadlineMs: number,
      ): Promise<boolean>;
    };
    let now = 0;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    internals.waitForRecordingFilePoll = vi.fn(async () => {
      now += 500;
    });
    const stableSnapshot = { size: 100, mtimeMs: 1_000 };
    const snapshots = [
      null,
      stableSnapshot,
      stableSnapshot,
      stableSnapshot,
      stableSnapshot,
    ];
    internals.readRecordingFileSnapshot = vi.fn(
      () => snapshots.shift() ?? stableSnapshot,
    );

    await expect(
      internals.waitForStableRecordingFile("clip.mp4", 3_000),
    ).resolves.toBe(true);

    now = 0;
    internals.resolveSavedRecordingPath = vi.fn(() => null);
    await expect(
      internals.waitForRecordingFileDetection(directory, 0, 1_000),
    ).resolves.toBeNull();

    now = 0;
    await expect(
      internals.waitForSavedRecording(directory, 0, 1_000),
    ).resolves.toBeNull();
  });

  it("stops replay conversion recordings only when noobs is active", async () => {
    const service = createService();
    const noobs = createNoobsApi();
    const internals = service as unknown as {
      noobs: ReturnType<typeof createNoobsApi> | null;
      stopReplayConversionRecording(path: string): Promise<void>;
      waitForRecordingStop(): Promise<void>;
    };

    internals.noobs = null;
    await expect(
      internals.stopReplayConversionRecording("missing.mp4"),
    ).resolves.toBeUndefined();

    internals.noobs = noobs;
    internals.waitForRecordingStop = vi.fn().mockResolvedValue(undefined);
    await internals.stopReplayConversionRecording("clip.mp4");
    expect(noobs.StopRecording).toHaveBeenCalled();
  });

  it("returns early for inactive stops and reports start/stop failures", async () => {
    const service = createService();
    await expect(service.stopBuffer()).resolves.toMatchObject({
      bufferActive: false,
    });

    const startFailure = createService();
    const startInternals = startFailure as unknown as {
      initialize(): Promise<void>;
      noobs: null;
    };
    startInternals.initialize = vi.fn().mockResolvedValue(undefined);
    startInternals.noobs = null;
    await expect(startFailure.startRunRecording()).resolves.toMatchObject({
      recording: false,
      runRecordingActive: false,
      error: "noobs module is not installed",
    });

    const stopFailure = createService();
    const noobs = createNoobsApi();
    const stopInternals = stopFailure as unknown as {
      noobs: ReturnType<typeof createNoobsApi>;
      status: ManagedRecorderStatus;
      waitForRecordingStop(): Promise<void>;
    };
    stopInternals.noobs = noobs;
    stopInternals.status = {
      ...stopFailure.getStatus(),
      activeSessionDirectory: directory,
      initialized: true,
      recording: true,
      runRecordingActive: true,
      runRecordingSession: createRunRecordingSession({
        startedAt: new Date().toISOString(),
      }),
    };
    stopInternals.waitForRecordingStop = vi
      .fn()
      .mockRejectedValue(new Error("stop failed"));

    await expect(stopFailure.stopRunRecording()).resolves.toMatchObject({
      isStoppingRecording: false,
      recording: true,
      runRecordingActive: true,
      error: "stop failed",
    });
  });

  it("rejects buffered replay saves when no managed session is active", async () => {
    const service = createService();
    const internals = service as unknown as {
      saveBufferedReplay(
        seconds: number,
        options: { kind: "death" | "manual"; restartBufferAfterSave: boolean },
      ): Promise<string>;
    };

    await expect(
      internals.saveBufferedReplay(10, {
        kind: "death",
        restartBufferAfterSave: false,
      }),
    ).rejects.toThrow("Managed recorder session is not active");
  });

  it("falls back when optional recorder helpers fail or are unavailable", () => {
    const service = createService();
    const internals = service as unknown as {
      listAvailableVideoEncoders(): string[];
      noobs: {
        GetSourceProperties?: (sourceName: string) => unknown;
        ListVideoEncoders?: () => string[];
      };
      readSourceProperties(sourceName: string): unknown[];
      resolveReplaySaveWaitMs(requestedSeconds: number): number;
      status: ManagedRecorderStatus;
    };
    internals.noobs = {
      GetSourceProperties: () => {
        throw new Error("properties unavailable");
      },
      ListVideoEncoders: () => {
        throw new Error("encoders unavailable");
      },
    };

    expect(internals.listAvailableVideoEncoders()).toEqual([]);
    expect(internals.readSourceProperties("source-1")).toEqual([]);

    internals.noobs = {};
    expect(internals.listAvailableVideoEncoders()).toEqual([]);
    expect(internals.readSourceProperties("source-1")).toEqual([]);

    internals.status = {
      ...service.getStatus(),
      outputResolution: "1920x1080",
    };
    expect(internals.resolveReplaySaveWaitMs(15)).toBeGreaterThan(0);
  });

  it("configures noobs process environment from PATH fallbacks", () => {
    const service = createService();
    const runtimePath = join(directory, "runtime");
    const runtimeBinPath = join(runtimePath, "bin");
    const muxPath = join(runtimeBinPath, "obs-ffmpeg-mux.exe");
    const previousPath = process.env.Path;
    const previousUpperPath = process.env.PATH;
    const previousMux = process.env.FFMPEG_MUX;
    const internals = service as unknown as {
      configureNoobsProcessEnvironment(runtimePath: string): void;
    };

    try {
      mkdirSync(runtimeBinPath, { recursive: true });
      writeFileSync(muxPath, "");

      delete process.env.Path;
      process.env.PATH = `C:/Windows/System32`;
      internals.configureNoobsProcessEnvironment(runtimePath);
      const updatedPath = String(
        (process.env as Record<string, string | undefined>).Path ?? "",
      );
      expect(updatedPath.split(";")).toContain(runtimeBinPath);

      delete process.env.Path;
      delete process.env.PATH;
      internals.configureNoobsProcessEnvironment(runtimePath);
      expect(process.env.Path).toBe(runtimeBinPath);
      expect(process.env.FFMPEG_MUX).toBe(muxPath);
    } finally {
      if (previousPath === undefined) {
        delete process.env.Path;
      } else {
        process.env.Path = previousPath;
      }
      if (previousUpperPath === undefined) {
        delete process.env.PATH;
      } else {
        process.env.PATH = previousUpperPath;
      }
      if (previousMux === undefined) {
        delete process.env.FFMPEG_MUX;
      } else {
        process.env.FFMPEG_MUX = previousMux;
      }
    }
  });

  it("registers IPC handlers for recorder controls", async () => {
    const { handlers } = mockIpcMainHandlers();
    const service = new ManagedRecorderService("win32");
    const status = { ...service.getStatus(), initialized: true };
    const startBuffer = vi
      .spyOn(service, "startBuffer")
      .mockResolvedValue(status);
    const setCaptureMode = vi.spyOn(service, "setCaptureMode");
    const stopBuffer = vi
      .spyOn(service, "stopBuffer")
      .mockResolvedValue(status);
    const startRunRecording = vi
      .spyOn(service, "startRunRecording")
      .mockResolvedValue(status);
    const stopRunRecording = vi
      .spyOn(service, "stopRunRecording")
      .mockResolvedValue(status);
    const listAudioDevices = vi
      .spyOn(service, "listAudioDevices")
      .mockResolvedValue({
        input: [],
        output: [],
      });

    expect(
      await handlers.get(ManagedRecorderChannel.GetStatus)?.({}),
    ).toMatchObject({
      outputDirectory: directory,
    });
    const recorderOverlayContents = { id: 22 };
    registerIpcWindowRole(recorderOverlayContents, WindowName.RecorderOverlay);
    const recorderOverlayEvent = { sender: recorderOverlayContents };
    for (const channel of [
      ManagedRecorderChannel.GetStatus,
      ManagedRecorderChannel.StartBuffer,
      ManagedRecorderChannel.StopBuffer,
      ManagedRecorderChannel.StartRunRecording,
      ManagedRecorderChannel.StopRunRecording,
    ]) {
      const result = await handlers.get(channel)?.(recorderOverlayEvent);
      expect(result).toMatchObject({
        activeSessionDirectory: null,
        lastRecordingPath: null,
        outputDirectory: null,
        runtimePath: null,
      });
    }
    expect(
      await handlers.get(ManagedRecorderChannel.GetCaptureMode)?.({}),
    ).toBe("rewind");
    expect(
      await handlers.get(ManagedRecorderChannel.GetRecordingStorageEstimates)?.(
        {},
        {
          configurations: [
            {
              durationMinutes: 60,
              encoder: "hardware_h265",
              fps: 60,
              key: "planner",
              quality: "moderate",
              resolution: "1920x1080",
            },
          ],
        },
      ),
    ).toMatchObject({
      configurations: [
        {
          key: "planner",
          requestedEncoder: "hardware_h265",
          rows: [
            expect.objectContaining({
              estimates: [expect.objectContaining({ durationMinutes: 60 })],
              resolution: "1920x1080",
            }),
          ],
        },
      ],
    });
    expect(
      await handlers.get(ManagedRecorderChannel.GetRecordingStorageEstimates)?.(
        {},
        {
          configurations: [
            {
              encoder: "hardware_h265",
              fps: 120,
              key: "planner",
              quality: "moderate",
            },
          ],
        },
      ),
    ).toMatchObject({ ok: false });
    expect(
      await handlers.get(ManagedRecorderChannel.GetRecordingStorageEstimates)?.(
        {},
        {
          configurations: [
            {
              durationMinutes: 60,
              encoder: "hardware_h265",
              fps: 60,
              key: "planner",
              quality: "moderate",
              resolution: "native",
            },
          ],
        },
      ),
    ).toMatchObject({ ok: false });
    expect(
      await handlers.get(ManagedRecorderChannel.GetRecordingStorageEstimates)?.(
        {},
        {
          configurations: [
            {
              durationMinutes: 1_441,
              encoder: "hardware_h265",
              fps: 60,
              key: "planner",
              quality: "moderate",
              resolution: "1920x1080",
            },
          ],
        },
      ),
    ).toMatchObject({ ok: false });
    await expect(
      handlers.get(ManagedRecorderChannel.ListAudioDevices)?.({}),
    ).resolves.toEqual({
      input: [],
      output: [],
    });
    await expect(
      handlers.get(ManagedRecorderChannel.ListAudioDevices)?.({}, true),
    ).resolves.toEqual({
      input: [],
      output: [],
    });
    expect(
      handlers.get(ManagedRecorderChannel.ListAudioDevices)?.({}, "bad"),
    ).toEqual({
      ok: false,
      error: "forceRefresh must be a boolean",
    });
    expect(
      await handlers.get(ManagedRecorderChannel.SetCaptureMode)?.(
        {},
        "session",
      ),
    ).toBe("session");
    await handlers.get(ManagedRecorderChannel.StartBuffer)?.({});
    await handlers.get(ManagedRecorderChannel.StopBuffer)?.({});
    await handlers.get(ManagedRecorderChannel.StartRunRecording)?.({});
    await handlers.get(ManagedRecorderChannel.StopRunRecording)?.({});

    expect(setCaptureMode).toHaveBeenCalledWith("session");
    expect(startBuffer).toHaveBeenCalled();
    expect(stopBuffer).toHaveBeenCalled();
    expect(startRunRecording).toHaveBeenCalled();
    expect(stopRunRecording).toHaveBeenCalled();
    expect(listAudioDevices).toHaveBeenNthCalledWith(1, {});
    expect(listAudioDevices).toHaveBeenNthCalledWith(2, {
      forceRefresh: true,
    });
    expect(
      await handlers.get(ManagedRecorderChannel.SetCaptureMode)?.({}, "bad"),
    ).toEqual({
      ok: false,
      error: "captureMode must be session or rewind",
    });
  });

  it("resolves recorder geometry and file helper edge cases", () => {
    const service = createService();
    const emptyFile = join(directory, "empty.mp4");
    writeFileSync(emptyFile, "");
    const internals = service as unknown as {
      readCaptureSourceResolution(sourceName: string): unknown;
      readRecordingFileSnapshot(path: string): unknown;
      noobs: {
        GetSourcePos(sourceName: string): unknown;
      };
    };

    expect(internals.readRecordingFileSnapshot(emptyFile)).toBeNull();

    internals.noobs = { GetSourcePos: () => ({ width: 640.4, height: 360.2 }) };
    expect(internals.readCaptureSourceResolution("source-1")).toEqual({
      width: 640,
      height: 360,
    });
    internals.noobs = { GetSourcePos: () => ({ width: 0, height: 360 }) };
    expect(internals.readCaptureSourceResolution("source-1")).toBeNull();
  });

  it("covers capture source and canvas fitting fallbacks", () => {
    const service = createService();
    const noobs = createNoobsApi();
    const internals = service as unknown as {
      captureSourceName: string | null;
      captureSourceResolution: { width: number; height: number } | null;
      configureCaptureSource(): void;
      createWindowSourceSettings(
        sourceName: string,
        settings: Record<string, unknown>,
        target: {
          kind: "window";
          id: string;
          label: string;
        },
      ): Record<string, unknown>;
      fitCaptureSourceToCanvas(canvas: { width: number; height: number }): void;
      noobs: ReturnType<typeof createNoobsApi>;
      readCaptureSourceResolution(sourceName: string): unknown;
      resolveCaptureTarget(): {
        kind: "display";
        id: string;
        label: string;
      };
      status: ManagedRecorderStatus;
    };
    internals.noobs = noobs;
    noobs.GetSourceProperties.mockReturnValue([
      {
        name: "window",
        items: [{ name: "Path of Exile", value: "window:poe:live" }],
      },
    ]);
    noobs.GetSourcePos.mockReturnValue({ x: 0, y: 0, width: 0, height: 0 });
    vi.spyOn(CaptureProfilesService, "getInstance").mockReturnValue({
      list: () => [
        {
          ...createDefaultCaptureProfile({ name: "Window", game: "poe1" }),
          captureTarget: {
            kind: "window",
            id: "window:poe:1",
            label: "Path of Exile",
          },
        },
      ],
    } as unknown as CaptureProfilesService);

    internals.configureCaptureSource();
    expect(noobs.CreateSource).toHaveBeenCalledWith(
      "Hinekora Capture",
      "window_capture",
    );
    expect(internals.captureSourceResolution).toBeNull();

    expect(
      internals.createWindowSourceSettings(
        "source-1",
        { method: 7 },
        { kind: "window", id: "window:poe:1", label: "Path of Exile" },
      ),
    ).toMatchObject({ method: 7, window: "window:poe:live" });
    expect(
      internals.createWindowSourceSettings(
        "source-1",
        {},
        { kind: "window", id: "window:poe:1", label: "Path of Exile" },
      ),
    ).toMatchObject({ method: 0, window: "window:poe:live" });

    noobs.GetSourceProperties.mockReturnValueOnce([
      { name: "window", items: [] },
    ]);
    expect(() =>
      internals.createWindowSourceSettings(
        "source-1",
        {},
        { kind: "window", id: "window:poe:1", label: "Path of Exile" },
      ),
    ).toThrow("Selected capture window is not available yet");

    internals.captureSourceName = "source-1";
    internals.captureSourceResolution = { width: 1280, height: 720 };
    internals.readCaptureSourceResolution = vi.fn(() => null);
    internals.fitCaptureSourceToCanvas({ width: 1920, height: 1080 });
    expect(noobs.SetSourcePos).toHaveBeenLastCalledWith(
      "source-1",
      expect.objectContaining({ scaleX: 1.5, scaleY: 1.5 }),
    );

    internals.captureSourceResolution = null;
    internals.resolveCaptureTarget = vi.fn(() => ({
      kind: "display" as const,
      id: "primary",
      label: "Primary",
    }));
    internals.fitCaptureSourceToCanvas({ width: 1920, height: 1080 });
    expect(noobs.SetSourcePos).toHaveBeenLastCalledWith(
      "source-1",
      expect.objectContaining({ scaleX: 1, scaleY: 1 }),
    );
  });

  it("resolves capture target from the persisted selected profile when it matches the active game", () => {
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => ({
        ...createDefaultSettings(),
        activeGame: "poe2",
        selectedCaptureProfileId: "profile-2",
      }),
    } as unknown as SettingsStoreService);
    vi.spyOn(CaptureProfilesService, "getInstance").mockReturnValue({
      list: () => [
        {
          ...createDefaultCaptureProfile({ name: "PoE 1", game: "poe1" }),
          id: "profile-1",
          captureTarget: {
            kind: "display",
            id: "display-1",
            label: "Display 1",
          },
        },
        {
          ...createDefaultCaptureProfile({ name: "PoE 2", game: "poe2" }),
          id: "profile-2",
          captureTarget: {
            kind: "window",
            id: "window:poe2:1",
            label: "Path of Exile 2",
            game: "poe2",
          },
        },
      ],
    } as unknown as CaptureProfilesService);
    const service = createService();
    const internals = service as unknown as {
      resolveCaptureTarget(): unknown;
    };

    expect(internals.resolveCaptureTarget()).toEqual({
      kind: "window",
      id: "window:poe2:1",
      label: "Path of Exile 2",
      game: "poe2",
    });
  });

  it("uses the persisted selected profile even when active game is stale", () => {
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => ({
        ...createDefaultSettings(),
        activeGame: "poe1",
        selectedCaptureProfileId: "profile-2",
      }),
    } as unknown as SettingsStoreService);
    vi.spyOn(CaptureProfilesService, "getInstance").mockReturnValue({
      list: () => [
        {
          ...createDefaultCaptureProfile({ name: "PoE 1", game: "poe1" }),
          id: "profile-1",
          captureTarget: {
            kind: "display",
            id: "display-1",
            label: "Display 1",
          },
        },
        {
          ...createDefaultCaptureProfile({ name: "PoE 2", game: "poe2" }),
          id: "profile-2",
          captureTarget: {
            kind: "window",
            id: "window:poe2:1",
            label: "Path of Exile 2",
            game: "poe2",
          },
        },
      ],
    } as unknown as CaptureProfilesService);
    const service = createService();
    const internals = service as unknown as {
      resolveCaptureTarget(): unknown;
    };

    expect(internals.resolveCaptureTarget()).toEqual({
      kind: "window",
      id: "window:poe2:1",
      label: "Path of Exile 2",
      game: "poe2",
    });
  });

  it("uses the primary display when the active game has no selected or matching profile", () => {
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => ({
        ...createDefaultSettings(),
        activeGame: "poe2",
        selectedCaptureProfileId: null,
      }),
    } as unknown as SettingsStoreService);
    vi.spyOn(CaptureProfilesService, "getInstance").mockReturnValue({
      list: () => [
        {
          ...createDefaultCaptureProfile({ name: "PoE 1", game: "poe1" }),
          id: "profile-1",
          captureTarget: {
            kind: "window",
            id: "window:poe1:1",
            label: "Path of Exile",
            game: "poe1",
          },
        },
      ],
    } as unknown as CaptureProfilesService);
    const service = createService();
    const internals = service as unknown as {
      resolveCaptureTarget(): unknown;
    };

    expect(internals.resolveCaptureTarget()).toEqual({
      kind: "display",
      id: "primary",
      label: "Primary display",
    });
  });

  it("ignores active-game profile window targets that point at another game", () => {
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => ({
        ...createDefaultSettings(),
        activeGame: "poe1",
        selectedCaptureProfileId: "profile-1",
      }),
    } as unknown as SettingsStoreService);
    vi.spyOn(CaptureProfilesService, "getInstance").mockReturnValue({
      list: () => [
        {
          ...createDefaultCaptureProfile({ name: "PoE 1", game: "poe1" }),
          id: "profile-1",
          captureTarget: {
            kind: "window",
            id: "window:poe2:1",
            label: "Path of Exile 2",
            game: "poe2",
          },
        },
      ],
    } as unknown as CaptureProfilesService);
    const service = createService();
    const internals = service as unknown as {
      resolveCaptureTarget(): unknown;
    };

    expect(internals.resolveCaptureTarget()).toEqual({
      kind: "display",
      id: "primary",
      label: "Primary display",
    });
  });

  it("does not start recording when the selected window is unavailable", async () => {
    vi.spyOn(SettingsStoreService, "getInstance").mockReturnValue({
      get: () => ({
        ...createDefaultSettings(),
        activeGame: "poe1",
        recordingStoragePath: directory,
        selectedCaptureProfileId: "profile-1",
      }),
    } as unknown as SettingsStoreService);
    vi.spyOn(CaptureProfilesService, "getInstance").mockReturnValue({
      list: () => [
        {
          ...createDefaultCaptureProfile({ name: "PoE 1", game: "poe1" }),
          id: "profile-1",
          captureTarget: {
            kind: "window",
            id: "window:poe:missing",
            label: "Path of Exile",
            game: "poe1",
          },
        },
      ],
    } as unknown as CaptureProfilesService);
    const service = createService();
    const noobs = createNoobsApi();
    const internals = service as unknown as {
      ensureNoobsRuntimeInitialized(): Promise<string>;
      noobs: ReturnType<typeof createNoobsApi>;
    };
    internals.noobs = noobs;
    internals.ensureNoobsRuntimeInitialized = vi
      .fn()
      .mockResolvedValue(join(directory, "runtime"));
    noobs.GetSourceProperties.mockReturnValue([{ name: "window", items: [] }]);

    await expect(service.startBuffer()).resolves.toMatchObject({
      error: "Selected capture window is not available yet",
      recording: false,
    });
    expect(noobs.SetSourceSettings).not.toHaveBeenCalled();
    expect(noobs.StartBuffer).not.toHaveBeenCalled();
    expect(noobs.DeleteSource).toHaveBeenCalledWith("source-1");
  });

  it("returns null when recording file metadata cannot be read", async () => {
    vi.resetModules();
    vi.doMock("node:fs", async (importOriginal) => {
      const actual = await importOriginal<typeof import("node:fs")>();

      return {
        ...actual,
        existsSync: () => true,
        statSync: () => {
          throw new Error("stat failed");
        },
      };
    });

    try {
      const { ManagedRecorderService: MockedManagedRecorderService } =
        await import("../ManagedRecorder.service");
      const internals = Object.create(
        MockedManagedRecorderService.prototype,
      ) as {
        readRecordingFileSnapshot(path: string): unknown;
      };

      expect(internals.readRecordingFileSnapshot("clip.mp4")).toBeNull();
    } finally {
      vi.doUnmock("node:fs");
      vi.resetModules();
    }
  });

  it("waits through missing recording snapshots and times out cleanly", async () => {
    const service = createService();
    const missingPath = join(directory, "missing.mp4");
    const internals = service as unknown as {
      waitForRecordingFilePoll(): Promise<void>;
      waitForStableRecordingFile(
        path: string,
        deadlineMs: number,
      ): Promise<boolean>;
    };
    vi.spyOn(Date, "now")
      .mockReturnValueOnce(1_000)
      .mockReturnValueOnce(1_000)
      .mockReturnValueOnce(3_000);
    internals.waitForRecordingFilePoll = vi.fn().mockResolvedValue(undefined);

    await expect(
      internals.waitForStableRecordingFile(missingPath, 2_000),
    ).resolves.toBe(false);
    expect(internals.waitForRecordingFilePoll).toHaveBeenCalled();
  });

  it("resolves native recording size through Electron displays", () => {
    const service = createService();
    vi.spyOn(CaptureProfilesService, "getInstance").mockReturnValue({
      list: () => [
        {
          ...createDefaultCaptureProfile({ name: "Display", game: "poe1" }),
          captureTarget: {
            kind: "display",
            id: "1",
            label: "Primary display",
          },
        },
      ],
    } as unknown as CaptureProfilesService);
    electronMocks.getAllDisplays.mockReturnValue([
      {
        id: 1,
        scaleFactor: 1,
        size: { width: 1920, height: 1080 },
      },
    ]);
    const internals = service as unknown as {
      captureSourceResolution: { width: number; height: number } | null;
      resolveRecordingResolution(value: string): unknown;
    };

    expect(internals.resolveRecordingResolution("1280x720")).toEqual({
      width: 1280,
      height: 720,
    });
    expect(internals.resolveRecordingResolution("854x480")).toEqual({
      width: 1280,
      height: 720,
    });
    expect(internals.resolveRecordingResolution("native")).toEqual({
      width: 1920,
      height: 1080,
    });

    vi.spyOn(CaptureProfilesService, "getInstance").mockReturnValue({
      list: () => [
        {
          ...createDefaultCaptureProfile({ name: "Primary", game: "poe1" }),
          captureTarget: {
            kind: "display",
            id: "primary",
            label: "Primary display",
          },
        },
      ],
    } as unknown as CaptureProfilesService);
    electronMocks.getAllDisplays.mockReturnValue([]);

    expect(internals.resolveRecordingResolution("native")).toEqual({
      width: 1920,
      height: 1080,
    });
    expect(electronMocks.getPrimaryDisplay).toHaveBeenCalled();

    vi.spyOn(CaptureProfilesService, "getInstance").mockReturnValue({
      list: () => [
        {
          ...createDefaultCaptureProfile({ name: "Window", game: "poe1" }),
          captureTarget: {
            kind: "window",
            id: "window:missing:0",
            label: "Missing window",
          },
        },
      ],
    } as unknown as CaptureProfilesService);
    electronMocks.getAllDisplays.mockReturnValue([]);
    internals.captureSourceResolution = { width: 1024, height: 768 };
    expect(internals.resolveRecordingResolution("native")).toEqual({
      width: 1280,
      height: 720,
    });

    internals.captureSourceResolution = null;
    expect(internals.resolveRecordingResolution("native")).toEqual({
      width: 1920,
      height: 1080,
    });
  });

  it("resolves saved recording paths from noobs or the output directory", () => {
    const service = createService();
    const newestPath = join(directory, "2026-06-12_10-30-00.mp4");
    const noobsPath = join(directory, "2026-06-12_10-31-00.mp4");
    writeFileSync(newestPath, "older");
    writeFileSync(noobsPath, "newer");
    utimesSync(newestPath, new Date(1_000), new Date(1_000));
    utimesSync(noobsPath, new Date(2_000), new Date(2_000));
    const internals = service as unknown as {
      noobs: { GetLastRecording(): string | null };
      resolveSavedRecordingPath(
        outputDirectory: string,
        modifiedAfterMs: number,
        ignoredPaths?: Set<string>,
      ): string | null;
    };

    internals.noobs = { GetLastRecording: () => noobsPath };
    expect(internals.resolveSavedRecordingPath(directory, 0)).toBe(
      resolve(noobsPath),
    );

    internals.noobs = { GetLastRecording: () => null };
    expect(internals.resolveSavedRecordingPath(directory, 0)).toBe(
      resolve(noobsPath),
    );
  });

  it("handles recorder output signals and publishes status changes", () => {
    const service = createService();
    const internals = service as unknown as {
      activeRecordingMode: "buffer" | "run" | null;
      handleSignal(signal: unknown): void;
      recordingStopWaiter: (() => void) | null;
      status: ManagedRecorderStatus;
    };
    const stopped = vi.fn();

    internals.activeRecordingMode = "run";
    internals.handleSignal({ type: "output", id: "start", code: 0 });
    expect(service.getStatus()).toMatchObject({
      recording: true,
      runRecordingActive: true,
      bufferActive: false,
    });

    internals.recordingStopWaiter = stopped;
    internals.status = {
      ...service.getStatus(),
      activeGame: "poe1",
      isStoppingRecording: true,
      runRecordingSession: {
        framesPerSecond: 60,
        path: "C:\\recordings\\run.mp4",
        sourceGame: "poe1",
        sourceLeague: "Standard",
        startedAt: "2026-09-05T10:00:00.000Z",
        state: "recording",
        stoppedAt: null,
      },
    };
    internals.handleSignal({ type: "output", id: "deactivate", code: 0 });
    expect(stopped).toHaveBeenCalled();
    expect(service.getStatus()).toMatchObject({
      recording: false,
      runRecordingActive: false,
      bufferActive: false,
      activeGame: "poe1",
      runRecordingSession: expect.objectContaining({
        state: "processing",
        stoppedAt: expect.any(String),
      }),
      error: null,
    });
    expect(send).toHaveBeenCalledWith(
      ManagedRecorderChannel.StatusChanged,
      expect.objectContaining({ runtime: "packaged_obs" }),
    );

    internals.status = {
      ...service.getStatus(),
      isStoppingRecording: false,
    };
    internals.handleSignal({ type: "output", id: "deactivate", code: 0 });
    expect(service.getStatus().activeGame).toBeNull();
    expect(service.getStatus().runRecordingSession).toBeNull();

    internals.activeRecordingMode = "buffer";
    internals.handleSignal({ type: "output", id: "start", code: 0 });
    expect(service.getStatus()).toMatchObject({
      recording: true,
      runRecordingActive: false,
      bufferActive: true,
    });

    internals.handleSignal({ type: "output", id: "warning", code: 2 });
    internals.handleSignal({ type: "output", id: "missing-code" });
    internals.handleSignal({ type: "other", id: "ignored", code: 0 });
  });

  it("falls back to maximum duration for invalid recording timestamps", () => {
    const service = createService();
    const internals = service as unknown as {
      getActiveRecordingDurationSeconds(): number;
      status: ReturnType<ManagedRecorderService["getStatus"]>;
    };
    internals.status = {
      ...service.getStatus(),
      recordingStartedAt: "not-a-date",
    };

    expect(internals.getActiveRecordingDurationSeconds()).toBe(90);
  });

  it("handles defensive recorder fallbacks without changing active recording state", async () => {
    const service = createService();
    const scheduleCleanup = vi.fn(() => {
      throw new Error("cleanup failed");
    });
    vi.spyOn(RecordingStorageService, "getInstance").mockReturnValue({
      scheduleCleanup,
    } as unknown as RecordingStorageService);
    vi.spyOn(CaptureProfilesService, "getInstance").mockReturnValue({
      list: () => [],
    } as unknown as CaptureProfilesService);
    const internals = service as unknown as {
      cleanupRecordingStorage(protectedPaths: Array<string | null>): void;
      getActiveRecordingDurationSeconds(): number;
      noobs: unknown;
      readCaptureSourceResolution(sourceName: string): unknown;
      resolveCaptureTarget(): unknown;
      resolveSavedRecordingPath(
        outputDirectory: string,
        modifiedAfterMs: number,
        ignoredPaths?: Set<string>,
      ): string | null;
      restartReplayBufferAfterSave(
        sessionDirectory: string,
        recordingStartedAt: string | null,
        activeGame: GameId | null,
      ): void;
      status: ManagedRecorderStatus;
      waitForRecordingStop(): Promise<void>;
      recordingStopWaiter: (() => void) | null;
    };

    expect(internals.resolveCaptureTarget()).toEqual({
      kind: "display",
      id: "primary",
      label: "Primary display",
    });

    internals.noobs = {
      GetSourcePos: () => {
        throw new Error("position unavailable");
      },
      GetLastRecording: () => {
        throw new Error("last recording unavailable");
      },
    };
    expect(internals.readCaptureSourceResolution("source-1")).toBeNull();
    expect(internals.resolveSavedRecordingPath(directory, 0)).toBeNull();

    internals.status = {
      ...service.getStatus(),
      activeSessionDirectory: directory,
      bufferActive: true,
      recording: true,
      recordingStartedAt: null,
    };
    internals.noobs = null;
    internals.restartReplayBufferAfterSave(directory, null, null);
    expect(service.getStatus()).toMatchObject({
      bufferActive: true,
      recording: true,
    });
    expect(internals.getActiveRecordingDurationSeconds()).toBe(90);

    internals.cleanupRecordingStorage([null, join(directory, "clip.mp4")]);
    expect(scheduleCleanup).toHaveBeenCalledWith({
      estimatedAddedBytes: 0,
      force: true,
      usageAlreadyAccounted: true,
      protectedDirectories: [directory],
      protectedPaths: [join(directory, "clip.mp4")],
    });
    internals.cleanupRecordingStorage([directory]);
    expect(scheduleCleanup).toHaveBeenCalledWith({
      estimatedAddedBytes: 0,
      force: true,
      usageAlreadyAccounted: true,
      protectedDirectories: [directory],
      protectedPaths: [directory],
    });
    const measuredPath = join(directory, "measured.mp4");
    writeFileSync(measuredPath, "data");
    internals.cleanupRecordingStorage([measuredPath]);
    expect(scheduleCleanup).toHaveBeenCalledWith({
      estimatedAddedBytes: 4,
      force: false,
      usageAlreadyAccounted: true,
      protectedDirectories: [directory],
      protectedPaths: [measuredPath],
    });

    const stopped = internals.waitForRecordingStop();
    const waiter = internals.recordingStopWaiter;
    waiter?.();
    waiter?.();
    await expect(stopped).resolves.toBeUndefined();
  });

  it("stops full run recordings while preserving previous paths when no file is saved", async () => {
    const service = createService();
    const noobs = createNoobsApi();
    const previousPath = join(directory, "previous.mp4");
    const internals = service as unknown as {
      noobs: ReturnType<typeof createNoobsApi>;
      status: ManagedRecorderStatus;
      waitForRecordingStop(): Promise<void>;
    };
    noobs.GetLastRecording.mockReturnValue(null);
    internals.noobs = noobs;
    internals.status = {
      ...service.getStatus(),
      activeSessionDirectory: null,
      initialized: true,
      lastRecordingPath: previousPath,
      recording: true,
      runRecordingActive: true,
      runRecordingSession: createRunRecordingSession(),
    };
    internals.waitForRecordingStop = vi.fn().mockResolvedValue(undefined);

    await expect(service.stopRunRecording()).resolves.toMatchObject({
      recording: false,
      runRecordingActive: false,
      lastRecordingPath: previousPath,
      runRecordingSession: null,
      error: null,
    });
  });

  it("isolates status publication and storage activity failures", () => {
    const logWarn = vi.spyOn(AppLog, "logWarn").mockImplementation(() => {});
    const service = createService();

    const internals = service as unknown as {
      publishStatus(): void;
      setStatus(update: Partial<ManagedRecorderStatus>): void;
      syncRecordingStorageActivity(): void;
    };
    internals.syncRecordingStorageActivity = vi.fn(() => {
      throw new Error("storage unavailable");
    });
    internals.publishStatus = vi.fn(() => {
      throw new Error("publisher unavailable");
    });

    expect(() => internals.setStatus({ recording: true })).not.toThrow();
    expect(service.getStatus().recording).toBe(true);
    expect(logWarn).toHaveBeenCalledWith(
      "managed-recorder",
      "Recorder storage activity synchronization failed",
      { error: "storage unavailable" },
    );
    expect(logWarn).toHaveBeenCalledWith(
      "managed-recorder",
      "Recorder status publication failed",
      { error: "publisher unavailable" },
    );
  });
});

describe("Linux managed recorder", () => {
  it("resolves status against its temporary mocked runtime", () => {
    const { service } = setup();
    expect(service.getStatus()).toMatchObject({
      available: true,
      runtimePath: directory,
    });
  });

  it("starts full recordings with an available Linux VAAPI encoder and QP settings", async () => {
    const { service, noobs } = setup();
    vi.spyOn(BookmarksService, "getInstance").mockReturnValue({
      beginRecordingSession: vi.fn(),
    } as unknown as BookmarksService);
    noobs.ListVideoEncoders.mockReturnValue(["ffmpeg_vaapi_tex", "obs_x264"]);
    await expect(service.startRunRecording()).resolves.toMatchObject({
      runRecordingActive: true,
      encoder: "ffmpeg_vaapi_tex",
      error: null,
    });
    expect(noobs.SetVideoEncoder).toHaveBeenCalledWith("ffmpeg_vaapi_tex", {
      keyint_sec: 1,
      rate_control: "CQP",
      qp: 30,
    });
    expect(noobs.StartRecording).toHaveBeenCalledWith(0);
  });

  it.each(["cancelled", "failed", "missing"])(
    "finishes a rejected portal selection immediately: %s",
    async (state) => {
      const { internals, noobs } = setup();
      noobs.GetSourcePos.mockReturnValue({ x: 0, y: 0, width: 0, height: 0 });
      Object.assign(noobs, { GetSourceCaptureState: vi.fn(() => state) });
      internals.configureCaptureSource();
      await expect(internals.waitForPortalCapture()).rejects.toThrow(
        state === "cancelled" ? "cancelled" : "failed",
      );
      expect(noobs.DeleteSource).toHaveBeenCalled();
      expect(noobs.StartBuffer).not.toHaveBeenCalled();
    },
  );
  it.each(["buffer", "run"] as const)(
    "cancels %s before game/runtime checks and after initialization",
    async (mode) => {
      for (const stage of ["game", "runtime", "initialized"] as const) {
        const { service, internals, noobs } = setup();
        let finish!: () => void;
        let pending: unknown;
        if (stage === "game") {
          const owner = service as unknown as {
            ensureActiveGameRunning(): Promise<boolean>;
          };
          pending = vi
            .spyOn(owner, "ensureActiveGameRunning")
            .mockImplementation(
              () =>
                new Promise((resolve) => {
                  finish = () => resolve(true);
                }),
            );
        } else if (stage === "runtime") {
          pending = vi
            .spyOn(internals, "ensureNoobsRuntimeInitialized")
            .mockImplementation(
              () =>
                new Promise((resolve) => {
                  finish = () => resolve(directory);
                }),
            );
        } else {
          const owner = service as unknown as { initialize(): Promise<void> };
          pending = vi.spyOn(owner, "initialize").mockImplementation(
            () =>
              new Promise((resolve) => {
                finish = resolve;
              }),
          );
        }
        const request =
          mode === "buffer"
            ? service.startBuffer()
            : service.startRunRecording();
        await vi.waitFor(() => expect(pending).toHaveBeenCalled());
        if (mode === "buffer") await service.stopBuffer();
        else await service.stopRunRecording();
        finish();
        await request;
        expect(noobs.StartBuffer).not.toHaveBeenCalled();
        expect(noobs.StartRecording).not.toHaveBeenCalled();
        expect(noobs.CreateSource).not.toHaveBeenCalled();
      }
    },
  );
  it.each(["buffer", "run"] as const)(
    "cancels a pending %s start after Stop or game exit",
    async (mode) => {
      for (const action of ["stop", "game-exit"]) {
        const { service, internals, noobs } = setup();
        let finish!: () => void;
        const selection = vi
          .spyOn(internals, "waitForPortalCapture")
          .mockImplementationOnce(
            () =>
              new Promise<void>((resolve) => {
                finish = resolve;
              }),
          );
        const request =
          mode === "buffer"
            ? service.startBuffer()
            : service.startRunRecording();
        await vi.waitFor(() => expect(selection).toHaveBeenCalled());
        if (action === "game-exit") await service.setGameRunningState(false);
        else if (mode === "buffer") await service.stopBuffer();
        else await service.stopRunRecording();
        finish();
        await request;
        expect(noobs.StartBuffer).not.toHaveBeenCalled();
        expect(noobs.StartRecording).not.toHaveBeenCalled();
        expect(service.getStatus()).toMatchObject({
          recording: false,
          isStartingRecording: false,
          error: null,
        });
      }
    },
  );

  it("does not log each native position lookup while waiting for selection", async () => {
    vi.useFakeTimers();
    const { internals, noobs } = setup();
    noobs.GetSourcePos.mockReturnValueOnce({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    }).mockReturnValueOnce({ x: 0, y: 0, width: 0, height: 0 });
    internals.configureCaptureSource();
    Object.assign(noobs, {
      GetSourceCaptureState: vi
        .fn()
        .mockReturnValueOnce("pending")
        .mockReturnValue("ready"),
    });
    const log = vi.spyOn(AppLog, "logInfoSync");
    const request = internals.waitForPortalCapture();
    await vi.advanceTimersByTimeAsync(200);
    await request;
    expect(log).not.toHaveBeenCalled();
  });

  it("discards a saved OBS source only when a fresh selection is requested", async () => {
    const { service, internals, noobs } = setup();
    internals.portalTokens.set("linux-profile", "old-token");
    noobs.GetSourceSettings.mockReturnValue({});
    await service.startNativePreview(
      Buffer.from([1]),
      { x: 0, y: 0, width: 800, height: 450 },
      true,
    );
    expect(noobs.CreateSource).toHaveBeenCalledWith(
      "Hinekora Capture",
      "pipewire-screen-capture-source",
      {},
    );
    expect(internals.portalTokens.get("linux-profile")).toBeUndefined();
    service.stopNativePreview();
    expect(noobs.DisablePreview).toHaveBeenCalled();
  });

  it("waits for Linux source selection before starting its recording output", async () => {
    const { service, internals, noobs } = setup();
    let release!: () => void;
    const selection = vi
      .spyOn(internals, "waitForPortalCapture")
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            release = resolve;
          }),
      );
    const request = service.startBuffer();
    await vi.waitFor(() => expect(selection).toHaveBeenCalled());
    expect(noobs.StartBuffer).not.toHaveBeenCalled();
    release();
    await expect(request).resolves.toMatchObject({
      bufferActive: true,
      recording: true,
    });
    expect(noobs.SetBuffering.mock.invocationCallOrder[0]).toBeLessThan(
      noobs.SetRecordingCfg.mock.invocationCallOrder[0]!,
    );
    expect(noobs.SetRecordingCfg.mock.invocationCallOrder[0]).toBeLessThan(
      noobs.StartBuffer.mock.invocationCallOrder[0]!,
    );
  });
  function setup() {
    const profile = createDefaultCaptureProfile(
      { name: "Linux", game: "poe1" },
      { id: "linux-profile" },
    );
    vi.spyOn(CaptureProfilesService, "getInstance").mockReturnValue({
      list: () => [profile],
    } as unknown as CaptureProfilesService);
    process.env.HINEKORA_NOOBS_PATH = directory;
    const service = new ManagedRecorderService("linux");
    const noobs = createNoobsApi();
    const internals = service as unknown as {
      noobs: ReturnType<typeof createNoobsApi>;
      status: ManagedRecorderStatus;
      ensureNoobsRuntimeInitialized(): Promise<string>;
      configureCaptureSource(): void;
      waitForPortalCapture(cancelled?: () => boolean): Promise<void>;
      captureSourcePortalKey: string | null;
      captureSourceResolution: { width: number; height: number } | null;
      portalTokenKey(): string;
      configureNoobsProcessEnvironment(runtimePath: string): void;
      isCaptureTargetCompatibleWithGame(
        target: { kind: "portal" },
        game: GameId,
      ): boolean;
      configureAudioSource(kind: "input" | "output", id: string): void;
      listAudioDevicesForKind(kind: "input" | "output"): unknown[];
      portalTokens: {
        get(key: string): string | undefined;
        set(key: string, value: unknown): void;
      };
    };
    internals.noobs = noobs;
    vi.spyOn(internals, "ensureNoobsRuntimeInitialized").mockResolvedValue(
      directory,
    );
    return { service, noobs, internals };
  }

  it("creates a PipeWire source with its profile restore token and reuses it", () => {
    const { internals, noobs } = setup();
    internals.portalTokens.set("linux-profile", "saved-token");
    internals.configureCaptureSource();
    internals.configureCaptureSource();
    expect(noobs.CreateSource).toHaveBeenCalledExactlyOnceWith(
      "Hinekora Capture",
      "pipewire-screen-capture-source",
      { RestoreToken: "saved-token" },
    );
    expect(noobs.GetSourceProperties).not.toHaveBeenCalled();
    expect(noobs.SetSourceSettings).toHaveBeenCalledWith("source-1", {});
  });

  it("previews the OBS source and persists selection without starting a recording", async () => {
    const { service, noobs, internals } = setup();
    noobs.GetSourceSettings.mockReturnValue({ RestoreToken: "new-token" });
    const handle = Buffer.from([1, 0, 0, 0]);
    const bounds = { x: 0, y: 0, width: 800, height: 450 };
    await service.startNativePreview(handle, bounds);
    await service.startNativePreview(handle, bounds);
    expect(noobs.InitPreview).toHaveBeenCalledExactlyOnceWith(handle);
    expect(noobs.ConfigurePreview).toHaveBeenCalledWith(0, 0, 800, 450);
    expect(noobs.ShowPreview).toHaveBeenCalledWith();
    expect(noobs.ConfigurePreview.mock.invocationCallOrder[0]).toBeLessThan(
      noobs.ShowPreview.mock.invocationCallOrder[0]!,
    );
    expect(noobs.StartBuffer).not.toHaveBeenCalled();
    expect(internals.portalTokens.get("linux-profile")).toBe("new-token");
    service.stopNativePreview();
    expect(noobs.DisablePreview).toHaveBeenCalled();
    expect(noobs.DeleteSource).toHaveBeenCalledWith("source-1");
    await service.startNativePreview(handle, bounds);
    expect(noobs.InitPreview).toHaveBeenCalledTimes(1);
    expect(noobs.CreateSource).toHaveBeenLastCalledWith(
      "Hinekora Capture",
      "pipewire-screen-capture-source",
      { RestoreToken: "new-token" },
    );
    service.stopNativePreview();
  });

  it("does not reopen a stopped native preview when its window is resized", async () => {
    const { service, noobs } = setup();
    await service.startNativePreview(Buffer.from([1]), {
      x: 0,
      y: 0,
      width: 800,
      height: 450,
    });
    service.stopNativePreview();
    noobs.ConfigurePreview.mockClear();
    noobs.ShowPreview.mockClear();
    service.updateNativePreview({ x: 0, y: 0, width: 960, height: 540 });
    expect(noobs.ConfigurePreview).not.toHaveBeenCalled();
    expect(noobs.ShowPreview).not.toHaveBeenCalled();
  });

  it.each(["recording", "isStartingRecording"] as const)(
    "does not reset the capture canvas when %s begins during source selection",
    async (status) => {
      const { service, internals, noobs } = setup();
      let finish!: () => void;
      const selection = vi
        .spyOn(internals, "waitForPortalCapture")
        .mockImplementationOnce(
          () =>
            new Promise<void>((resolve) => {
              finish = resolve;
            }),
        );
      const request = service.startNativePreview(Buffer.from([1]), {
        x: 0,
        y: 0,
        width: 800,
        height: 450,
      });
      await vi.waitFor(() => expect(selection).toHaveBeenCalled());
      internals.status = { ...internals.status, [status]: true };
      finish();
      await expect(request).rejects.toThrow("Stop recording");
      expect(noobs.InitPreview).not.toHaveBeenCalled();
      expect(noobs.ResetVideoContext).not.toHaveBeenCalled();
      expect(noobs.SetSourcePos).not.toHaveBeenCalled();
      service.stopNativePreview();
    },
  );

  it("keeps the selected source when recording takes over from preview", async () => {
    const { service, internals, noobs } = setup();
    await service.startNativePreview(Buffer.from([1]), {
      x: 0,
      y: 0,
      width: 800,
      height: 450,
    });
    internals.status = { ...internals.status, isStartingRecording: true };
    service.stopNativePreview();
    expect(noobs.DeleteSource).not.toHaveBeenCalled();
    await expect(
      service.startNativePreview(Buffer.from([1]), {
        x: 0,
        y: 0,
        width: 1,
        height: 1,
      }),
    ).rejects.toThrow("Stop recording");
  });

  it("does not prompt for capture if preview was cancelled while loading OBS", async () => {
    const { service, internals, noobs } = setup();
    let release!: () => void;
    vi.spyOn(internals, "ensureNoobsRuntimeInitialized").mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          release = () => resolve(directory);
        }),
    );
    const request = service.startNativePreview(Buffer.from([1]), {
      x: 0,
      y: 0,
      width: 1,
      height: 1,
    });
    service.stopNativePreview();
    release();
    await expect(request).rejects.toThrow("Capture selection was cancelled");
    expect(noobs.CreateSource).not.toHaveBeenCalled();
  });

  it("waits for the portal before accepting capture dimensions", async () => {
    vi.useFakeTimers();
    const { internals, noobs } = setup();
    noobs.GetSourcePos.mockReturnValueOnce({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    }).mockReturnValueOnce({ x: 0, y: 0, width: 0, height: 0 });
    internals.configureCaptureSource();
    const request = internals.waitForPortalCapture();
    await vi.advanceTimersByTimeAsync(100);
    await expect(request).resolves.toBeUndefined();
  });

  it("handles cancellation and permission timeouts without starting recording", async () => {
    vi.useFakeTimers();
    const { internals, noobs } = setup();
    await expect(internals.waitForPortalCapture()).rejects.toThrow("cancelled");
    noobs.GetSourcePos.mockReturnValue({ x: 0, y: 0, width: 0, height: 0 });
    internals.configureCaptureSource();
    await expect(internals.waitForPortalCapture(() => true)).rejects.toThrow(
      "cancelled",
    );
    const check = expect(internals.waitForPortalCapture()).rejects.toThrow(
      "timed out",
    );
    await vi.advanceTimersByTimeAsync(120_000);
    await check;
    expect(noobs.StartBuffer).not.toHaveBeenCalled();
    expect(noobs.DeleteSource).toHaveBeenCalledWith("source-1");
    internals.configureCaptureSource();
    expect(noobs.CreateSource).toHaveBeenCalledTimes(2);
  });

  it("still permits capture if restore-token persistence is unavailable", async () => {
    const { service, internals } = setup();
    vi.spyOn(internals.portalTokens, "set").mockImplementation(() => {
      throw new Error("read-only storage");
    });
    await expect(
      service.startNativePreview(Buffer.from([1]), {
        x: 0,
        y: 0,
        width: 10,
        height: 10,
      }),
    ).resolves.toBeUndefined();
    service.stopNativePreview();
  });

  it("rejects unsupported runtimes and missing preview APIs", async () => {
    const bounds = { x: 0, y: 0, width: 10, height: 10 };
    const windows = createService();
    await expect(
      windows.startNativePreview(Buffer.from([1]), bounds),
    ).rejects.toThrow("only available on Linux");
    windows.updateNativePreview(bounds);
    windows.stopNativePreview();
    expect(new ManagedRecorderService("darwin").getStatus()).toMatchObject({
      available: false,
      error: "Recording is not supported on this platform yet",
    });
    for (const api of [
      "InitPreview",
      "ConfigurePreview",
      "ShowPreview",
      "DisablePreview",
    ] as const) {
      const { service, noobs } = setup();
      Reflect.deleteProperty(noobs, api);
      await expect(
        service.startNativePreview(Buffer.from([1]), bounds),
      ).rejects.toThrow("does not support native preview");
      service.stopNativePreview();
    }
  });

  it("cancels a preview after portal selection and waits without a saved profile", async () => {
    const { service, internals, noobs } = setup();
    const bounds = { x: 0, y: 0, width: 10, height: 10 };
    service.updateNativePreview(bounds);
    expect(noobs.ShowPreview).not.toHaveBeenCalled();
    vi.spyOn(internals, "waitForPortalCapture").mockImplementationOnce(
      async () => {
        service.stopNativePreview();
      },
    );
    await expect(
      service.startNativePreview(Buffer.from([1]), bounds),
    ).rejects.toThrow("cancelled");
    vi.spyOn(CaptureProfilesService, "getInstance").mockReturnValue({
      list: () => [],
    } as unknown as CaptureProfilesService);
    expect(internals.portalTokenKey()).toBe("poe1");
    internals.configureCaptureSource();
    internals.captureSourcePortalKey = null;
    await expect(internals.waitForPortalCapture()).resolves.toBeUndefined();
    expect(
      internals.isCaptureTargetCompatibleWithGame({ kind: "portal" }, "poe1"),
    ).toBe(true);
    const windows = createService() as unknown as typeof internals;
    expect(
      windows.isCaptureTargetCompatibleWithGame({ kind: "portal" }, "poe1"),
    ).toBe(false);
    service.stopNativePreview();
  });

  it("tolerates preview cleanup before initialization and missing capture dimensions", async () => {
    const { service, internals, noobs } = setup();
    const bounds = { x: 0, y: 0, width: 10, height: 10 };
    vi.spyOn(internals, "waitForPortalCapture").mockImplementation(async () => {
      internals.captureSourceResolution = null;
    });
    await service.startNativePreview(Buffer.from([1]), bounds);
    expect(noobs.ResetVideoContext).not.toHaveBeenCalled();
    internals.noobs = null as unknown as typeof noobs;
    service.updateNativePreview(bounds);
    service.stopNativePreview();
  });

  it("prepares Linux paths with POSIX separators and no executable suffix", () => {
    const { internals } = setup();
    const original = process.env;
    const runtime = relative(process.cwd(), join(directory, "runtime"));
    const bin = join(runtime, "bin", "linux");
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, "obs-ffmpeg-mux"), "mux");
    try {
      process.env = { PATH: "/usr/bin" };
      internals.configureNoobsProcessEnvironment(runtime);
      expect(process.env.PATH).toBe(`${bin}:/usr/bin`);
      expect(process.env.Path).toBeUndefined();
      expect(process.env.FFMPEG_MUX).toBe(join(bin, "obs-ffmpeg-mux"));
      internals.configureNoobsProcessEnvironment(runtime);
      expect(process.env.PATH).toBe(`${bin}:/usr/bin`);
      process.env = {};
      internals.configureNoobsProcessEnvironment(runtime);
      expect(process.env.PATH).toBe(bin);
      process.env = {};
      (
        createService() as unknown as typeof internals
      ).configureNoobsProcessEnvironment(runtime);
      expect(process.env.PATH).toBe(join(runtime, "bin"));
      process.env = { PATH: "C:\\Windows" };
      (
        createService() as unknown as typeof internals
      ).configureNoobsProcessEnvironment(runtime);
      expect(process.env.PATH).toBe(`${join(runtime, "bin")};C:\\Windows`);
    } finally {
      process.env = original;
    }
  });

  it.each([
    ["input", "pulse_input_capture"],
    ["output", "pulse_output_capture"],
  ] as const)("uses PulseAudio for %s devices", (kind, sourceType) => {
    const { internals, noobs } = setup();
    noobs.GetSourceProperties.mockReturnValue([
      { name: "device_id", items: [{ name: "Default", value: "default" }] },
    ]);
    expect(internals.listAudioDevicesForKind(kind)).toEqual([
      { id: "default", label: "Default" },
    ]);
    internals.configureAudioSource(kind, "default");
    expect(noobs.CreateSource).toHaveBeenCalledWith(
      expect.any(String),
      sourceType,
    );
    expect(noobs.SetSourceSettings).toHaveBeenCalledWith("source-1", {
      device_id: "default",
    });
  });
});
