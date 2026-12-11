import { expect, type Page } from "@playwright/test";

import type { AppSelectPathInput } from "../../main/modules/app/App.dto";
import type {
  AppSetupResult,
  SetupState,
  StepValidationResult,
} from "../../main/modules/app-setup/AppSetup.types";
import type {
  ActivitySessionBookmarksPage,
  ActivitySessionBookmarksQuery,
  ActivitySessionLibraryItem,
  ActivitySessionLibraryPage,
  ActivitySessionLibraryQuery,
  ActivitySessionTimeline,
  BookmarkCategory,
  BookmarkLibraryItem,
  BookmarkLibraryPage,
  BookmarkLibraryQuery,
  BookmarkManualUpdateInput,
  RecordingBookmark,
  RecordingBookmarksPage,
  RecordingBookmarksQuery,
} from "../../main/modules/bookmarks";
import type { ClientLogPathInput } from "../../main/modules/client-log/ClientLog.dto";
import {
  type ManagedRecorderAudioDevices,
  type ManagedRecorderAudioOutputState,
  type ManagedRecorderCaptureMode,
  type ManagedRecorderListAudioDevicesOptions,
  managedRecordingStorageEstimateDurations,
} from "../../main/modules/managed-recorder/ManagedRecorder.dto";
import type {
  PoeProcessSnapshot,
  PoeProcessState,
} from "../../main/modules/poe-process/PoeProcess.dto";
import type {
  RecordingStorageUsage,
  RunRecordingLibraryPage,
} from "../../main/modules/recording-storage/RecordingStorage.dto";
import type {
  ReplayClipCopyInput,
  ReplayClipDetail,
  ReplayClipTrimInput,
  ReplayClipUpdateInput,
} from "../../main/modules/replay-clips";
import type { SettingsStoreClipPreviewOverlaySnapshot } from "../../main/modules/settings-store/SettingsStore.dto";
import { normalizeLeagueSettingsUpdate } from "../../main/modules/settings-store/SettingsStore.normalization";
import type {
  StorageAnalysisAvailability,
  StorageInfo,
} from "../../main/modules/storage/Storage.dto";
import type { UpdaterState } from "../../main/modules/updater";
import {
  type AppSettings,
  type AppSettingsUpdate,
  type CapturePreviewSource,
  type CaptureProfile,
  type CaptureProfileCreateInput,
  type CaptureProfileUpdateInput,
  type ClientLogStatus,
  createDefaultSettings,
  type ExplicitRecordingOutputResolution,
  type GameId,
  type ManagedRecorderStatus,
  type Profile,
  type ProfileDuplicateInput,
  type ProfileUpdateInput,
  recordingOutputResolutionDimensions,
} from "../../types";
import { createPoeLeagueFixtureCatalog as createE2EPoeLeagueCatalog } from "../../types/test-fixtures/poe-leagues";
import { resolveE2EAppUrl } from "./app-url";
import {
  type E2EBridgeDomainFactory,
  type E2EBridgeDomainMethods,
  e2eBridgeDomainFactorySource,
} from "./bridge-fixture";
import {
  captureUnexpectedConsoleErrors,
  getUnexpectedConsoleErrors,
} from "./console-errors";
import { createIdleEditorExportLifecycle } from "./editor-export-fixture";
import { createDefaultKeybindRegistrationStatus } from "./keybinds-fixture";
import {
  type E2EPoeProcessSnapshotFactory,
  e2ePoeProcessSnapshotFactoryScript,
} from "./poe-process-fixture";

interface DashboardE2ECalls {
  nativePreviewRequests: { requestId: string; freshSelection: boolean }[];
  nativePreviewStops: string[];
  nativePreviewClosedEvents: string[];
  audioDeviceRequests: Array<ManagedRecorderListAudioDevicesOptions | null>;
  auraLockEvents: boolean[];
  bookmarkDeletes: string[];
  bookmarkLibraryQueries: BookmarkLibraryQuery[];
  bookmarkUpdates: BookmarkManualUpdateInput[];
  captureModeChanges: ManagedRecorderCaptureMode[];
  captureProfileCreates: Array<CaptureProfileCreateInput & { id: string }>;
  captureProfileDeletes: string[];
  captureProfileUpdates: CaptureProfileUpdateInput[];
  displayMediaConstraints: unknown[];
  preparedDisplayMediaSourceIds: string[];
  captureSourceRequests: boolean[];
  captureSourceResponses: string[][];
  clientLogActiveGames: Array<{ game: "poe1" | "poe2" }>;
  clientLogPathUpdates: ClientLogPathInput[];
  clipboardWrites: string[];
  duplicatePoeStateEmissions: number;
  mainWindowActions: string[];
  pathSelectionRequests: AppSelectPathInput[];
  profileCreates: Array<{ game: GameId | null; id: string; name: string }>;
  profileDeleteAll: string[];
  profileDeletes: string[];
  profileDuplicates: Array<ProfileDuplicateInput & { id: string }>;
  profileSelects: string[];
  profileUpdates: ProfileUpdateInput[];
  recorderOverlayToggles: number;
  recorderVisibilityEvents: boolean[];
  updaterCheckCount: number;
  updaterInstallCount: number;
  settingsUpdates: Array<Partial<AppSettings>>;
  sourceThumbnailRequests: string[];
  replayClipCopyCalls: ReplayClipCopyInput[];
  replayClipGetCalls: string[];
  replayClipOpenCalls: string[];
  replayClipRevealCalls: string[];
  replayClipOperationProgressCalls: Array<{
    operationRequestId: string;
    progress: number;
  }>;
  replayClipStatusChangedCalls: string[];
  replayClipUpdateCalls: ReplayClipUpdateInput[];
  mainWindowOpenEditorClipCalls: Array<{
    id: string;
    trim?: ReplayClipTrimInput;
    title?: string;
  }>;
  clipPreviewOverlayWindowActions: string[];
  startBufferCount: number;
  startRunRecordingCount: number;
  stopBufferCount: number;
  stopRunRecordingCount: number;
  unexpectedBridgeCalls: string[];
}

interface DashboardE2EApi {
  emitUpdaterState: (state: UpdaterState) => void;
  setAudioOutputState: (state: ManagedRecorderAudioOutputState) => void;
  emitAuraLockChanged: (locked: boolean) => void;
  emitPoeProcessStart: (state: PoeProcessState) => void;
  emitPoeProcessStop: (state?: PoeProcessState) => void;
  emitRecordingStorageUsageChanged: (usage: RecordingStorageUsage) => void;
  emitRecordingStorageUsageRefreshFailed: (error: string) => void;
  emitRecordingsChanged: (
    recordingsPage: RunRecordingLibraryPage,
    ids: string[],
  ) => void;
  emitReplayClipStatusChanged: (clip: ReplayClipDetail["clip"]) => void;
  emitReplayClipProgress: (progress: {
    operationRequestId: string;
    progress: number;
  }) => void;
  emitReplayClipPreviewProgress: (progress: {
    clipId: string;
    progress: number;
  }) => void;
  emitRecorderOverlayVisibility: (visible: boolean) => void;
  emitRecorderStatus: (status: Partial<ManagedRecorderStatus>) => void;
  emitStorageAnalysisAvailability: (
    availability: StorageAnalysisAvailability,
  ) => void;
  setAppSetupValidation: (validation: StepValidationResult) => void;
  setCaptureSources: (sources: CapturePreviewSource[]) => void;
}

type AppSetupE2EAction =
  | "advanceStep"
  | "completeSetup"
  | `goToStep:${SetupState["currentStep"]}`;

interface AppSetupE2ETransition {
  action: AppSetupE2EAction;
  state: Partial<SetupState>;
}

interface DashboardE2EFixture {
  platform: NodeJS.Platform;
  activitySessions: ActivitySessionLibraryItem[];
  activitySessionTimelines: Record<string, ActivitySessionTimeline>;
  appSetupTransitions: AppSetupE2ETransition[];
  appSetupValidation: StepValidationResult;
  audioDevices: ManagedRecorderAudioDevices;
  audioOutputState: ManagedRecorderAudioOutputState;
  auraLocked: boolean;
  bookmarks: BookmarkLibraryItem[];
  clientLogStatus: ClientLogStatus;
  now: string;
  poeProcessState: PoeProcessState;
  captureProfile: CaptureProfile;
  profile: Profile;
  recordingStorageUsage: RecordingStorageUsage | null;
  recordingStorageEstimateDelayMs: number;
  recordingStorageEstimateError: string | null;
  recordingStorageEstimateDurations: number[];
  recordingStorageEstimateResolutions: Array<{
    height: number;
    resolution: ExplicitRecordingOutputResolution;
    width: number;
  }>;
  recorderStatus: ManagedRecorderStatus;
  replayClipDetails: Record<string, ReplayClipDetail>;
  replayClipOperationDelayMs: number;
  settings: AppSettings;
  settingsUpdateDelayMs: number;
  selectedPaths: Array<string | null>;
  setupState: SetupState;
  sources: CapturePreviewSource[];
  storageAnalysisAvailability: StorageAnalysisAvailability;
  storageInfo: StorageInfo;
  recorderOverlayVisible: boolean;
  recorderOverlayRequested: boolean;
}

type DashboardE2EElectron = Omit<Window["electron"], "settings"> & {
  settings: Omit<Window["electron"]["settings"], "get" | "onChanged"> & {
    get: () => Promise<AppSettings | SettingsStoreClipPreviewOverlaySnapshot>;
    onChanged: (
      callback: (
        settings: AppSettings | SettingsStoreClipPreviewOverlaySnapshot,
      ) => void,
    ) => () => void;
    dismissClipPreviewInfoAlert: () => Promise<SettingsStoreClipPreviewOverlaySnapshot>;
  };
};

const dashboardE2ENow = "2026-06-25T00:00:00.000Z";

interface DashboardE2EOptions {
  auraWorkflows?: AppSettings["auraWorkflows"];
  platform?: NodeJS.Platform;
  captureSources?: CapturePreviewSource[];
  audioOutputState?: ManagedRecorderAudioOutputState;
  activeGame?: GameId;
  activeGameFocused?: boolean;
  activitySessions?: ActivitySessionLibraryItem[];
  activitySessionTimelines?: Record<string, ActivitySessionTimeline>;
  appSetupTransitions?: AppSetupE2ETransition[];
  appSetupValidation?: StepValidationResult;
  auraLocked?: boolean;
  bookmarks?: BookmarkLibraryItem[];
  editorExportMaxStorageGb?: number;
  recordingMaxStorageGb?: number;
  recordingAudioOutputDeviceId?: string | null;
  recordingStorageUsageDeferred?: boolean;
  recordingStorageUsage?: Partial<RecordingStorageUsage>;
  recordingStorageEstimateDelayMs?: number;
  recordingStorageEstimateError?: string;
  recorderGameRunning?: boolean;
  recorderOverlayIgnoreGameFocus?: boolean;
  recorderOverlayRequested?: boolean;
  recorderOverlayVisible?: boolean;
  replayClipDetails?: Record<string, ReplayClipDetail>;
  replayClipOperationDelayMs?: number;
  manualReplayShowPreview?: boolean;
  settingsUpdateDelayMs?: number;
  selectedPaths?: Array<string | null>;
  poeProcessState?: PoeProcessState;
  profile?: Profile;
  setupState?: SetupState;
  skipDashboardShellChecks?: boolean;
  storageAnalysisAvailability?: StorageAnalysisAvailability;
  initialHash?: string;
  overlayDevToolsEnabled?: boolean;
}

function getCurrentE2ELeagueName(
  leagues: ReturnType<typeof createE2EPoeLeagueCatalog>[GameId],
): string {
  return leagues.find((league) => league.isCurrent)?.name ?? "Standard";
}

function createDashboardE2EFixture(
  options: DashboardE2EOptions = {},
): DashboardE2EFixture {
  const platform = options.platform ?? "win32";
  const setupState = options.setupState ?? {
    currentStep: 3,
    isComplete: true,
    poe1ClientPath: null,
    poe2ClientPath: null,
    selectedGames: ["poe1", "poe2"],
  };
  const activeGame = options.activeGame ?? "poe2";
  const leagueCatalog = createE2EPoeLeagueCatalog();
  const selectedLeagues = {
    poe1: getCurrentE2ELeagueName(leagueCatalog.poe1),
    poe2: getCurrentE2ELeagueName(leagueCatalog.poe2),
  };
  const activeLeague = selectedLeagues[activeGame];
  const selectedCaptureProfileId =
    activeGame === "poe1" ? "default-capture-poe1" : "capture-profile-1";
  const selectedProfileId =
    activeGame === "poe1" ? "profile-poe1" : "profile-1";
  const defaultSettings = createDefaultSettings();
  const poeProcessState = options.poeProcessState ?? {
    game: activeGame,
    isRunning: true,
    pid: activeGame === "poe2" ? 4242 : 4241,
    processName:
      activeGame === "poe2" ? "PathOfExileSteam.exe" : "PathOfExile.exe",
    windowTitle: activeGame === "poe2" ? "Path of Exile 2" : "Path of Exile",
  };
  const settings: AppSettings = {
    ...defaultSettings,
    auraWorkflows: options.auraWorkflows ?? defaultSettings.auraWorkflows,
    manualReplayShowPreview:
      options.manualReplayShowPreview ??
      defaultSettings.manualReplayShowPreview,
    activeGame,
    activeLeague,
    installedGames: setupState.selectedGames,
    lastSeenAppVersion: "0.1.2",
    overlayDevToolsEnabled:
      options.overlayDevToolsEnabled ?? defaultSettings.overlayDevToolsEnabled,
    telemetryCrashReporting: false,
    poe1SelectedLeague: selectedLeagues.poe1,
    poe2SelectedLeague: selectedLeagues.poe2,
    recordingClipQuality: "high",
    recordingEncoder: "hardware_h264",
    recordingFps: 60,
    recordingAudioOutputDeviceId:
      options.recordingAudioOutputDeviceId ??
      defaultSettings.recordingAudioOutputDeviceId,
    recordingMaxStorageGb:
      options.recordingMaxStorageGb ?? defaultSettings.recordingMaxStorageGb,
    editorExportMaxStorageGb:
      options.editorExportMaxStorageGb ??
      defaultSettings.editorExportMaxStorageGb,
    recordingRunQuality: "moderate",
    recorderOverlayIgnoreGameFocus:
      options.recorderOverlayIgnoreGameFocus ??
      defaultSettings.recorderOverlayIgnoreGameFocus,
    poe1ClientTxtPath: setupState.poe1ClientPath ?? "",
    poe2ClientTxtPath: setupState.poe2ClientPath ?? "",
    setupCompleted: setupState.isComplete,
    setupStep: setupState.currentStep,
    setupVersion: 1,
    selectedCaptureProfileId,
    selectedProfileId,
  };
  const sources: CapturePreviewSource[] =
    platform === "linux"
      ? [
          {
            displayId: null,
            height: null,
            id: "portal:desktop",
            kind: "portal",
            name: "System window or screen picker",
            thumbnailDataUrl: null,
            width: null,
          },
        ]
      : [
          {
            displayId: "1",
            height: 1440,
            id: "screen:1:0",
            kind: "screen",
            name: "Screen 1 (Display Model)",
            thumbnailDataUrl: null,
            width: 2560,
          },
          {
            displayId: null,
            height: 1440,
            id: "window:poe2:1",
            kind: "window",
            game: "poe2",
            name: "Path of Exile 2",
            thumbnailDataUrl: null,
            width: 2560,
          },
        ];
  const profile: Profile = options.profile ?? {
    captureTarget: {
      height: 1440,
      id: "1",
      kind: "display",
      label: "Screen 1 (Display Model)",
      width: 2560,
    },
    createdAt: dashboardE2ENow,
    cropRegions: [],
    game: null,
    id: "profile-1",
    name: "PoE 2",
    overlayPlacements: [],
    targetFps: 60,
    updatedAt: dashboardE2ENow,
  };
  const captureProfile: CaptureProfile = {
    captureTarget: profile.captureTarget,
    createdAt: dashboardE2ENow,
    deathClipsEnabled: settings.deathClipsEnabled,
    deathClipSeconds: settings.deathClipSeconds,
    game: "poe2",
    id: "capture-profile-1",
    isDefault: false,
    name: "PoE 2 Capture",
    manualReplayShowPreview: settings.manualReplayShowPreview,
    manualReplaySeconds: settings.manualReplaySeconds,
    recordingAudioInputDeviceId: settings.recordingAudioInputDeviceId,
    recordingAudioOutputDeviceId: settings.recordingAudioOutputDeviceId,
    recordingAutoStartMode: settings.recordingAutoStartMode,
    recordingClipQuality: settings.recordingClipQuality,
    recordingEncoder: settings.recordingEncoder,
    recordingFps: settings.recordingFps,
    recordingHideOverlaysFromRecording:
      settings.recordingHideOverlaysFromRecording,
    recordingHideOverlaysFromRewind: settings.recordingHideOverlaysFromRewind,
    recordingOutputResolution: settings.recordingOutputResolution,
    recordingRunQuality: settings.recordingRunQuality,
    recordingTrackBookmarksInRewind: settings.recordingTrackBookmarksInRewind,
    updatedAt: dashboardE2ENow,
  };
  const recorderStatus: ManagedRecorderStatus = {
    activeSessionDirectory: null,
    available: true,
    bufferActive: false,
    encoder: "hardware_h264",
    error: null,
    fps: 60,
    gameRunning:
      options.recorderGameRunning ??
      (poeProcessState.isRunning && poeProcessState.game === activeGame),
    initialized: true,
    isStartingRecording: false,
    isStoppingRecording: false,
    lastRecordingPath: null,
    outputDirectory: null,
    outputResolution: "native",
    recording: false,
    recordingStartedAt: null,
    runRecordingActive: false,
    runRecordingSession: null,
    runtime: "packaged_obs",
    runtimePath: null,
  };
  const storageInfo: StorageInfo = {
    appInstallationOnStorageDrive: true,
    appInstallationSizeBytes: 100_000_000,
    breakdown: [],
    calculatedAt: dashboardE2ENow,
    databaseOnStorageDrive: true,
    databaseSizeBytes: 1024,
    diskFreeBytes: 900_000_000_000,
    diskTotalBytes: 1_000_000_000_000,
    exportStorageVolumes: [
      {
        diskFreeBytes: 900_000_000_000,
        diskTotalBytes: 1_000_000_000_000,
        exportVideosSizeBytes: 0,
        id: "storage-volume-1",
        isRecordingStorage: true,
        path: "C:/Hinekora Exports",
      },
    ],
    exportVideosUsageTruncated: false,
    recordingUsageTruncated: false,
    recordingsSizeBytes: 0,
    rewindBufferEstimateBytes: 0,
    storagePath: "C:/Hinekora",
    temporarySizeBytes: 0,
    totalTrackedSizeBytes: 1024,
  };

  return {
    activitySessions: options.activitySessions ?? [],
    activitySessionTimelines: options.activitySessionTimelines ?? {},
    appSetupTransitions: options.appSetupTransitions ?? [],
    appSetupValidation: options.appSetupValidation ?? {
      errors: [],
      isValid: true,
    },
    audioOutputState: options.audioOutputState ?? "available",
    audioDevices: {
      input: [{ id: "{mic-1}", label: "Microphone Array" }],
      output: [
        { id: "{speakers-1}", label: "Speakers (Display Audio Device)" },
        { id: "{headset-1}", label: "Headset Output" },
      ],
    },
    auraLocked: options.auraLocked ?? true,
    bookmarks: options.bookmarks ?? [],
    clientLogStatus: {
      activeGame,
      activeGameFocused: options.activeGameFocused ?? true,
      lastError: null,
      path: null,
      watching: false,
    },
    now: dashboardE2ENow,
    platform,
    poeProcessState,
    profile,
    captureProfile,
    recorderOverlayRequested:
      options.recorderOverlayRequested ??
      options.recorderOverlayVisible ??
      false,
    recorderOverlayVisible: options.recorderOverlayVisible ?? false,
    recordingStorageUsage:
      options.recordingStorageUsageDeferred === true
        ? null
        : {
            clipsSizeBytes: 0,
            diskFreeBytes: 900_000_000_000,
            lowDiskSpace: false,
            recordingsSizeBytes: 0,
            exportVideosSizeBytes: 0,
            exportVideosUsageTruncated: false,
            ...options.recordingStorageUsage,
          },
    recordingStorageEstimateDelayMs:
      options.recordingStorageEstimateDelayMs ?? 0,
    recordingStorageEstimateError:
      options.recordingStorageEstimateError ?? null,
    recordingStorageEstimateDurations:
      managedRecordingStorageEstimateDurations.map(
        (duration) => duration.minutes,
      ),
    recordingStorageEstimateResolutions: Object.entries(
      recordingOutputResolutionDimensions,
    ).map(([resolution, dimensions]) => ({
      ...dimensions,
      resolution: resolution as ExplicitRecordingOutputResolution,
    })),
    recorderStatus,
    replayClipDetails: options.replayClipDetails ?? {},
    replayClipOperationDelayMs: options.replayClipOperationDelayMs ?? 0,
    selectedPaths: options.selectedPaths ?? [],
    settings,
    settingsUpdateDelayMs: options.settingsUpdateDelayMs ?? 0,
    setupState,
    sources: options.captureSources ?? sources,
    storageAnalysisAvailability: options.storageAnalysisAvailability ?? "ready",
    storageInfo,
  };
}

async function setupDashboardE2E(
  page: Page,
  options: DashboardE2EOptions = {},
) {
  await page.setViewportSize({ height: 760, width: 1280 });
  captureUnexpectedConsoleErrors(page);
  const initialHash = options.initialHash ?? "/#/";
  await page.exposeFunction(
    "__HINEKORA_NORMALIZE_LEAGUE_SETTINGS_UPDATE__",
    (current: AppSettings, input: AppSettingsUpdate) =>
      normalizeLeagueSettingsUpdate(current, input),
  );
  await page.addInitScript(
    (input: {
      bridgeFactorySource: string;
      fixture: DashboardE2EFixture;
      idleExportLifecycle: ReturnType<typeof createIdleEditorExportLifecycle>;
      leagueCatalog: ReturnType<typeof createE2EPoeLeagueCatalog>;
      poeProcessSnapshotFactoryScript: string;
    }) => {
      const { fixture } = input;
      const unsubscribe = () => undefined;
      const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
      const createBookmarkCategoryCounts = (
        bookmarks: Array<{ category: BookmarkCategory }>,
      ): BookmarkLibraryPage["categoryCounts"] =>
        Array.from(
          bookmarks.reduce((counts, bookmark) => {
            counts.set(
              bookmark.category,
              (counts.get(bookmark.category) ?? 0) + 1,
            );
            return counts;
          }, new Map<BookmarkCategory, number>()),
          ([category, count]) => ({ category, count }),
        );
      const normalizeLeagueSettingsUpdate = (
        window as unknown as {
          __HINEKORA_NORMALIZE_LEAGUE_SETTINGS_UPDATE__: (
            current: AppSettings,
            input: AppSettingsUpdate,
          ) => Promise<AppSettingsUpdate>;
        }
      ).__HINEKORA_NORMALIZE_LEAGUE_SETTINGS_UPDATE__;
      const applyCaptureProfileUpdate = (
        profile: CaptureProfile,
        update: CaptureProfileUpdateInput,
      ): CaptureProfile => {
        const updates = Object.fromEntries(
          Object.entries(update).filter(
            ([key, value]) => key !== "id" && value !== undefined,
          ),
        ) as Partial<CaptureProfile>;

        return {
          ...profile,
          ...updates,
          updatedAt: fixture.now,
        };
      };
      const transparentPixel =
        "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==";
      const createBridgeDomainFactory = Function(
        `"use strict"; return (${input.bridgeFactorySource});`,
      )() as E2EBridgeDomainFactory;
      const createPoeProcessSnapshotFactory = Function(
        input.poeProcessSnapshotFactoryScript,
      )() as () => E2EPoeProcessSnapshotFactory;
      const poeProcessSnapshotFactory = createPoeProcessSnapshotFactory();
      let settings = clone(fixture.settings);
      let audioOutputState = fixture.audioOutputState;
      let appSetupTransitionIndex = 0;
      let appSetupValidation = clone(fixture.appSetupValidation);
      let selectedPathIndex = 0;
      const getCurrentSetupState = (): SetupState => ({
        ...fixture.setupState,
        currentStep: settings.setupStep,
        isComplete: settings.setupCompleted,
        poe1ClientPath: settings.poe1ClientTxtPath || null,
        poe2ClientPath: settings.poe2ClientTxtPath || null,
        selectedGames: clone(settings.installedGames),
      });
      const activitySessions = clone(fixture.activitySessions);
      const activitySessionTimelines = clone(fixture.activitySessionTimelines);
      let bookmarks = clone(fixture.bookmarks);
      const replayClipDetails = clone(fixture.replayClipDetails);
      let recorderStatus = clone(fixture.recorderStatus);
      let storageAnalysisAvailability = fixture.storageAnalysisAvailability;
      let captureMode: ManagedRecorderCaptureMode = "rewind";
      let recorderOverlayRequested = fixture.recorderOverlayRequested;
      let recorderOverlayVisible = fixture.recorderOverlayVisible;
      let auraLocked = fixture.auraLocked;
      let isMaximized = false;
      const profilesById = new Map([
        [fixture.profile.id, clone(fixture.profile)],
      ]);
      const poe1Profile: Profile = {
        ...fixture.profile,
        captureTarget: null,
        game: null,
        id: "profile-poe1",
        name: "PoE 1",
      };
      profilesById.set(poe1Profile.id, clone(poe1Profile));
      const poe1CaptureProfile: CaptureProfile = {
        ...fixture.captureProfile,
        captureTarget: null,
        game: "poe1",
        id: "capture-profile-poe1",
        isDefault: false,
        name: "PoE 1 Capture",
      };
      const defaultPoe1CaptureProfile: CaptureProfile = {
        ...poe1CaptureProfile,
        id: "default-capture-poe1",
        isDefault: true,
        name: "Default PoE Capture",
      };
      const defaultPoe2CaptureProfile: CaptureProfile = {
        ...fixture.captureProfile,
        captureTarget: null,
        id: "default-capture-poe2",
        isDefault: true,
        name: "Default PoE 2 Capture",
      };
      const captureProfilesById = new Map([
        [defaultPoe1CaptureProfile.id, clone(defaultPoe1CaptureProfile)],
        [defaultPoe2CaptureProfile.id, clone(defaultPoe2CaptureProfile)],
        [fixture.captureProfile.id, clone(fixture.captureProfile)],
        [poe1CaptureProfile.id, clone(poe1CaptureProfile)],
      ]);
      const clientLogStatus = clone(fixture.clientLogStatus);
      let poeProcessState = clone(fixture.poeProcessState);
      let poeProcessSnapshot =
        poeProcessSnapshotFactory.createPoeProcessSnapshotFromState(
          poeProcessState,
          settings.activeGame,
        );
      const syncPoeProcessSnapshot = () => {
        poeProcessSnapshot =
          poeProcessSnapshotFactory.createPoeProcessSnapshotFromState(
            poeProcessState,
            settings.activeGame,
          );
      };
      let captureSources = clone(fixture.sources);
      let recordingStorageUsage = clone(fixture.recordingStorageUsage);
      const listeners: {
        nativePreviewClosed?: (requestId: string) => void;
        auraLock?: (locked: boolean) => void;
        captureMode?: (mode: ManagedRecorderCaptureMode) => void;
        captureProfileChanged?: (profiles: CaptureProfile[]) => void;
        captureRefreshRequested?: () => void;
        clipPreviewFullscreen?: (isFullscreen: boolean) => void;
        poeError?: (error: { error: string }) => void;
        poeStart?: (state: PoeProcessSnapshot) => void;
        poeSnapshot?: (state: PoeProcessSnapshot) => void;
        poeStop?: (state: PoeProcessSnapshot) => void;
        profileChanged?: (profiles: Profile[]) => void;
        recorderStatus?: (status: ManagedRecorderStatus) => void;
        recorderVisibility?: (visible: boolean) => void;
        settingsChanged?: (settings: AppSettings) => void;
        storageAnalysisAvailability?: (
          availability: StorageAnalysisAvailability,
        ) => void;
        replayClipOperationProgress?: (progress: {
          operationRequestId: string;
          progress: number;
        }) => void;
        replayClipPreviewProgress?: (progress: {
          clipId: string;
          progress: number;
        }) => void;
        replayClipStatusChanged?: (clip: ReplayClipDetail["clip"]) => void;
        recordingsChanged?: (ids: string[]) => void;
        recordingStorageUsageChanged?: (usage: RecordingStorageUsage) => void;
        recordingStorageUsageRefreshFailed?: (error: string) => void;
        updaterState?: (state: UpdaterState) => void;
      } = {};
      const getRendererSettings = (value: AppSettings) =>
        window.location.hash.startsWith("#/clip-preview-overlay")
          ? {
              clipPreviewInfoAlertDismissed:
                value.clipPreviewInfoAlertDismissed,
              recordingAudioOutputDeviceId: value.recordingAudioOutputDeviceId,
              telemetryCrashReporting: value.telemetryCrashReporting,
            }
          : clone(value);
      let clipPreviewFullscreen = false;
      const calls: DashboardE2ECalls = {
        nativePreviewRequests: [],
        nativePreviewStops: [],
        nativePreviewClosedEvents: [],
        audioDeviceRequests: [],
        auraLockEvents: [],
        bookmarkDeletes: [],
        bookmarkLibraryQueries: [],
        bookmarkUpdates: [],
        captureModeChanges: [],
        captureProfileCreates: [],
        captureProfileDeletes: [],
        captureProfileUpdates: [],
        captureSourceRequests: [],
        captureSourceResponses: [],
        clientLogActiveGames: [],
        clientLogPathUpdates: [],
        clipboardWrites: [],
        duplicatePoeStateEmissions: 0,
        displayMediaConstraints: [],
        preparedDisplayMediaSourceIds: [],
        clipPreviewOverlayWindowActions: [],
        mainWindowActions: [],
        mainWindowOpenEditorClipCalls: [],
        pathSelectionRequests: [],
        profileCreates: [],
        profileDeleteAll: [],
        profileDeletes: [],
        profileDuplicates: [],
        profileSelects: [],
        profileUpdates: [],
        recorderOverlayToggles: 0,
        recorderVisibilityEvents: [],
        updaterCheckCount: 0,
        updaterInstallCount: 0,
        settingsUpdates: [],
        replayClipCopyCalls: [],
        replayClipGetCalls: [],
        replayClipOpenCalls: [],
        replayClipOperationProgressCalls: [],
        replayClipRevealCalls: [],
        replayClipStatusChangedCalls: [],
        replayClipUpdateCalls: [],
        sourceThumbnailRequests: [],
        startBufferCount: 0,
        startRunRecordingCount: 0,
        stopBufferCount: 0,
        stopRunRecordingCount: 0,
        unexpectedBridgeCalls: [],
      };
      const applyAppSetupState = (state: SetupState) => {
        settings = {
          ...settings,
          activeGame: state.isComplete
            ? (state.selectedGames[0] ?? "poe1")
            : settings.activeGame,
          installedGames: clone(state.selectedGames),
          poe1ClientTxtPath: state.poe1ClientPath ?? "",
          poe2ClientTxtPath: state.poe2ClientPath ?? "",
          setupCompleted: state.isComplete,
          setupStep: state.currentStep,
        };
        syncPoeProcessSnapshot();
        listeners.settingsChanged?.(clone(settings));
      };
      const applyNextAppSetupTransition = (
        action: AppSetupE2EAction,
      ): AppSetupResult => {
        const transition = fixture.appSetupTransitions[appSetupTransitionIndex];
        if (!transition || transition.action !== action) {
          calls.unexpectedBridgeCalls.push(`appSetup.${action}:transition`);

          return {
            error: `Unexpected app setup transition: ${action}`,
            success: false,
          };
        }

        appSetupTransitionIndex += 1;
        applyAppSetupState({
          ...getCurrentSetupState(),
          ...clone(transition.state),
        });

        return { success: true };
      };
      Object.defineProperty(window.navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (text: string) => {
            calls.clipboardWrites.push(text);
          },
        },
      });
      const waitForReplayClipOperation = async () => {
        if (fixture.replayClipOperationDelayMs <= 0) {
          return;
        }

        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, fixture.replayClipOperationDelayMs);
        });
      };
      const waitForRecordingStorageEstimate = async () => {
        if (fixture.recordingStorageEstimateDelayMs <= 0) {
          return;
        }

        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, fixture.recordingStorageEstimateDelayMs);
        });
      };
      const createBridgeDomain = <TBridge extends object>(
        domain: string,
        methods: E2EBridgeDomainMethods<TBridge>,
      ): TBridge =>
        createBridgeDomainFactory(
          domain,
          methods,
          calls.unexpectedBridgeCalls,
          "dashboard",
        );
      const emitAuraLock = (locked: boolean) => {
        auraLocked = locked;
        calls.auraLockEvents.push(locked);
        listeners.auraLock?.(locked);
      };
      const sortBookmarks = (
        items: BookmarkLibraryItem[],
        query: BookmarkLibraryQuery,
      ) => {
        const sortBy = query.sortBy ?? "occurredAt";
        const direction = query.sortDirection ?? "desc";
        const multiplier = direction === "asc" ? 1 : -1;

        return [...items].sort((left, right) => {
          const leftValue = left[sortBy];
          const rightValue = right[sortBy];

          return (
            String(leftValue).localeCompare(String(rightValue)) * multiplier
          );
        });
      };
      const listBookmarks = (
        query: BookmarkLibraryQuery = {},
      ): BookmarkLibraryPage => {
        calls.bookmarkLibraryQueries.push(clone(query));
        const scoped = bookmarks.filter((bookmark) => {
          if (query.game && bookmark.sourceGame !== query.game) {
            return false;
          }
          if (query.league && bookmark.sourceLeague !== query.league) {
            return false;
          }

          return true;
        });
        const normalizedSearch = query.search?.toLocaleLowerCase();
        const searched = normalizedSearch
          ? scoped.filter((bookmark) =>
              bookmark.sceneName
                ?.toLocaleLowerCase()
                .includes(normalizedSearch),
            )
          : scoped;
        const filtered = query.category
          ? searched.filter((bookmark) => bookmark.category === query.category)
          : searched;
        const categoryCounts = createBookmarkCategoryCounts(searched);
        const pageIndex = query.pageIndex ?? 0;
        const pageSize = query.pageSize ?? 20;
        const pageStart = pageIndex * pageSize;
        const sorted = sortBookmarks(filtered, query);

        return {
          availableCategories: Array.from(
            new Set(scoped.map((bookmark) => bookmark.category)),
          ),
          availableLeagues: Array.from(
            new Set(
              bookmarks
                .filter((bookmark) =>
                  query.game ? bookmark.sourceGame === query.game : true,
                )
                .map((bookmark) => bookmark.sourceLeague),
            ),
          ),
          categoryCounts,
          items: clone(sorted.slice(pageStart, pageStart + pageSize)),
          pageCount: Math.max(1, Math.ceil(filtered.length / pageSize)),
          pageIndex,
          pageSize,
          sortBy: query.sortBy ?? "occurredAt",
          sortDirection: query.sortDirection ?? "desc",
          totalCount: filtered.length,
        };
      };
      const listRecordingBookmarks = (
        recordingId: string,
        query: RecordingBookmarksQuery = {},
      ): RecordingBookmarksPage => {
        const linked = bookmarks
          .filter((bookmark) => bookmark.activeRecordingId === recordingId)
          .map(
            (bookmark): RecordingBookmark => ({
              ...bookmark,
              durationSeconds: null,
              offsetSeconds: bookmark.activeRecordingOffsetSeconds,
            }),
          );
        const ranged = linked.filter((bookmark) => {
          if (bookmark.offsetSeconds === null) {
            return (
              query.rangeStartSeconds === undefined &&
              query.rangeEndSeconds === undefined
            );
          }
          const endSeconds =
            bookmark.offsetSeconds + (bookmark.durationSeconds ?? 0);
          return (
            (query.rangeStartSeconds === undefined ||
              endSeconds >= query.rangeStartSeconds) &&
            (query.rangeEndSeconds === undefined ||
              bookmark.offsetSeconds <= query.rangeEndSeconds)
          );
        });
        const normalizedSearch = query.search?.toLocaleLowerCase();
        const searched = normalizedSearch
          ? ranged.filter((bookmark) =>
              bookmark.sceneName
                ?.toLocaleLowerCase()
                .includes(normalizedSearch),
            )
          : ranged;
        const filtered = query.category
          ? searched.filter((bookmark) => bookmark.category === query.category)
          : searched;
        const categoryCounts = createBookmarkCategoryCounts(searched);
        const pageIndex = query.pageIndex ?? 0;
        const pageSize = query.pageSize ?? 20;
        const pageStart = pageIndex * pageSize;
        const sortedItems = [...filtered].sort(
          (left, right) =>
            right.occurredAt.localeCompare(left.occurredAt) ||
            (right.offsetSeconds ?? 0) - (left.offsetSeconds ?? 0),
        );
        const timelineItems =
          query.includeTimeline === false
            ? []
            : [...ranged].sort(
                (left, right) =>
                  (left.offsetSeconds ?? 0) - (right.offsetSeconds ?? 0),
              );

        return {
          availableCategories: Array.from(
            new Set(ranged.map((bookmark) => bookmark.category)),
          ) as BookmarkCategory[],
          categoryCounts,
          items: clone(sortedItems.slice(pageStart, pageStart + pageSize)),
          pageCount: Math.max(1, Math.ceil(filtered.length / pageSize)),
          pageIndex,
          pageSize,
          timelineItems: clone(timelineItems),
          timelineItemsTruncated: false,
          totalCount: filtered.length,
        };
      };
      const listActivitySessionBookmarks = (
        activitySessionId: string,
        query: ActivitySessionBookmarksQuery = {},
      ): ActivitySessionBookmarksPage => {
        const activitySessionTimeline =
          activitySessionTimelines[activitySessionId];
        const clipDurationsByBookmarkId = new Map(
          (activitySessionTimeline?.clips ?? [])
            .filter((clip) => clip.bookmarkId)
            .map((clip) => [
              clip.bookmarkId as string,
              clip.durationSeconds ?? clip.targetDurationSeconds,
            ]),
        );
        const sessionStartedAtMilliseconds = Date.parse(
          activitySessionTimeline?.session.startedAt ?? "",
        );
        const sessionStoppedAtMilliseconds = Date.parse(
          activitySessionTimeline?.session.stoppedAt ?? "",
        );
        const sessionDurationSeconds =
          Number.isFinite(sessionStartedAtMilliseconds) &&
          Number.isFinite(sessionStoppedAtMilliseconds)
            ? Math.max(
                0,
                (sessionStoppedAtMilliseconds - sessionStartedAtMilliseconds) /
                  1_000,
              )
            : null;
        const locationCategories = new Set([
          "boss",
          "hideout",
          "map",
          "pinnacle",
          "town",
        ]);
        const locationBookmarks = (activitySessionTimeline?.bookmarks ?? [])
          .filter(
            (bookmark) =>
              bookmark.offsetSeconds !== null &&
              locationCategories.has(bookmark.category),
          )
          .sort(
            (left, right) =>
              (left.offsetSeconds ?? 0) - (right.offsetSeconds ?? 0),
          );
        const locationDurationsByBookmarkId = new Map(
          locationBookmarks.map((bookmark, index) => {
            const nextOffsetSeconds =
              locationBookmarks[index + 1]?.offsetSeconds ??
              sessionDurationSeconds;
            return [
              bookmark.id,
              nextOffsetSeconds === null || bookmark.offsetSeconds === null
                ? null
                : Math.max(0, nextOffsetSeconds - bookmark.offsetSeconds),
            ] as const;
          }),
        );
        const linked = (activitySessionTimeline?.bookmarks ?? [])
          .filter((bookmark) => bookmark.category !== "manual")
          .map((bookmark) => ({
            ...bookmark,
            durationSeconds:
              clipDurationsByBookmarkId.get(bookmark.id) ??
              locationDurationsByBookmarkId.get(bookmark.id) ??
              null,
          }));
        const normalizedSearch = query.search?.toLocaleLowerCase();
        const searched = normalizedSearch
          ? linked.filter((bookmark) =>
              bookmark.sceneName
                ?.toLocaleLowerCase()
                .includes(normalizedSearch),
            )
          : linked;
        const filtered = query.category
          ? searched.filter((bookmark) => bookmark.category === query.category)
          : searched;
        const pageIndex = query.pageIndex ?? 0;
        const pageSize = query.pageSize ?? 20;
        const pageStart = pageIndex * pageSize;
        const sorted = [...filtered].sort(
          (left, right) =>
            right.occurredAt.localeCompare(left.occurredAt) ||
            (right.offsetSeconds ?? 0) - (left.offsetSeconds ?? 0),
        );

        return {
          availableCategories: Array.from(
            new Set(linked.map((bookmark) => bookmark.category)),
          ),
          categoryCounts: createBookmarkCategoryCounts(searched),
          items: clone(sorted.slice(pageStart, pageStart + pageSize)),
          pageCount: Math.max(1, Math.ceil(filtered.length / pageSize)),
          pageIndex,
          pageSize,
          totalCount: filtered.length,
        };
      };
      const sortActivitySessions = (
        items: ActivitySessionLibraryItem[],
        query: ActivitySessionLibraryQuery,
      ) => {
        const sortBy = query.sortBy ?? "startedAt";
        const direction = query.sortDirection ?? "desc";
        const multiplier = direction === "asc" ? 1 : -1;

        return [...items].sort((left, right) => {
          const leftValue = left[sortBy];
          const rightValue = right[sortBy];
          if (typeof leftValue === "number" || typeof rightValue === "number") {
            return (
              (((leftValue ?? Number.NEGATIVE_INFINITY) as number) -
                ((rightValue ?? Number.NEGATIVE_INFINITY) as number)) *
              multiplier
            );
          }

          return (
            String(leftValue ?? "").localeCompare(String(rightValue ?? "")) *
            multiplier
          );
        });
      };
      const listActivitySessions = (
        query: ActivitySessionLibraryQuery = {},
      ): ActivitySessionLibraryPage => {
        const filtered = activitySessions.filter((session) => {
          if (query.game && session.sourceGame !== query.game) {
            return false;
          }
          if (query.league && session.sourceLeague !== query.league) {
            return false;
          }

          return true;
        });
        const pageIndex = query.pageIndex ?? 0;
        const pageSize = query.pageSize ?? 20;
        const pageStart = pageIndex * pageSize;
        const sorted = sortActivitySessions(filtered, query);

        return {
          availableLeagues: Array.from(
            new Set(
              activitySessions
                .filter((session) =>
                  query.game ? session.sourceGame === query.game : true,
                )
                .map((session) => session.sourceLeague),
            ),
          ),
          items: clone(sorted.slice(pageStart, pageStart + pageSize)),
          pageCount: Math.max(1, Math.ceil(filtered.length / pageSize)),
          pageIndex,
          pageSize,
          sortBy: query.sortBy ?? "startedAt",
          sortDirection: query.sortDirection ?? "desc",
          totalCount: filtered.length,
        };
      };
      const emitRecorderVisibility = (visible: boolean) => {
        recorderOverlayVisible = visible;
        calls.recorderVisibilityEvents.push(visible);
        listeners.recorderVisibility?.(visible);
      };
      const updateRecorderStatus = (
        nextStatus: Partial<ManagedRecorderStatus>,
      ) => {
        recorderStatus = { ...recorderStatus, ...nextStatus };
        listeners.recorderStatus?.(clone(recorderStatus));

        return clone(recorderStatus);
      };
      const emptyRecordingPage: RunRecordingLibraryPage = {
        availableLeagues: ["Standard", "Runes of Aldur"],
        items: [],
        pageCount: 0,
        pageIndex: 0,
        pageSize: 20,
        sortBy: "createdAt",
        sortDirection: "desc",
        totalCount: 0,
      };
      let recordingLibraryPage = clone(emptyRecordingPage);
      Object.defineProperty(navigator, "mediaDevices", {
        configurable: true,
        value: {
          getDisplayMedia: async (constraints: DisplayMediaStreamOptions) => {
            calls.displayMediaConstraints.push(clone(constraints));

            return new MediaStream();
          },
        },
      });
      HTMLMediaElement.prototype.play = async function play() {
        return undefined;
      };

      (
        window as unknown as {
          __HINEKORA_DASHBOARD_E2E__: DashboardE2ECalls;
          electron: unknown;
        }
      ).__HINEKORA_DASHBOARD_E2E__ = calls;

      const electron: DashboardE2EElectron = {
        app: createBridgeDomain<DashboardE2EElectron["app"]>("app", {
          platform: fixture.platform,
          getVersion: async () => "0.1.2",
          selectPath: async (input: AppSelectPathInput) => {
            calls.pathSelectionRequests.push(clone(input));
            const selectedPath = fixture.selectedPaths[selectedPathIndex];
            selectedPathIndex += 1;

            return selectedPath ?? null;
          },
        }),
        appSetup: createBridgeDomain<DashboardE2EElectron["appSetup"]>(
          "appSetup",
          {
            advanceStep: async () => applyNextAppSetupTransition("advanceStep"),
            completeSetup: async () =>
              applyNextAppSetupTransition("completeSetup"),
            getSetupState: async () => clone(getCurrentSetupState()),
            goToStep: async (step) => {
              const action = `goToStep:${step}` as const;

              return applyNextAppSetupTransition(action);
            },
            isSetupComplete: async () => settings.setupCompleted,
            validateCurrentStep: async () => clone(appSetupValidation),
          },
        ),
        bookmarks: createBridgeDomain<DashboardE2EElectron["bookmarks"]>(
          "bookmarks",
          {
            createManual: async () => ({
              bookmark: null,
              error: null,
              ok: true,
            }),
            deleteManual: async (bookmarkId) => {
              calls.bookmarkDeletes.push(bookmarkId);
              bookmarks = bookmarks.filter(
                (bookmark) => bookmark.id !== bookmarkId,
              );
            },
            listLibrary: async (query) => listBookmarks(query),
            listActivitySessions: async (query) => listActivitySessions(query),
            listActivitySessionBookmarks: async (activitySessionId, query) =>
              listActivitySessionBookmarks(activitySessionId, query),
            getActivitySessionTimeline: async (activitySessionId) =>
              clone(activitySessionTimelines[activitySessionId] ?? null),
            listRecording: async (recordingId, query) =>
              listRecordingBookmarks(recordingId, query),
            updateManual: async (input) => {
              calls.bookmarkUpdates.push(clone(input));
              bookmarks = bookmarks.map((bookmark) =>
                bookmark.id === input.id
                  ? {
                      ...bookmark,
                      label: input.label,
                      updatedAt: fixture.now,
                    }
                  : bookmark,
              );
            },
          },
        ),
        capturePreview: createBridgeDomain<
          DashboardE2EElectron["capturePreview"]
        >("capturePreview", {
          startNativePreview: async (requestId, freshSelection = false) => {
            calls.nativePreviewRequests.push({ requestId, freshSelection });
            return { ok: true };
          },
          stopNativePreview: async (requestId) => {
            calls.nativePreviewStops.push(requestId);
            window.setTimeout(() => {
              calls.nativePreviewClosedEvents.push(requestId);
              listeners.nativePreviewClosed?.(requestId);
            }, 0);
          },
          onNativePreviewClosed: (callback) => {
            listeners.nativePreviewClosed = callback;
            return () => {
              if (listeners.nativePreviewClosed === callback)
                delete listeners.nativePreviewClosed;
            };
          },
          getSourceThumbnail: async (sourceId: string) => {
            calls.sourceThumbnailRequests.push(sourceId);

            return transparentPixel;
          },
          listSources: async (forceRefresh?: boolean) => {
            calls.captureSourceRequests.push(forceRefresh === true);
            calls.captureSourceResponses.push(
              captureSources.map((source) => source.id),
            );
            if (forceRefresh === true) {
              window.setTimeout(() => {
                calls.duplicatePoeStateEmissions += 1;
                listeners.poeSnapshot?.(clone(poeProcessSnapshot));
              }, 0);
            }

            return clone(captureSources);
          },
          onRefreshRequested: (callback) => {
            listeners.captureRefreshRequested = callback;

            return unsubscribe;
          },
          prepareDisplayMediaSource: async (sourceId: string) => {
            calls.preparedDisplayMediaSourceIds.push(sourceId);
            return true;
          },
        }),
        captureProfiles: createBridgeDomain<
          DashboardE2EElectron["captureProfiles"]
        >("captureProfiles", {
          create: async (input) => {
            const createdProfileId = `capture-profile-${
              captureProfilesById.size + 1
            }`;
            const createdProfile = applyCaptureProfileUpdate(
              {
                ...fixture.captureProfile,
                id: createdProfileId,
                isDefault: false,
                name: input.name,
                game: input.game,
                createdAt: fixture.now,
                updatedAt: fixture.now,
              },
              { ...input, id: createdProfileId },
            );
            calls.captureProfileCreates.push(
              clone({
                ...input,
                id: createdProfile.id,
              }),
            );
            captureProfilesById.set(createdProfile.id, createdProfile);
            listeners.captureProfileChanged?.(
              clone(Array.from(captureProfilesById.values())),
            );

            return clone(createdProfile);
          },
          delete: async (id) => {
            calls.captureProfileDeletes.push(id);
            captureProfilesById.delete(id);
            listeners.captureProfileChanged?.(
              clone(Array.from(captureProfilesById.values())),
            );
          },
          list: async () => clone(Array.from(captureProfilesById.values())),
          onChanged: (callback) => {
            listeners.captureProfileChanged = callback;

            return unsubscribe;
          },
          update: async (input) => {
            calls.captureProfileUpdates.push(clone(input));
            const profile =
              captureProfilesById.get(input.id) ?? fixture.captureProfile;
            const updatedProfile = applyCaptureProfileUpdate(profile, input);
            captureProfilesById.set(input.id, updatedProfile);
            listeners.captureProfileChanged?.(
              clone(Array.from(captureProfilesById.values())),
            );

            return clone(updatedProfile);
          },
        }),
        clientLog: createBridgeDomain<DashboardE2EElectron["clientLog"]>(
          "clientLog",
          {
            getStatus: async () => clone(clientLogStatus),
            onStatusChanged: () => unsubscribe,
            setPath: async (input: ClientLogPathInput) => {
              calls.clientLogPathUpdates.push(clone(input));
              clientLogStatus.activeGame = input.game;
              clientLogStatus.path = input.path;
              clientLogStatus.watching = input.path.length > 0;
              settings = {
                ...settings,
                [input.game === "poe1"
                  ? "poe1ClientTxtPath"
                  : "poe2ClientTxtPath"]: input.path,
              };
              listeners.settingsChanged?.(clone(settings));

              return clone(clientLogStatus);
            },
            setActiveGame: async (input: { game: "poe1" | "poe2" }) => {
              calls.clientLogActiveGames.push(clone(input));
              clientLogStatus.activeGame = input.game;
              settings = { ...settings, activeGame: input.game };
              syncPoeProcessSnapshot();
              listeners.settingsChanged?.(clone(settings));
              listeners.poeSnapshot?.(clone(poeProcessSnapshot));

              return clone(clientLogStatus);
            },
          },
        ),
        diagLog: createBridgeDomain<DashboardE2EElectron["diagLog"]>(
          "diagLog",
          {},
        ),
        editor: createBridgeDomain<DashboardE2EElectron["editor"]>("editor", {
          getExportLifecycle: async () => clone(input.idleExportLifecycle),
          onExportLifecycleChanged: () => unsubscribe,
          onExportProgress: () => unsubscribe,
        }),
        keybinds: createBridgeDomain<DashboardE2EElectron["keybinds"]>(
          "keybinds",
          {
            getStatus: async () => createDefaultKeybindRegistrationStatus(),
            onStatusChanged: () => unsubscribe,
          },
        ),
        mainWindow: createBridgeDomain<DashboardE2EElectron["mainWindow"]>(
          "mainWindow",
          {
            close: async () => {
              calls.mainWindowActions.push("close");
            },
            isMaximized: async () => isMaximized,
            maximize: async () => {
              calls.mainWindowActions.push("maximize");
              isMaximized = true;

              return isMaximized;
            },
            minimize: async () => {
              calls.mainWindowActions.push("minimize");
            },
            unmaximize: async () => {
              calls.mainWindowActions.push("unmaximize");
              isMaximized = false;

              return isMaximized;
            },
            openEditorClip: async (id, options) => {
              calls.mainWindowOpenEditorClipCalls.push({
                id,
                ...(options?.title ? { title: options.title } : {}),
                ...(options?.trim ? { trim: clone(options.trim) } : {}),
              });
            },
            rendererReady: async () => undefined,
          },
        ),
        managedRecorder: createBridgeDomain<
          DashboardE2EElectron["managedRecorder"]
        >("managedRecorder", {
          supportsOverlayCaptureExclusion:
            fixture.platform === "win32" || fixture.platform === "darwin",
          getAudioOutputState: async () => audioOutputState,
          getCaptureMode: async () => captureMode,
          getRecordingStorageEstimates: async ({ configurations }) => {
            await waitForRecordingStorageEstimate();
            if (fixture.recordingStorageEstimateError) {
              throw new Error(fixture.recordingStorageEstimateError);
            }

            return {
              configurations: configurations.map((configuration) => ({
                fps: configuration.fps,
                key: configuration.key,
                quality: configuration.quality,
                requestedEncoder: configuration.encoder,
                rows: fixture.recordingStorageEstimateResolutions
                  .filter(
                    ({ resolution }) =>
                      configuration.resolution === undefined ||
                      resolution === configuration.resolution,
                  )
                  .map(({ height, resolution, width }, resolutionIndex) => ({
                    estimates: fixture.recordingStorageEstimateDurations
                      .filter(
                        (durationMinutes) =>
                          configuration.durationMinutes === undefined ||
                          durationMinutes === configuration.durationMinutes,
                      )
                      .map((durationMinutes) => ({
                        durationMinutes,
                        estimatedBytes:
                          durationMinutes * (resolutionIndex + 1) * 100_000_000,
                      })),
                    height,
                    resolution,
                    width,
                  })),
              })),
            };
          },
          getStatus: async () => clone(recorderStatus),
          listAudioDevices: async (
            options?: ManagedRecorderListAudioDevicesOptions,
          ) => {
            calls.audioDeviceRequests.push(options ? clone(options) : null);

            return clone(fixture.audioDevices);
          },
          onCaptureModeChanged: (callback) => {
            listeners.captureMode = callback;

            return unsubscribe;
          },
          onStatusChanged: (callback) => {
            listeners.recorderStatus = callback;

            return unsubscribe;
          },
          setCaptureMode: async (mode) => {
            calls.captureModeChanges.push(mode);
            captureMode = mode;
            listeners.captureMode?.(mode);

            return mode;
          },
          startBuffer: async () => {
            calls.startBufferCount += 1;
            captureMode = "rewind";

            return updateRecorderStatus({
              bufferActive: true,
              recording: true,
            });
          },
          startRunRecording: async () => {
            calls.startRunRecordingCount += 1;
            captureMode = "session";

            return updateRecorderStatus({
              recording: true,
              runRecordingActive: true,
            });
          },
          stopBuffer: async () => {
            calls.stopBufferCount += 1;

            return updateRecorderStatus({
              bufferActive: false,
              recording: false,
            });
          },
          stopRunRecording: async () => {
            calls.stopRunRecordingCount += 1;

            return updateRecorderStatus({
              recording: false,
              runRecordingActive: false,
            });
          },
        }),
        overlayWindows: createBridgeDomain<
          DashboardE2EElectron["overlayWindows"]
        >("overlayWindows", {
          getRecorderMode: async () => "expanded",
          hideRecorder: async () => {
            recorderOverlayRequested = false;
            emitRecorderVisibility(false);
          },
          hideClipPreview: async () => {
            calls.clipPreviewOverlayWindowActions.push("hideClipPreview");
          },
          onClipPreviewFullscreenChanged: (callback) => {
            listeners.clipPreviewFullscreen = callback;

            return unsubscribe;
          },
          toggleClipPreviewFullscreen: async () => {
            calls.clipPreviewOverlayWindowActions.push(
              "toggleClipPreviewFullscreen",
            );
            clipPreviewFullscreen = !clipPreviewFullscreen;
            listeners.clipPreviewFullscreen?.(clipPreviewFullscreen);

            return clipPreviewFullscreen;
          },
          isAuraLocked: async () => auraLocked,
          isRecorderRequested: async () => recorderOverlayRequested,
          isRecorderVisible: async () => recorderOverlayVisible,
          onAuraAddRequested: () => unsubscribe,
          onAuraLockChanged: (callback) => {
            listeners.auraLock = callback;

            return unsubscribe;
          },
          onRecorderModeChanged: () => unsubscribe,
          onRecorderVisibilityChanged: (callback) => {
            listeners.recorderVisibility = callback;

            return unsubscribe;
          },
          selectCropRegion: async () => null,
          setAuraLocked: async (locked) => {
            emitAuraLock(locked);
          },
          setRecorderMode: async (mode) => mode,
          showAura: async () => undefined,
          showRecorder: async () => {
            recorderOverlayRequested = true;
            emitRecorderVisibility(true);
          },
          toggleRecorder: async () => {
            calls.recorderOverlayToggles += 1;
            recorderOverlayRequested = !recorderOverlayVisible;
            emitRecorderVisibility(recorderOverlayRequested);
          },
        }),
        poeProcess: createBridgeDomain<DashboardE2EElectron["poeProcess"]>(
          "poeProcess",
          {
            getSnapshot: async () => clone(poeProcessSnapshot),
            onError: (callback) => {
              listeners.poeError = callback;

              return unsubscribe;
            },
            onStart: (callback) => {
              listeners.poeStart = callback;

              return unsubscribe;
            },
            onSnapshot: (callback) => {
              listeners.poeSnapshot = callback;

              return unsubscribe;
            },
            onStop: (callback) => {
              listeners.poeStop = callback;

              return unsubscribe;
            },
          },
        ),
        profiles: createBridgeDomain<DashboardE2EElectron["profiles"]>(
          "profiles",
          {
            create: async (input) => {
              const createdProfile: Profile = {
                ...fixture.profile,
                captureTarget: null,
                cropRegions: [],
                game: null,
                id: `profile-${profilesById.size + 1}`,
                name: input.name,
                overlayPlacements: [],
                createdAt: fixture.now,
                updatedAt: fixture.now,
              };
              calls.profileCreates.push(
                clone({
                  game: null,
                  id: createdProfile.id,
                  name: input.name,
                }),
              );
              profilesById.set(createdProfile.id, createdProfile);
              listeners.profileChanged?.(
                clone(Array.from(profilesById.values())),
              );

              return clone(createdProfile);
            },
            delete: async (id) => {
              calls.profileDeletes.push(id);
              const profile = profilesById.get(id);
              if (!profile) {
                throw new Error("Profile not found");
              }
              if (profilesById.size === 1) {
                profilesById.set(id, {
                  ...profile,
                  captureTarget: null,
                  cropRegions: [],
                  game: null,
                  name: "Default Aura Profile",
                  overlayPlacements: [],
                  targetFps: 30,
                  updatedAt: fixture.now,
                });
              } else {
                profilesById.delete(id);
              }
              listeners.profileChanged?.(
                clone(Array.from(profilesById.values())),
              );

              return clone(Array.from(profilesById.values()));
            },
            deleteAll: async (fallbackId) => {
              calls.profileDeleteAll.push(fallbackId);
              const fallback = profilesById.get(fallbackId);
              if (!fallback) {
                throw new Error("Profile not found");
              }
              const reset: Profile = {
                ...fallback,
                captureTarget: null,
                cropRegions: [],
                game: null,
                name: "Default Aura Profile",
                overlayPlacements: [],
                targetFps: 30,
                updatedAt: fixture.now,
              };
              profilesById.clear();
              profilesById.set(reset.id, reset);
              listeners.profileChanged?.([clone(reset)]);

              return [clone(reset)];
            },
            duplicate: async (input) => {
              const source = profilesById.get(input.sourceId);
              if (!source) {
                throw new Error("Profile not found");
              }
              const duplicated: Profile = {
                ...source,
                id: `profile-${profilesById.size + 1}`,
                name: input.name,
                createdAt: fixture.now,
                updatedAt: fixture.now,
              };
              calls.profileDuplicates.push(
                clone({ ...input, id: duplicated.id }),
              );
              profilesById.set(duplicated.id, duplicated);
              listeners.profileChanged?.(
                clone(Array.from(profilesById.values())),
              );

              return clone(duplicated);
            },
            list: async () => clone(Array.from(profilesById.values())),
            onChanged: (callback) => {
              listeners.profileChanged = callback;

              return unsubscribe;
            },
            select: async (id) => {
              calls.profileSelects.push(id);
              settings = { ...settings, selectedProfileId: id };
              listeners.settingsChanged?.(clone(settings));
            },
            update: async (input) => {
              calls.profileUpdates.push(clone(input));
              const profile = profilesById.get(input.id) ?? fixture.profile;
              const updatedProfile: Profile = {
                ...profile,
                captureTarget:
                  input.captureTarget !== undefined
                    ? input.captureTarget
                    : profile.captureTarget,
                cropRegions: input.cropRegions ?? profile.cropRegions,
                game: null,
                name: input.name ?? profile.name,
                overlayPlacements:
                  input.overlayPlacements ?? profile.overlayPlacements,
                targetFps: input.targetFps ?? profile.targetFps,
                updatedAt: fixture.now,
              };
              profilesById.set(input.id, updatedProfile);
              listeners.profileChanged?.(
                clone(Array.from(profilesById.values())),
              );

              return clone(updatedProfile);
            },
          },
        ),
        recordingStorage: createBridgeDomain<
          DashboardE2EElectron["recordingStorage"]
        >("recordingStorage", {
          getRecording: async (recordingId) => {
            const bookmark = bookmarks.find(
              (item) => item.activeRecordingId === recordingId,
            );
            if (!bookmark) {
              return null;
            }

            return {
              mediaUrl: `hinekora-media://run-recording/${recordingId}`,
              recording: {
                createdAt: bookmark.occurredAt,
                durationSeconds: bookmark.activeRecordingDurationSeconds,
                exists: true,
                fileName: `${recordingId}.mp4`,
                framesPerSecond: 60,
                id: recordingId,
                path: `C:/Hinekora/Recordings/${recordingId}.mp4`,
                sizeBytes: 1024 * 1024,
                sourceGame: bookmark.sourceGame,
                sourceLeague: bookmark.sourceLeague,
                startedAt: bookmark.occurredAt,
                stoppedAt: bookmark.updatedAt,
                updatedAt: bookmark.updatedAt,
              },
            };
          },
          getUsage: async () => clone(recordingStorageUsage),
          listRecordingLibrary: async () => clone(recordingLibraryPage),
          onUsageChanged: (callback) => {
            listeners.recordingStorageUsageChanged = callback;

            return unsubscribe;
          },
          onUsageRefreshFailed: (callback) => {
            listeners.recordingStorageUsageRefreshFailed = callback;

            return unsubscribe;
          },
          onRecordingsChanged: (callback) => {
            listeners.recordingsChanged = callback;

            return unsubscribe;
          },
        }),
        replayClips: createBridgeDomain<DashboardE2EElectron["replayClips"]>(
          "replayClips",
          {
            get: async (id) => {
              calls.replayClipGetCalls.push(id);

              return clone(replayClipDetails[id] ?? null);
            },
            listLibrary: async () => ({
              availableLeagues: ["Standard", "Runes of Aldur"],
              items: clone(
                Object.values(replayClipDetails).map((detail) => detail.clip),
              ),
              pageCount: 0,
              pageIndex: 0,
              pageSize: 20,
              sortBy: "createdAt",
              sortDirection: "desc",
              totalCount: 0,
            }),
            onStatusChanged: (callback) => {
              listeners.replayClipStatusChanged = callback;

              return unsubscribe;
            },
            onDeleted: () => unsubscribe,
            copy: async (input) => {
              const nextInput =
                typeof input === "string"
                  ? {
                      id: input,
                      operationRequestId: null,
                      trim: null,
                    }
                  : input;

              calls.replayClipCopyCalls.push(clone(nextInput));
              await waitForReplayClipOperation();

              return { ok: true, cleanupError: null, error: null };
            },
            open: async (id) => {
              calls.replayClipOpenCalls.push(id);

              return { ok: true, cleanupError: null, error: null };
            },
            reveal: async (id) => {
              calls.replayClipRevealCalls.push(id);

              return { ok: true, cleanupError: null, error: null };
            },
            update: async (input) => {
              calls.replayClipUpdateCalls.push(clone(input));
              await waitForReplayClipOperation();

              const nextDetail = replayClipDetails[input.id];
              if (!nextDetail) {
                return {
                  detail: null,
                  error: "Replay clip not found",
                  ok: false,
                };
              }

              if (input.name) {
                const fileName = input.name.endsWith(".mp4")
                  ? input.name
                  : `${input.name}.mp4`;
                nextDetail.clip.fileName = fileName;
                nextDetail.clip.hasMediaFile = true;
              }
              if (input.trim) {
                const durationSeconds = Math.max(
                  0,
                  input.trim.outSeconds - input.trim.inSeconds,
                );
                nextDetail.durationSeconds = durationSeconds;
                nextDetail.clip.durationSeconds = durationSeconds;
                nextDetail.clip.targetDurationSeconds = durationSeconds;
              }

              return { detail: clone(nextDetail), error: null, ok: true };
            },
            onOperationProgress: (callback) => {
              listeners.replayClipOperationProgress = callback;

              return unsubscribe;
            },
            onPreviewProgress: (callback) => {
              listeners.replayClipPreviewProgress = callback;

              return unsubscribe;
            },
          },
        ),
        savedEdits: createBridgeDomain<DashboardE2EElectron["savedEdits"]>(
          "savedEdits",
          {
            listLibrary: async () => ({
              availableLeagues: [],
              globalTotalCount: 0,
              items: [],
              pageCount: 1,
              pageIndex: 0,
              pageSize: 20,
              sortBy: "updatedAt",
              sortDirection: "desc",
              totalCount: 0,
            }),
          },
        ),
        savedVideos: createBridgeDomain<DashboardE2EElectron["savedVideos"]>(
          "savedVideos",
          {
            delete: async () => ({ error: null, ok: true }),
            listLibrary: async () => ({
              isTruncated: false,
              items: [],
              pageCount: 1,
              pageIndex: 0,
              pageSize: 20,
              sortBy: "savedAt",
              sortDirection: "desc",
              totalCount: 0,
            }),
            onLibraryChanged: () => () => undefined,
            open: async () => ({ error: null, ok: true }),
            reveal: async () => ({ error: null, ok: true }),
          },
        ),
        settings: createBridgeDomain<DashboardE2EElectron["settings"]>(
          "settings",
          {
            dismissClipPreviewInfoAlert: async () => {
              settings = {
                ...settings,
                clipPreviewInfoAlertDismissed: true,
              };
              calls.settingsUpdates.push({
                clipPreviewInfoAlertDismissed: true,
              });
              listeners.settingsChanged?.(clone(settings));

              return {
                clipPreviewInfoAlertDismissed: true,
                recordingAudioOutputDeviceId:
                  settings.recordingAudioOutputDeviceId,
                telemetryCrashReporting: settings.telemetryCrashReporting,
              };
            },
            get: async () => getRendererSettings(settings),
            onChanged: (callback) => {
              listeners.settingsChanged = (value) =>
                callback(getRendererSettings(value));

              return unsubscribe;
            },
            update: async (input) => {
              calls.settingsUpdates.push(clone(input));
              if (fixture.settingsUpdateDelayMs > 0) {
                await new Promise<void>((resolve) => {
                  setTimeout(resolve, fixture.settingsUpdateDelayMs);
                });
              }
              const normalizedInput = await normalizeLeagueSettingsUpdate(
                clone(settings),
                clone(input),
              );

              settings = { ...settings, ...normalizedInput };
              syncPoeProcessSnapshot();
              listeners.settingsChanged?.(clone(settings));

              return clone(settings);
            },
          },
        ),
        storage: createBridgeDomain<DashboardE2EElectron["storage"]>(
          "storage",
          {
            getAnalysisAvailability: async () => storageAnalysisAvailability,
            getGameLeagueUsage: async () => [],
            getInfo: async () => clone(fixture.storageInfo),
            onAnalysisAvailabilityChanged: (callback) => {
              listeners.storageAnalysisAvailability = callback;

              return unsubscribe;
            },
            revealPaths: async () => ({
              databasePath:
                "C:\\Users\\E2E\\AppData\\Roaming\\Hinekora\\hinekora.sqlite",
              exportStoragePath:
                settings.editorExportStoragePath ||
                "C:\\Users\\E2E\\Videos\\Hinekora Exports",
              exportStorageVolumes: [],
              storagePath: fixture.storageInfo.storagePath,
            }),
          },
        ),
        stateTransfer: createBridgeDomain<
          DashboardE2EElectron["stateTransfer"]
        >("stateTransfer", { cancelImport: async () => {} }),
        profileWorkflows: createBridgeDomain<
          DashboardE2EElectron["profileWorkflows"]
        >("profileWorkflows", {}),
        updater: createBridgeDomain<DashboardE2EElectron["updater"]>(
          "updater",
          {
            checkForUpdates: async () => {
              calls.updaterCheckCount += 1;
            },
            installUpdate: async () => {
              calls.updaterInstallCount += 1;
              return { success: true };
            },
            getRecentReleases: async () => [],
            onStateChanged: (callback) => {
              listeners.updaterState = callback;

              return unsubscribe;
            },
          },
        ),
        poeLeagues: createBridgeDomain<DashboardE2EElectron["poeLeagues"]>(
          "poeLeagues",
          {
            list: async (game) => clone(input.leagueCatalog[game]),
            onChanged: () => unsubscribe,
            status: async () => ({
              error: null,
              isFetching: false,
              lastSyncedAt: fixture.now,
              provider: "e2e-fixture",
            }),
            userId: async () => ({
              previousUserIds: [],
              userId: "3f886c8b-18cf-4a48-8cdd-6a51cd44c6d5",
            }),
          },
        ),
      };

      (
        window as unknown as {
          electron: DashboardE2EElectron;
        }
      ).electron = electron;
      (
        window as unknown as {
          __HINEKORA_DASHBOARD_E2E_API__: DashboardE2EApi;
        }
      ).__HINEKORA_DASHBOARD_E2E_API__ = {
        setAudioOutputState: (state) => {
          audioOutputState = state;
        },
        emitAuraLockChanged: (locked) => {
          emitAuraLock(locked);
        },
        emitPoeProcessStart: (state) => {
          poeProcessState = clone(state);
          syncPoeProcessSnapshot();
          listeners.poeStart?.(clone(poeProcessSnapshot));
          listeners.captureRefreshRequested?.();
        },
        emitPoeProcessStop: (state) => {
          poeProcessState = clone(
            state ?? {
              isRunning: false,
              processName: "",
            },
          );
          syncPoeProcessSnapshot();
          listeners.poeStop?.(clone(poeProcessSnapshot));
          listeners.captureRefreshRequested?.();
        },
        emitRecordingStorageUsageChanged: (usage) => {
          recordingStorageUsage = clone(usage);
          listeners.recordingStorageUsageChanged?.(clone(usage));
        },
        emitRecordingStorageUsageRefreshFailed: (error) => {
          listeners.recordingStorageUsageRefreshFailed?.(error);
        },
        emitRecordingsChanged: (recordingsPage, ids) => {
          recordingLibraryPage = clone(recordingsPage);
          listeners.recordingsChanged?.(clone(ids));
        },
        emitRecorderOverlayVisibility: (visible) => {
          emitRecorderVisibility(visible);
        },
        emitRecorderStatus: (status) => {
          updateRecorderStatus(status);
        },
        emitStorageAnalysisAvailability: (availability) => {
          storageAnalysisAvailability = availability;
          listeners.storageAnalysisAvailability?.(availability);
        },
        setAppSetupValidation: (validation) => {
          appSetupValidation = clone(validation);
        },
        emitUpdaterState: (state) => {
          listeners.updaterState?.(clone(state));
        },
        emitReplayClipProgress: (progress) => {
          calls.replayClipOperationProgressCalls.push(clone(progress));
          listeners.replayClipOperationProgress?.({
            operationRequestId: progress.operationRequestId,
            progress: progress.progress,
          });
        },
        emitReplayClipPreviewProgress: (progress) => {
          listeners.replayClipPreviewProgress?.(clone(progress));
        },
        emitReplayClipStatusChanged: (clip) => {
          calls.replayClipStatusChangedCalls.push(clip.id);
          listeners.replayClipStatusChanged?.(clone(clip));
        },
        setCaptureSources: (sources) => {
          captureSources = clone(sources);
        },
      };
    },
    {
      bridgeFactorySource: e2eBridgeDomainFactorySource,
      fixture: createDashboardE2EFixture(options),
      idleExportLifecycle: createIdleEditorExportLifecycle(),
      leagueCatalog: createE2EPoeLeagueCatalog(),
      poeProcessSnapshotFactoryScript: e2ePoeProcessSnapshotFactoryScript,
    },
  );

  await page.goto(resolveE2EAppUrl(initialHash));
  if (!options.skipDashboardShellChecks) {
    await expect(
      page.getByRole("heading", { name: "Dashboard" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Live Preview" }),
    ).toBeVisible();
  }
}

async function emitDashboardAuraLockChanged(page: Page, locked: boolean) {
  await page.evaluate((nextLocked) => {
    const e2eWindow = window as unknown as {
      __HINEKORA_DASHBOARD_E2E_API__: DashboardE2EApi;
    };

    e2eWindow.__HINEKORA_DASHBOARD_E2E_API__.emitAuraLockChanged(nextLocked);
  }, locked);
}

async function emitDashboardRecordingStorageUsageChanged(
  page: Page,
  usage: RecordingStorageUsage,
) {
  await page.evaluate((nextUsage) => {
    const e2eWindow = window as unknown as {
      __HINEKORA_DASHBOARD_E2E_API__: DashboardE2EApi;
    };

    e2eWindow.__HINEKORA_DASHBOARD_E2E_API__.emitRecordingStorageUsageChanged(
      nextUsage,
    );
  }, usage);
}

async function emitDashboardRecordingStorageUsageRefreshFailed(
  page: Page,
  error: string,
) {
  await page.evaluate((nextError) => {
    const e2eWindow = window as unknown as {
      __HINEKORA_DASHBOARD_E2E_API__: DashboardE2EApi;
    };

    e2eWindow.__HINEKORA_DASHBOARD_E2E_API__.emitRecordingStorageUsageRefreshFailed(
      nextError,
    );
  }, error);
}

async function getDashboardE2ECalls(page: Page): Promise<DashboardE2ECalls> {
  return page.evaluate(() => {
    const e2eWindow = window as unknown as {
      __HINEKORA_DASHBOARD_E2E__: DashboardE2ECalls;
    };

    return e2eWindow.__HINEKORA_DASHBOARD_E2E__;
  });
}

async function setDashboardAudioOutputState(
  page: Page,
  state: ManagedRecorderAudioOutputState,
) {
  await page.evaluate((nextState) => {
    const e2eWindow = window as unknown as {
      __HINEKORA_DASHBOARD_E2E_API__: DashboardE2EApi;
    };
    e2eWindow.__HINEKORA_DASHBOARD_E2E_API__.setAudioOutputState(nextState);
  }, state);
}

async function emitDashboardRecorderOverlayVisibility(
  page: Page,
  visible: boolean,
) {
  await page.evaluate((nextVisible) => {
    const e2eWindow = window as unknown as {
      __HINEKORA_DASHBOARD_E2E_API__: DashboardE2EApi;
    };

    e2eWindow.__HINEKORA_DASHBOARD_E2E_API__.emitRecorderOverlayVisibility(
      nextVisible,
    );
  }, visible);
}

async function emitDashboardRecorderStatus(
  page: Page,
  status: Partial<ManagedRecorderStatus>,
) {
  await page.evaluate((nextStatus) => {
    const e2eWindow = window as unknown as {
      __HINEKORA_DASHBOARD_E2E_API__: DashboardE2EApi;
    };

    e2eWindow.__HINEKORA_DASHBOARD_E2E_API__.emitRecorderStatus(nextStatus);
  }, status);
}

async function emitDashboardRecordingsChanged(
  page: Page,
  recordingsPage: RunRecordingLibraryPage,
  ids: string[],
) {
  await page.evaluate(
    ({ changedIds, nextPage }) => {
      const e2eWindow = window as unknown as {
        __HINEKORA_DASHBOARD_E2E_API__: DashboardE2EApi;
      };

      e2eWindow.__HINEKORA_DASHBOARD_E2E_API__.emitRecordingsChanged(
        nextPage,
        changedIds,
      );
    },
    { changedIds: ids, nextPage: recordingsPage },
  );
}

async function emitDashboardStorageAnalysisAvailability(
  page: Page,
  availability: StorageAnalysisAvailability,
) {
  await page.evaluate((nextAvailability) => {
    const e2eWindow = window as unknown as {
      __HINEKORA_DASHBOARD_E2E_API__: DashboardE2EApi;
    };

    e2eWindow.__HINEKORA_DASHBOARD_E2E_API__.emitStorageAnalysisAvailability(
      nextAvailability,
    );
  }, availability);
}

async function emitDashboardPoeProcessStart(
  page: Page,
  state: PoeProcessState,
) {
  await page.evaluate((nextState) => {
    const e2eWindow = window as unknown as {
      __HINEKORA_DASHBOARD_E2E_API__: DashboardE2EApi;
    };

    e2eWindow.__HINEKORA_DASHBOARD_E2E_API__.emitPoeProcessStart(nextState);
  }, state);
}

async function emitDashboardPoeProcessStop(
  page: Page,
  state?: PoeProcessState,
) {
  await page.evaluate((nextState) => {
    const e2eWindow = window as unknown as {
      __HINEKORA_DASHBOARD_E2E_API__: DashboardE2EApi;
    };

    e2eWindow.__HINEKORA_DASHBOARD_E2E_API__.emitPoeProcessStop(nextState);
  }, state);
}

async function emitDashboardReplayClipProgress(
  page: Page,
  progress: { operationRequestId: string; progress: number },
) {
  await page.evaluate((nextProgress) => {
    const e2eWindow = window as unknown as {
      __HINEKORA_DASHBOARD_E2E_API__: DashboardE2EApi;
    };

    e2eWindow.__HINEKORA_DASHBOARD_E2E_API__.emitReplayClipProgress(
      nextProgress,
    );
  }, progress);
}

async function emitDashboardReplayClipPreviewProgress(
  page: Page,
  progress: { clipId: string; progress: number },
) {
  await page.evaluate((nextProgress) => {
    const e2eWindow = window as unknown as {
      __HINEKORA_DASHBOARD_E2E_API__: DashboardE2EApi;
    };

    e2eWindow.__HINEKORA_DASHBOARD_E2E_API__.emitReplayClipPreviewProgress(
      nextProgress,
    );
  }, progress);
}

async function emitDashboardReplayClipStatusChanged(
  page: Page,
  clip: ReplayClipDetail["clip"],
) {
  await page.evaluate((nextClip) => {
    const e2eWindow = window as unknown as {
      __HINEKORA_DASHBOARD_E2E_API__: DashboardE2EApi;
    };

    e2eWindow.__HINEKORA_DASHBOARD_E2E_API__.emitReplayClipStatusChanged(
      nextClip,
    );
  }, clip);
}

async function setDashboardCaptureSources(
  page: Page,
  sources: CapturePreviewSource[],
) {
  await page.evaluate((nextSources) => {
    const e2eWindow = window as unknown as {
      __HINEKORA_DASHBOARD_E2E_API__: DashboardE2EApi;
    };

    e2eWindow.__HINEKORA_DASHBOARD_E2E_API__.setCaptureSources(nextSources);
  }, sources);
}

async function setDashboardAppSetupValidation(
  page: Page,
  validation: StepValidationResult,
) {
  await page.evaluate((nextValidation) => {
    const e2eWindow = window as unknown as {
      __HINEKORA_DASHBOARD_E2E_API__: DashboardE2EApi;
    };

    e2eWindow.__HINEKORA_DASHBOARD_E2E_API__.setAppSetupValidation(
      nextValidation,
    );
  }, validation);
}

async function scheduleDashboardCaptureSources(
  page: Page,
  sources: CapturePreviewSource[],
  delayMs: number,
) {
  await page.evaluate(
    ({ delay, nextSources }) => {
      const e2eWindow = window as unknown as {
        __HINEKORA_DASHBOARD_E2E_API__: DashboardE2EApi;
      };

      window.setTimeout(() => {
        e2eWindow.__HINEKORA_DASHBOARD_E2E_API__.setCaptureSources(nextSources);
      }, delay);
    },
    { delay: delayMs, nextSources: sources },
  );
}

async function expectNoUnexpectedDashboardBridgeCalls(page: Page) {
  const unexpectedBridgeCalls = await page.evaluate(() => {
    const e2eWindow = window as unknown as {
      __HINEKORA_DASHBOARD_E2E__?: DashboardE2ECalls;
    };

    return e2eWindow.__HINEKORA_DASHBOARD_E2E__?.unexpectedBridgeCalls ?? [];
  });

  expect(unexpectedBridgeCalls).toEqual([]);
  expect(getUnexpectedConsoleErrors(page)).toEqual([]);
}

export {
  type AppSetupE2ETransition,
  emitDashboardAuraLockChanged,
  emitDashboardPoeProcessStart,
  emitDashboardPoeProcessStop,
  emitDashboardRecorderOverlayVisibility,
  emitDashboardRecorderStatus,
  emitDashboardRecordingStorageUsageChanged,
  emitDashboardRecordingStorageUsageRefreshFailed,
  emitDashboardRecordingsChanged,
  emitDashboardReplayClipPreviewProgress,
  emitDashboardReplayClipProgress,
  emitDashboardReplayClipStatusChanged,
  emitDashboardStorageAnalysisAvailability,
  expectNoUnexpectedDashboardBridgeCalls,
  getDashboardE2ECalls,
  scheduleDashboardCaptureSources,
  setDashboardAppSetupValidation,
  setDashboardAudioOutputState,
  setDashboardCaptureSources,
  setupDashboardE2E,
};

export async function emitDashboardUpdaterState(
  page: Page,
  state: UpdaterState,
): Promise<void> {
  await page.evaluate((update) => {
    const e2eWindow = window as typeof window & {
      __HINEKORA_DASHBOARD_E2E_API__: DashboardE2EApi;
    };
    e2eWindow.__HINEKORA_DASHBOARD_E2E_API__.emitUpdaterState(update);
  }, state);
}
