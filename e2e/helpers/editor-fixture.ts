import { expect, type Locator, type Page } from "@playwright/test";

import type {
  RecordingBookmark,
  RecordingBookmarksPage,
  RecordingBookmarksQuery,
} from "../../main/modules/bookmarks";
import type {
  EditorCreateProjectInput,
  EditorExportInput,
  EditorExportLifecycle,
  EditorExportLifecycleUpdate,
  EditorExportResult,
  EditorMediaAsset,
  EditorMediaAssetPageQuery,
  EditorProject,
  EditorProjectSummary,
  EditorTimelineClip,
  EditorWorkspace,
  EditorWorkspaceQuery,
} from "../../main/modules/editor";
import {
  createEditorProjectPersistedMetadata,
  type EditorProjectSourceLeagueMembership,
} from "../../main/modules/editor/EditorProject.metadata";
import type {
  SavedEditItem,
  SavedEditsLibraryPage,
  SavedEditsLibraryQuery,
  SavedEditsLibrarySortKey,
} from "../../main/modules/saved-edits";
import type {
  SavedVideoItem,
  SavedVideosLibraryQuery,
} from "../../main/modules/saved-videos";
import {
  type AppSettings,
  createDefaultSettings,
  type ManagedRecorderStatus,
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

interface TimelineClipSnapshot {
  durationSeconds: number;
  id: string;
  startSeconds: number;
}

interface EditorE2ECalls {
  cancelExportRequestIds: string[];
  copiedExportIds: string[];
  copyRequests: unknown[];
  createProjectInputs: unknown[];
  debugClipboardWrites: string[];
  deleteAllCount: number;
  deletedProjectIds: string[];
  deletedSavedEditIds: string[];
  deletedSavedVideoIds: string[];
  exportRequests: EditorExportInput[];
  mediaAssetQueries: unknown[];
  revealedClipIds: string[];
  revealedExportIds: string[];
  revealedSavedEditIds: string[];
  openedSavedVideoIds: string[];
  revealedSavedVideoIds: string[];
  recordingBookmarkQueries: Array<{ query: unknown; recordingId: string }>;
  savedEditDeleteAllCount: number;
  savedProjects: EditorProject[];
  settingsUpdates: Array<Record<string, unknown>>;
  unexpectedBridgeCalls: string[];
  workspaceQueries: unknown[];
}

interface EditorE2EFixture {
  assets: {
    deathAsset: EditorMediaAsset;
    manualAsset: EditorMediaAsset;
    mediaAssets: EditorMediaAsset[];
    recordingAsset: EditorMediaAsset;
  };
  emptyProject: EditorProject;
  extraProjects: EditorProject[];
  historyOverflowProject: EditorProject;
  now: string;
  mixedLeagueProject: EditorProject;
  primaryProject: EditorProject;
  recordingBookmarkPages: Record<string, RecordingBookmarksPage>;
  recordingStatus: ManagedRecorderStatus;
  savedEditRecords: EditorE2ESavedEditRecord[];
  savedVideos: SavedVideoItem[];
  secondaryProject: EditorProject;
  settings: AppSettings;
}

type EditorE2EElectron = Window["electron"];

interface EditorE2ESavedEditRecord {
  item: SavedEditItem;
  sourceLeagueMemberships: EditorProjectSourceLeagueMembership[];
}

interface SetupEditorE2EOptions {
  extraAssets?: EditorMediaAsset[];
  extraProjects?: EditorProject[];
  initialRoute?: string;
  manualExportCompletion?: boolean;
  recordingBookmarkPages?: Record<string, RecordingBookmarksPage>;
  settings?: Partial<AppSettings>;
}

const editorE2ENow = "2026-06-25T00:00:00.000Z";

function createEditorE2EFixture(): EditorE2EFixture {
  const recentAssetCreatedAt = new Date().toISOString();
  const deathAsset = createEditorE2EAsset({
    category: "death-clip",
    id: "asset-1",
    kind: "clip",
    name: "asset-1.mp4",
    subtitle: "Death clip - Standard",
  });
  const manualAsset = createEditorE2EAsset({
    category: "manual-replay",
    id: "manual-1",
    kind: "clip",
    name: "manual-1.mp4",
    subtitle: "Manual replay - Standard",
  });
  const recordingAsset = createEditorE2EAsset({
    category: "recording",
    id: "recording-1",
    kind: "recording",
    name: "recording-1.mp4",
    subtitle: "Recording - Standard",
  });
  const runesDeathAsset = createEditorE2EAsset({
    category: "death-clip",
    id: "asset-runes",
    kind: "clip",
    name: "asset-runes.mp4",
    sourceLeague: "Runes of Aldur",
    subtitle: "Death clip - Runes of Aldur",
  });
  const extraDeathAssets = Array.from({ length: 6 }, (_, index) =>
    createEditorE2EAsset({
      category: "death-clip",
      ...(index === 0 ? { createdAt: recentAssetCreatedAt } : {}),
      id: `asset-${index + 2}`,
      kind: "clip",
      name: `asset-${index + 2}.mp4`,
      subtitle: "Death clip - Standard",
    }),
  );
  const mediaAssets = [
    deathAsset,
    ...extraDeathAssets,
    runesDeathAsset,
    manualAsset,
    recordingAsset,
  ];
  const primaryProject = createEditorE2EProject({
    asset: deathAsset,
    clips: [
      createEditorE2EClip(deathAsset, {
        durationSeconds: 1,
        id: "timeline-c",
        startSeconds: 4,
      }),
      createEditorE2EClip(deathAsset, {
        durationSeconds: 2,
        id: "timeline-b",
        startSeconds: 1,
      }),
      createEditorE2EClip(deathAsset, {
        durationSeconds: 2,
        id: "timeline-a",
        startSeconds: 0,
      }),
    ],
    id: "project-1",
    title: "asset-1.mp4 edit",
  });
  const secondaryProject = createEditorE2EProject({
    asset: deathAsset,
    clips: [
      createEditorE2EClip(deathAsset, {
        durationSeconds: 3,
        id: "timeline-second",
        startSeconds: 0,
      }),
    ],
    id: "project-2",
    title: "secondary.mp4 edit",
  });
  const mixedLeagueProject = createEditorE2EProject({
    asset: deathAsset,
    assets: [deathAsset, runesDeathAsset],
    clips: [
      createEditorE2EClip(deathAsset, {
        durationSeconds: 3,
        id: "timeline-mixed-standard",
        startSeconds: 0,
      }),
      createEditorE2EClip(runesDeathAsset, {
        durationSeconds: 3,
        id: "timeline-mixed-runes",
        startSeconds: 3,
      }),
    ],
    id: "project-mixed-league",
    title: "mixed league edit",
  });
  const emptyProject = createEditorE2EProject({
    asset: deathAsset,
    clips: [],
    id: "project-empty",
    title: "Untitled edit",
  });
  const historyOverflowProject = {
    ...createEditorE2EProject({
      asset: deathAsset,
      clips: [
        createEditorE2EClip(deathAsset, {
          durationSeconds: 3,
          id: "timeline-history-overflow",
          startSeconds: 0,
        }),
      ],
      id: "project-history-overflow",
      title: "history overflow edit",
    }),
    history: {
      editCount: 51,
      labels: Array.from(
        { length: 51 },
        (_, index) => `History edit ${index + 1}`,
      ),
      subtitles: Array.from(
        { length: 51 },
        (_, index) => `asset-${index + 1}.mp4`,
      ),
    },
  };

  return {
    assets: {
      deathAsset,
      manualAsset,
      mediaAssets,
      recordingAsset,
    },
    emptyProject,
    extraProjects: [],
    historyOverflowProject,
    mixedLeagueProject,
    now: editorE2ENow,
    primaryProject,
    recordingBookmarkPages: {},
    recordingStatus: {
      activeSessionDirectory: null,
      available: true,
      bufferActive: false,
      encoder: "hardware_h264",
      error: null,
      fps: 60,
      gameRunning: false,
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
    },
    savedEditRecords: [
      primaryProject,
      secondaryProject,
      mixedLeagueProject,
      historyOverflowProject,
    ].map(createEditorE2ESavedEditRecord),
    savedVideos: [
      {
        fileName: "boss-kill.mp4",
        id: "a".repeat(64),
        savedAt: editorE2ENow,
        sizeBytes: 12_582_912,
        sourceProjectId: primaryProject.id,
      },
    ],
    secondaryProject,
    settings: {
      ...createDefaultSettings(),
      activeGame: "poe2",
      activeLeague: "Standard",
      installedGames: ["poe2"],
      poe2MediaLibraryLeague: "Standard",
      telemetryCrashReporting: false,
      poe2SelectedLeague: "Standard",
      setupCompleted: true,
      setupStep: 3,
      setupVersion: 1,
    },
  };
}

function createEditorE2ESavedEditRecord(
  project: EditorProject,
): EditorE2ESavedEditRecord {
  const metadata = createEditorProjectPersistedMetadata(project);

  return {
    item: {
      ...createEditorE2EProjectSummary(project),
      historyEditCount: metadata.historyEditCount,
      sizeBytes: metadata.sourceSizeBytes,
      sourceGame: metadata.sourceGame,
      sourceLeague: metadata.sourceLeague,
    },
    sourceLeagueMemberships: metadata.sourceLeagueMemberships,
  };
}

function createEditorE2EProjectSummary(
  project: EditorProject,
): EditorProjectSummary {
  return {
    clipCount: project.tracks.reduce(
      (clipCount, track) => clipCount + track.clips.length,
      0,
    ),
    createdAt: project.createdAt,
    durationSeconds: project.durationSeconds,
    id: project.id,
    title: project.title,
    updatedAt: project.updatedAt,
  };
}

function createEditorE2EAsset(input: {
  category: EditorMediaAsset["category"];
  createdAt?: string;
  id: string;
  kind: EditorMediaAsset["kind"];
  name: string;
  sourceGame?: EditorMediaAsset["sourceGame"];
  sourceLeague?: string;
  subtitle: string;
}): EditorMediaAsset {
  return {
    assetKey: `${input.kind}:${input.id}`,
    category: input.category,
    createdAt: input.createdAt ?? editorE2ENow,
    durationSeconds: 10,
    exists: true,
    framesPerSecond: 60,
    id: input.id,
    kind: input.kind,
    mediaUrl:
      input.kind === "clip"
        ? `hinekora-media://replay-clip/${input.id}`
        : `hinekora-media://run-recording/${input.id}`,
    name: input.name,
    sizeBytes: 1024,
    sourceGame: input.sourceGame ?? "poe2",
    sourceLeague: input.sourceLeague ?? "Standard",
    status: "ready",
    subtitle: input.subtitle,
  };
}

function createEditorE2EClip(
  asset: EditorMediaAsset,
  input: {
    durationSeconds: number;
    id: string;
    startSeconds: number;
  },
): EditorTimelineClip {
  return {
    assetKey: asset.assetKey,
    color: "primary",
    durationSeconds: input.durationSeconds,
    id: input.id,
    inSeconds: 0,
    mediaUrl: asset.mediaUrl,
    name: asset.name,
    outSeconds: input.durationSeconds,
    playbackRate: 1,
    sourceInSeconds: 0,
    sourceOutSeconds: 10,
    startSeconds: input.startSeconds,
    trackId: "video-track",
  };
}

function createEditorE2EProject(input: {
  asset: EditorMediaAsset;
  assets?: EditorMediaAsset[];
  clips: EditorTimelineClip[];
  id: string;
  title: string;
}): EditorProject {
  const assets = input.assets ?? [input.asset];
  const sourceGame = resolveCommonEditorE2EAssetValue(
    assets.map((asset) => asset.sourceGame),
  );
  const sourceLeague = resolveCommonEditorE2EAssetValue(
    assets.map((asset) => asset.sourceLeague),
  );

  return {
    activeClipId: null,
    assets,
    createdAt: editorE2ENow,
    durationSeconds: input.clips.reduce(
      (duration, clip) =>
        Math.max(duration, clip.startSeconds + clip.durationSeconds),
      0,
    ),
    id: input.id,
    selectedAssetKey: input.asset.assetKey,
    sourceGame,
    sourceLeague,
    title: input.title,
    tracks: [
      {
        clips: input.clips,
        id: "video-track",
        kind: "video",
        label: "Video",
      },
    ],
    updatedAt: editorE2ENow,
  };
}

function resolveCommonEditorE2EAssetValue<TValue extends string>(
  values: TValue[],
): TValue | null {
  const firstValue = values[0];
  if (!firstValue) {
    return null;
  }

  return values.every((value) => value === firstValue) ? firstValue : null;
}

async function setupEditorE2E(page: Page, options: SetupEditorE2EOptions = {}) {
  await page.setViewportSize({ height: 760, width: 1280 });
  captureUnexpectedConsoleErrors(page);
  const fixture = createEditorE2EFixture();
  fixture.settings = { ...fixture.settings, ...options.settings };
  fixture.assets.mediaAssets.push(...(options.extraAssets ?? []));
  fixture.extraProjects = options.extraProjects ?? [];
  fixture.recordingBookmarkPages = options.recordingBookmarkPages ?? {};
  fixture.savedEditRecords.push(
    ...fixture.extraProjects.map(createEditorE2ESavedEditRecord),
  );
  const idleExportLifecycle = createIdleEditorExportLifecycle();
  await page.exposeFunction(
    "__HINEKORA_E2E_CREATE_SAVED_EDIT_RECORD__",
    (project: EditorProject) => createEditorE2ESavedEditRecord(project),
  );
  await page.addInitScript(
    (input: {
      bridgeFactorySource: string;
      fixture: EditorE2EFixture;
      idleExportLifecycle: EditorExportLifecycle;
      leagueCatalog: ReturnType<typeof createE2EPoeLeagueCatalog>;
      manualExportCompletion: boolean;
      poeProcessSnapshotFactoryScript: string;
    }) => {
      const { fixture } = input;
      const { deathAsset, manualAsset, mediaAssets, recordingAsset } =
        fixture.assets;
      const {
        emptyProject,
        extraProjects,
        historyOverflowProject,
        mixedLeagueProject,
        now,
        primaryProject,
        recordingBookmarkPages,
        recordingStatus,
      } = fixture;
      const settings = { ...fixture.settings };
      let settingsChangedListener: ((settings: AppSettings) => void) | null =
        null;
      let savedVideosChangedListener: (() => void) | null = null;
      let exportLifecycleChangedListener:
        | ((lifecycle: EditorExportLifecycleUpdate) => void)
        | null = null;
      const cancelledExportRequestIds = new Set<string>();
      let completePendingExport: (() => void) | null = null;
      let exportCompletionRequested = false;
      const secondaryProject = fixture.secondaryProject;
      const unsubscribe = () => undefined;
      const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
      const exportLifecycleStorageKey = "hinekora-e2e-editor-export-lifecycle";
      const idleExportLifecycle = clone(input.idleExportLifecycle);
      (
        window as unknown as {
          __HINEKORA_E2E_COMPLETE_EDITOR_EXPORT__: () => void;
        }
      ).__HINEKORA_E2E_COMPLETE_EDITOR_EXPORT__ = () => {
        if (completePendingExport) {
          completePendingExport();
          completePendingExport = null;
        } else {
          exportCompletionRequested = true;
        }
      };
      const getExportLifecycle = (): EditorExportLifecycle => {
        const storedLifecycle = window.sessionStorage.getItem(
          exportLifecycleStorageKey,
        );

        return storedLifecycle
          ? (JSON.parse(storedLifecycle) as EditorExportLifecycle)
          : idleExportLifecycle;
      };
      const setExportLifecycle = (
        lifecycle: EditorExportLifecycle,
        lifecycleUpdate: EditorExportLifecycleUpdate = lifecycle,
      ) => {
        window.sessionStorage.setItem(
          exportLifecycleStorageKey,
          JSON.stringify(lifecycle),
        );
        exportLifecycleChangedListener?.(clone(lifecycleUpdate));
      };
      const createBridgeDomainFactory = Function(
        `"use strict"; return (${input.bridgeFactorySource});`,
      )() as E2EBridgeDomainFactory;
      const createPoeProcessSnapshotFactory = Function(
        input.poeProcessSnapshotFactoryScript,
      )() as () => E2EPoeProcessSnapshotFactory;
      const poeProcessSnapshotFactory = createPoeProcessSnapshotFactory();
      const createSavedEditRecord = (project: EditorProject) =>
        (
          window as unknown as {
            __HINEKORA_E2E_CREATE_SAVED_EDIT_RECORD__: (
              project: EditorProject,
            ) => Promise<EditorE2ESavedEditRecord>;
          }
        ).__HINEKORA_E2E_CREATE_SAVED_EDIT_RECORD__(clone(project));
      const projectsById = new Map([
        [primaryProject.id, primaryProject],
        [secondaryProject.id, secondaryProject],
        [mixedLeagueProject.id, mixedLeagueProject],
        [historyOverflowProject.id, historyOverflowProject],
        ...extraProjects.map((project) => [project.id, project] as const),
      ]);
      const savedEditRecordsById = new Map(
        fixture.savedEditRecords.map((record) => [record.item.id, record]),
      );
      const createProjectSummary = (
        project: EditorProject,
      ): EditorProjectSummary => ({
        clipCount: project.tracks.reduce(
          (clipCount, track) => clipCount + track.clips.length,
          0,
        ),
        createdAt: project.createdAt,
        durationSeconds: project.durationSeconds,
        id: project.id,
        title: project.title,
        updatedAt: project.updatedAt,
      });
      const compareSavedEditItems = (
        first: SavedEditItem,
        second: SavedEditItem,
        sortBy: SavedEditsLibrarySortKey,
      ) => {
        const firstValue = first[sortBy];
        const secondValue = second[sortBy];
        if (typeof firstValue === "number" && typeof secondValue === "number") {
          return firstValue - secondValue;
        }

        return String(firstValue).localeCompare(String(secondValue));
      };
      const listSavedEdits = (
        query: SavedEditsLibraryQuery = {},
      ): SavedEditsLibraryPage => {
        const pageIndex = query.pageIndex ?? 0;
        const pageSize = query.pageSize ?? 20;
        const sortBy = query.sortBy ?? "updatedAt";
        const sortDirection = query.sortDirection ?? "desc";
        const records = Array.from(savedEditRecordsById.values())
          .filter((record) =>
            record.sourceLeagueMemberships.some(
              (membership) =>
                (!query.game || membership.sourceGame === query.game) &&
                (!query.league || membership.sourceLeague === query.league),
            ),
          )
          .sort((first, second) => {
            const multiplier = sortDirection === "asc" ? 1 : -1;

            return (
              compareSavedEditItems(first.item, second.item, sortBy) *
                multiplier || first.item.id.localeCompare(second.item.id)
            );
          });
        const items = records.map((record) => record.item);
        const availableLeagues = Array.from(
          new Set(
            Array.from(savedEditRecordsById.values())
              .flatMap((record) => record.sourceLeagueMemberships)
              .filter(
                (membership) =>
                  !query.game || membership.sourceGame === query.game,
              )
              .map((membership) => membership.sourceLeague),
          ),
        ).sort((first, second) => first.localeCompare(second));

        return {
          availableLeagues,
          globalTotalCount: savedEditRecordsById.size,
          items: clone(
            items.slice(pageIndex * pageSize, pageIndex * pageSize + pageSize),
          ),
          pageCount: Math.max(1, Math.ceil(items.length / pageSize)),
          pageIndex,
          pageSize,
          sortBy,
          sortDirection,
          totalCount: items.length,
        };
      };
      const listEditorMediaAssets = (query: EditorMediaAssetPageQuery) => {
        const pageIndex = query.pageIndex ?? 0;
        const pageSize = query.pageSize ?? 5;
        const includeAssetOrder = query.includeAssetKeys
          ? new Map(
              query.includeAssetKeys.map((assetKey, index) => [
                assetKey,
                index,
              ]),
            )
          : null;
        const items = mediaAssets
          .filter((asset) => {
            if (asset.category !== query.category) {
              return false;
            }
            if (asset.kind === "clip" && (!asset.exists || !asset.mediaUrl)) {
              return false;
            }
            if (includeAssetOrder) {
              return includeAssetOrder.has(asset.assetKey);
            }
            if (asset.sourceGame !== query.game) {
              return false;
            }
            if (query.league && asset.sourceLeague !== query.league) {
              return false;
            }
            if (query.excludeAssetKeys?.includes(asset.assetKey)) {
              return false;
            }
            if (
              query.createdAfter &&
              Date.parse(asset.createdAt) < Date.parse(query.createdAfter)
            ) {
              return false;
            }

            return true;
          })
          .sort((first, second) =>
            includeAssetOrder
              ? (includeAssetOrder.get(first.assetKey) ??
                  Number.MAX_SAFE_INTEGER) -
                (includeAssetOrder.get(second.assetKey) ??
                  Number.MAX_SAFE_INTEGER)
              : Date.parse(second.createdAt) - Date.parse(first.createdAt),
          );

        return {
          items: clone(
            items.slice(pageIndex * pageSize, pageIndex * pageSize + pageSize),
          ),
          pageCount: Math.max(1, Math.ceil(items.length / pageSize)),
          pageIndex,
          pageSize,
          totalCount: items.length,
        };
      };
      const state = {
        cancelExportRequestIds: [] as string[],
        copiedExportIds: [] as string[],
        copyRequests: [] as unknown[],
        createProjectInputs: [] as unknown[],
        debugClipboardWrites: [] as string[],
        currentProjectId: primaryProject.id,
        deleteAllCount: 0,
        deletedProjectIds: [] as string[],
        deletedSavedEditIds: [] as string[],
        deletedSavedVideoIds: [] as string[],
        exportRequests: [] as EditorExportInput[],
        mediaAssetQueries: [] as unknown[],
        revealedClipIds: [] as string[],
        revealedExportIds: [] as string[],
        revealedSavedEditIds: [] as string[],
        openedSavedVideoIds: [] as string[],
        revealedSavedVideoIds: [] as string[],
        recordingBookmarkQueries: [] as Array<{
          query: unknown;
          recordingId: string;
        }>,
        savedEditDeleteAllCount: 0,
        savedProjects: [] as EditorProject[],
        settingsUpdates: [] as Record<string, unknown>[],
        unexpectedBridgeCalls: [] as string[],
        workspaceQueries: [] as unknown[],
      };
      const savedVideoItems = clone(fixture.savedVideos);
      const createWorkspace = (
        project = projectsById.get(state.currentProjectId),
      ): EditorWorkspace => ({
        assets: [deathAsset, manualAsset, recordingAsset],
        hasMoreProjects: false,
        project: project ?? emptyProject,
        projects: Array.from(projectsById.values()).map(createProjectSummary),
      });
      const createBridgeDomain = <TBridge extends object>(
        domain: string,
        methods: E2EBridgeDomainMethods<TBridge>,
      ): TBridge =>
        createBridgeDomainFactory(
          domain,
          methods,
          state.unexpectedBridgeCalls,
          "editor",
        );

      const playbackFrames = new WeakMap<
        HTMLMediaElement,
        { frameId: number | null; lastMs: number }
      >();
      const stopPlaybackClock = (media: HTMLMediaElement) => {
        const playback = playbackFrames.get(media);
        if (playback?.frameId !== null && playback?.frameId !== undefined) {
          window.cancelAnimationFrame(playback.frameId);
        }
        playbackFrames.delete(media);
      };
      HTMLMediaElement.prototype.play = async function play() {
        if (playbackFrames.has(this)) {
          return;
        }

        const playback: { frameId: number | null; lastMs: number } = {
          frameId: null,
          lastMs: performance.now(),
        };
        playbackFrames.set(this, playback);

        const advancePlayback = (nowMs: number) => {
          const currentPlayback = playbackFrames.get(this);
          if (!currentPlayback) {
            return;
          }

          const elapsedSeconds =
            Math.max(0, nowMs - currentPlayback.lastMs) / 1_000;
          currentPlayback.lastMs = nowMs;
          this.currentTime += elapsedSeconds;
          this.dispatchEvent(new Event("timeupdate"));
          currentPlayback.frameId =
            window.requestAnimationFrame(advancePlayback);
        };

        playback.frameId = window.requestAnimationFrame(advancePlayback);
      };
      HTMLMediaElement.prototype.pause = function pause() {
        stopPlaybackClock(this);
      };
      Object.defineProperty(window.navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (text: string) => {
            state.debugClipboardWrites.push(text);
          },
        },
      });
      (
        window as unknown as {
          __HINEKORA_E2E__: typeof state;
          electron: unknown;
        }
      ).__HINEKORA_E2E__ = state;
      const electron: EditorE2EElectron = {
        app: createBridgeDomain<EditorE2EElectron["app"]>("app", {
          platform: "win32",
          getVersion: async () => "0.1.1",
        }),
        appSetup: createBridgeDomain<EditorE2EElectron["appSetup"]>(
          "appSetup",
          {
            isSetupComplete: async () => true,
            getSetupState: async () => ({
              currentStep: 3,
              isComplete: true,
              poe1ClientPath: null,
              poe2ClientPath: null,
              selectedGames: ["poe2"],
            }),
          },
        ),
        bookmarks: createBridgeDomain<EditorE2EElectron["bookmarks"]>(
          "bookmarks",
          {
            createManual: async () => ({
              bookmark: null,
              error: null,
              ok: true,
            }),
            deleteManual: async () => undefined,
            listLibrary: async () => ({
              availableCategories: [],
              availableLeagues: [],
              categoryCounts: [],
              items: [],
              pageCount: 1,
              pageIndex: 0,
              pageSize: 20,
              sortBy: "occurredAt",
              sortDirection: "desc",
              totalCount: 0,
            }),
            listRecording: async (
              recordingId: string,
              query: RecordingBookmarksQuery = {},
            ) => {
              state.recordingBookmarkQueries.push({
                query: clone(query),
                recordingId,
              });
              const page = recordingBookmarkPages[recordingId];
              if (page) {
                const ranged = page.timelineItems.filter((bookmark) => {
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
                  ? searched.filter(
                      (bookmark) => bookmark.category === query.category,
                    )
                  : searched;
                const pageIndex = query.pageIndex ?? 0;
                const pageSize = query.pageSize ?? 10;
                const pageStart = pageIndex * pageSize;
                const sorted = [...filtered].sort(
                  (left, right) =>
                    right.occurredAt.localeCompare(left.occurredAt) ||
                    (right.offsetSeconds ?? 0) - (left.offsetSeconds ?? 0),
                );
                const categoryCounts = Array.from(
                  searched.reduce((counts, bookmark) => {
                    counts.set(
                      bookmark.category,
                      (counts.get(bookmark.category) ?? 0) + 1,
                    );
                    return counts;
                  }, new Map<RecordingBookmark["category"], number>()),
                  ([category, count]) => ({ category, count }),
                );

                return {
                  availableCategories: Array.from(
                    new Set(ranged.map((bookmark) => bookmark.category)),
                  ),
                  categoryCounts,
                  items: clone(sorted.slice(pageStart, pageStart + pageSize)),
                  pageCount: Math.max(1, Math.ceil(filtered.length / pageSize)),
                  pageIndex,
                  pageSize,
                  timelineItems:
                    query.includeTimeline === false ? [] : clone(ranged),
                  timelineItemsTruncated: page.timelineItemsTruncated,
                  totalCount: filtered.length,
                };
              }

              return {
                availableCategories: [],
                categoryCounts: [],
                items: [],
                pageCount: 1,
                pageIndex: query.pageIndex ?? 0,
                pageSize: query.pageSize ?? 10,
                timelineItems: [],
                timelineItemsTruncated: false,
                totalCount: 0,
              };
            },
            updateManual: async () => undefined,
          },
        ),
        capturePreview: createBridgeDomain<EditorE2EElectron["capturePreview"]>(
          "capturePreview",
          {
            onRefreshRequested: () => unsubscribe,
          },
        ),
        captureProfiles: createBridgeDomain<
          EditorE2EElectron["captureProfiles"]
        >("captureProfiles", {
          list: async () => [],
          onChanged: () => unsubscribe,
        }),
        poeLeagues: createBridgeDomain<EditorE2EElectron["poeLeagues"]>(
          "poeLeagues",
          {
            list: async (game) => clone(input.leagueCatalog[game]),
            onChanged: () => unsubscribe,
            status: async () => ({
              error: null,
              isFetching: false,
              lastSyncedAt: now,
              provider: "e2e-fixture",
            }),
          },
        ),
        clientLog: createBridgeDomain<EditorE2EElectron["clientLog"]>(
          "clientLog",
          {
            getStatus: async () => ({
              activeGame: "poe2",
              activeGameFocused: null,
              lastError: null,
              path: null,
              watching: false,
            }),
            onStatusChanged: () => unsubscribe,
          },
        ),
        diagLog: createBridgeDomain<EditorE2EElectron["diagLog"]>(
          "diagLog",
          {},
        ),
        editor: createBridgeDomain<EditorE2EElectron["editor"]>("editor", {
          cancelExport: async ({ exportRequestId }) => {
            state.cancelExportRequestIds.push(exportRequestId);
            cancelledExportRequestIds.add(exportRequestId);
            completePendingExport?.();
            completePendingExport = null;
            exportCompletionRequested = false;
            setExportLifecycle(idleExportLifecycle);

            return { cancelled: true };
          },
          copyExport: async (exportId: string) => {
            state.copiedExportIds.push(exportId);

            return { error: null, ok: true };
          },
          copyProjectToClipboard: async (input: unknown) => {
            state.copyRequests.push(clone(input));

            return { error: null, ok: true };
          },
          createProject: async (input: EditorCreateProjectInput = {}) => {
            state.createProjectInputs.push(clone(input));
            const project = {
              ...emptyProject,
              id: `project-new-${state.createProjectInputs.length}`,
            };
            state.currentProjectId = project.id;
            projectsById.set(project.id, project);
            savedEditRecordsById.set(
              project.id,
              await createSavedEditRecord(project),
            );

            return clone(project);
          },
          deleteAllProjects: async () => {
            state.deleteAllCount += 1;
            projectsById.clear();
            savedEditRecordsById.clear();
            state.currentProjectId = emptyProject.id;

            return clone(createWorkspace(emptyProject));
          },
          deleteProject: async (projectId: string) => {
            state.deletedProjectIds.push(projectId);
            projectsById.delete(projectId);
            savedEditRecordsById.delete(projectId);
            state.currentProjectId =
              Array.from(projectsById.values())[0]?.id ?? emptyProject.id;

            return clone(
              createWorkspace(
                projectsById.get(state.currentProjectId) ?? emptyProject,
              ),
            );
          },
          dismissExport: async () => {
            if (getExportLifecycle().status !== "exporting") {
              setExportLifecycle(idleExportLifecycle);
            }
          },
          exportProject: async (exportInput: EditorExportInput) => {
            state.exportRequests.push(clone(exportInput));
            const exportProject = clone(exportInput.project);
            state.savedProjects.push(exportProject);
            state.currentProjectId = exportProject.id;
            projectsById.set(exportProject.id, exportProject);
            savedEditRecordsById.set(
              exportProject.id,
              await createSavedEditRecord(exportProject),
            );
            const previewClips = exportProject.tracks
              .flatMap((track) => track.clips)
              .filter(
                (clip): clip is typeof clip & { mediaUrl: string } =>
                  typeof clip.mediaUrl === "string" && clip.mediaUrl.length > 0,
              )
              .map((clip) => ({
                durationSeconds: clip.durationSeconds,
                id: clip.id,
                inSeconds: clip.inSeconds,
                mediaUrl: clip.mediaUrl,
                name: clip.name,
                outSeconds: clip.outSeconds,
                playbackRate: clip.playbackRate,
                startSeconds: clip.startSeconds,
              }));
            setExportLifecycle({
              canCancel: true,
              error: null,
              exportRequestId: exportInput.exportRequestId,
              fileName: exportInput.fileName,
              previewClips,
              progress: 0.02,
              projectId: exportProject.id,
              result: null,
              startedAt: now,
              status: "exporting",
            });
            if (input.manualExportCompletion) {
              if (exportCompletionRequested) {
                exportCompletionRequested = false;
              } else {
                await new Promise<void>((resolve) => {
                  completePendingExport = resolve;
                });
              }
            }
            if (cancelledExportRequestIds.delete(exportInput.exportRequestId)) {
              throw new DOMException("Editor export cancelled", "AbortError");
            }

            const result: EditorExportResult = {
              createdAt: now,
              durationSeconds: exportProject.durationSeconds,
              exportId: "export-1",
              fileName: "export.mp4",
              mediaUrl: null,
              mode: exportInput.mode,
              resolution: exportInput.resolution,
              sizeBytes: 1024,
            };
            const readyLifecycle: EditorExportLifecycle = {
              canCancel: false,
              error: null,
              exportRequestId: exportInput.exportRequestId,
              fileName: result.fileName,
              previewClips: [],
              progress: 1,
              projectId: exportProject.id,
              result,
              startedAt: now,
              status: "ready",
            };
            setExportLifecycle(readyLifecycle, {
              canCancel: readyLifecycle.canCancel,
              error: readyLifecycle.error,
              exportRequestId: readyLifecycle.exportRequestId,
              fileName: readyLifecycle.fileName,
              progress: readyLifecycle.progress,
              projectId: readyLifecycle.projectId,
              result: readyLifecycle.result,
              startedAt: readyLifecycle.startedAt,
              status: readyLifecycle.status,
            });

            return result;
          },
          getExportLifecycle: async () => clone(getExportLifecycle()),
          getWorkspace: async (query: EditorWorkspaceQuery = {}) => {
            state.workspaceQueries.push(clone(query));
            const project = query.projectId
              ? projectsById.get(query.projectId)
              : projectsById.get(state.currentProjectId);
            if (project) {
              state.currentProjectId = project.id;
            }

            return clone(createWorkspace(project));
          },
          listMediaAssets: async (query: EditorMediaAssetPageQuery) => {
            state.mediaAssetQueries.push(clone(query));

            return listEditorMediaAssets(query);
          },
          onExportLifecycleChanged: (callback) => {
            exportLifecycleChangedListener = callback;

            return () => {
              if (exportLifecycleChangedListener === callback) {
                exportLifecycleChangedListener = null;
              }
            };
          },
          onExportProgress: () => unsubscribe,
          revealExport: async (exportId: string) => {
            state.revealedExportIds.push(exportId);

            return { error: null, ok: true };
          },
          saveProject: async ({
            project,
          }: {
            project: typeof primaryProject;
          }) => {
            const nextProject = clone(project);
            state.savedProjects.push(nextProject);
            state.currentProjectId = nextProject.id;
            projectsById.set(nextProject.id, nextProject);
            savedEditRecordsById.set(
              nextProject.id,
              await createSavedEditRecord(nextProject),
            );

            return clone(nextProject);
          },
        }),
        keybinds: createBridgeDomain<EditorE2EElectron["keybinds"]>(
          "keybinds",
          {
            getStatus: async () => createDefaultKeybindRegistrationStatus(),
            onStatusChanged: () => unsubscribe,
          },
        ),
        mainWindow: createBridgeDomain<EditorE2EElectron["mainWindow"]>(
          "mainWindow",
          {
            isMaximized: async () => false,
            rendererReady: async () => undefined,
          },
        ),
        managedRecorder: createBridgeDomain<
          EditorE2EElectron["managedRecorder"]
        >("managedRecorder", {
          getCaptureMode: async () => "rewind",
          getStatus: async () => recordingStatus,
          onCaptureModeChanged: () => unsubscribe,
          onStatusChanged: () => unsubscribe,
        }),
        overlayWindows: createBridgeDomain<EditorE2EElectron["overlayWindows"]>(
          "overlayWindows",
          {
            isAuraLocked: async () => false,
            isRecorderRequested: async () => false,
            isRecorderVisible: async () => false,
            onAuraLockChanged: () => unsubscribe,
            onRecorderVisibilityChanged: () => unsubscribe,
          },
        ),
        poeProcess: createBridgeDomain<EditorE2EElectron["poeProcess"]>(
          "poeProcess",
          {
            getSnapshot: async () =>
              poeProcessSnapshotFactory.createPoeProcessSnapshot(
                poeProcessSnapshotFactory.createStoppedPoeProcessStates(),
              ),
            onError: () => unsubscribe,
            onStart: () => unsubscribe,
            onSnapshot: () => unsubscribe,
            onStop: () => unsubscribe,
          },
        ),
        profiles: createBridgeDomain<EditorE2EElectron["profiles"]>(
          "profiles",
          {
            list: async () => [],
            onChanged: () => unsubscribe,
          },
        ),
        recordingStorage: createBridgeDomain<
          EditorE2EElectron["recordingStorage"]
        >("recordingStorage", {
          getUsage: async () => ({
            clipsSizeBytes: 0,
            diskFreeBytes: 900_000_000_000,
            lowDiskSpace: false,
            recordingsSizeBytes: 0,
            exportVideosSizeBytes: 0,
            exportVideosUsageTruncated: false,
          }),
          onUsageChanged: () => unsubscribe,
          onUsageRefreshFailed: () => unsubscribe,
          onRecordingsChanged: () => unsubscribe,
        }),
        replayClips: createBridgeDomain<EditorE2EElectron["replayClips"]>(
          "replayClips",
          {
            reveal: async (id: string) => {
              state.revealedClipIds.push(id);

              return { error: null, ok: true };
            },
            onDeleted: () => unsubscribe,
            onStatusChanged: () => unsubscribe,
          },
        ),
        savedEdits: createBridgeDomain<EditorE2EElectron["savedEdits"]>(
          "savedEdits",
          {
            delete: async (projectId: string) => {
              state.deletedSavedEditIds.push(projectId);
              projectsById.delete(projectId);
              savedEditRecordsById.delete(projectId);
            },
            deleteAll: async () => {
              state.savedEditDeleteAllCount += 1;
              projectsById.clear();
              savedEditRecordsById.clear();
            },
            listLibrary: async (query?: SavedEditsLibraryQuery) =>
              listSavedEdits(query),
            revealInExplorer: async (projectId: string) => {
              state.revealedSavedEditIds.push(projectId);

              return { error: null, status: "success" };
            },
          },
        ),
        savedVideos: createBridgeDomain<EditorE2EElectron["savedVideos"]>(
          "savedVideos",
          {
            delete: async (id: string) => {
              state.deletedSavedVideoIds.push(id);
              const index = savedVideoItems.findIndex((item) => item.id === id);
              if (index >= 0) {
                savedVideoItems.splice(index, 1);
              }
              savedVideosChangedListener?.();
              return { error: null, ok: true };
            },
            listLibrary: async (query: SavedVideosLibraryQuery = {}) => {
              const pageIndex = query.pageIndex ?? 0;
              const pageSize = query.pageSize ?? 20;
              const sortBy = query.sortBy ?? "savedAt";
              const sortDirection = query.sortDirection ?? "desc";
              const items = [...savedVideoItems].sort((left, right) => {
                const comparison =
                  sortBy === "sizeBytes"
                    ? left.sizeBytes - right.sizeBytes
                    : left[sortBy].localeCompare(right[sortBy]);
                return sortDirection === "asc" ? comparison : -comparison;
              });
              return {
                isTruncated: false,
                items: clone(
                  items.slice(
                    pageIndex * pageSize,
                    pageIndex * pageSize + pageSize,
                  ),
                ),
                pageCount: Math.max(1, Math.ceil(items.length / pageSize)),
                pageIndex,
                pageSize,
                sortBy,
                sortDirection,
                totalCount: items.length,
              };
            },
            onLibraryChanged: (callback) => {
              savedVideosChangedListener = callback;
              return unsubscribe;
            },
            open: async (id: string) => {
              state.openedSavedVideoIds.push(id);
              return { error: null, ok: true };
            },
            reveal: async (id: string) => {
              state.revealedSavedVideoIds.push(id);
              return { error: null, ok: true };
            },
          },
        ),
        settings: createBridgeDomain<EditorE2EElectron["settings"]>(
          "settings",
          {
            get: async () => clone(settings),
            onChanged: (callback) => {
              settingsChangedListener = callback;

              return unsubscribe;
            },
            update: async (input: Partial<typeof settings>) => {
              state.settingsUpdates.push(clone(input));
              Object.assign(settings, input);
              settingsChangedListener?.(clone(settings));

              return clone(settings);
            },
          },
        ),
        storage: createBridgeDomain<EditorE2EElectron["storage"]>("storage", {
          getAnalysisAvailability: async () => "ready",
          onAnalysisAvailabilityChanged: () => unsubscribe,
        }),
        stateTransfer: createBridgeDomain<EditorE2EElectron["stateTransfer"]>(
          "stateTransfer",
          {},
        ),
        profileWorkflows: createBridgeDomain<
          EditorE2EElectron["profileWorkflows"]
        >("profileWorkflows", {}),
        updater: createBridgeDomain<EditorE2EElectron["updater"]>("updater", {
          getRecentReleases: async () => [],
          onDownloadProgress: () => unsubscribe,
          onUpdateAvailable: () => unsubscribe,
        }),
      };
      (
        window as unknown as {
          electron: EditorE2EElectron;
        }
      ).electron = electron;
    },
    {
      bridgeFactorySource: e2eBridgeDomainFactorySource,
      fixture,
      idleExportLifecycle,
      leagueCatalog: createE2EPoeLeagueCatalog(),
      manualExportCompletion: options.manualExportCompletion === true,
      poeProcessSnapshotFactoryScript: e2ePoeProcessSnapshotFactoryScript,
    },
  );

  await page.goto(
    resolveE2EAppUrl(options.initialRoute ?? "/#/editor?kind=clip&id=asset-1"),
  );
  await expect(page.getByRole("heading", { name: "Editor" })).toBeVisible();
  await expect(page.locator("[data-timeline-grid='true']")).toBeVisible();
}

async function getEditorE2ECalls(page: Page): Promise<EditorE2ECalls> {
  return page.evaluate(() => {
    const e2eWindow = window as unknown as {
      __HINEKORA_E2E__: EditorE2ECalls;
    };

    return e2eWindow.__HINEKORA_E2E__;
  });
}

async function expectNoUnexpectedEditorBridgeCalls(page: Page) {
  const unexpectedBridgeCalls = await page.evaluate(() => {
    const e2eWindow = window as unknown as {
      __HINEKORA_E2E__?: EditorE2ECalls;
    };

    return e2eWindow.__HINEKORA_E2E__?.unexpectedBridgeCalls ?? [];
  });

  expect(unexpectedBridgeCalls).toEqual([]);
  expect(getUnexpectedConsoleErrors(page)).toEqual([]);
}

async function waitForSavedProjectCount(page: Page, count: number) {
  await page.waitForFunction((expectedCount) => {
    const e2eWindow = window as unknown as {
      __HINEKORA_E2E__?: EditorE2ECalls;
    };

    return (
      (e2eWindow.__HINEKORA_E2E__?.savedProjects.length ?? 0) >= expectedCount
    );
  }, count);
}

async function readRenderedTimelineClips(
  page: Page,
): Promise<TimelineClipSnapshot[]> {
  return page.locator("[data-clip-body='true']").evaluateAll((nodes) =>
    nodes.map((node) => {
      const element = node as HTMLElement;

      return {
        durationSeconds: Number(element.dataset.clipDurationSeconds),
        id: element.dataset.clipId ?? "",
        startSeconds: Number(element.dataset.clipStartSeconds),
      };
    }),
  );
}

async function expectNoTimelineOverlap(page: Page) {
  const clips = await readRenderedTimelineClips(page);
  let cursorSeconds = 0;

  for (const clip of clips) {
    expect(clip.startSeconds).toBeGreaterThanOrEqual(cursorSeconds);
    cursorSeconds = clip.startSeconds + clip.durationSeconds;
  }
}

function expectTimelineOrder(clips: TimelineClipSnapshot[]) {
  expect(
    clips.map((clip) => ({
      id: clip.id,
      startSeconds: clip.startSeconds,
    })),
  ).toEqual([
    { id: "timeline-a", startSeconds: 0 },
    { id: "timeline-b", startSeconds: 2 },
    { id: "timeline-c", startSeconds: 4 },
  ]);
}

async function openEditorActionsMenu(page: Page) {
  const trigger = page.getByLabel("More editor actions");
  const isOpen = await trigger.evaluate((element) => {
    const details = element.closest("details");

    return details instanceof HTMLDetailsElement && details.open;
  });

  if (!isOpen) {
    await trigger.click();
  }
}

async function clickTimelineMarkerAtClipOffset(input: {
  clipId: string;
  offsetSeconds: number;
  page: Page;
}) {
  const point = await input.page.evaluate(
    ({ clipId, offsetSeconds }) => {
      const clip = document.querySelector<HTMLElement>(
        `[data-clip-body='true'][data-clip-id='${clipId}']`,
      );
      const markerZone = document.querySelector<HTMLElement>(
        "[data-timeline-marker-zone='true']",
      );
      if (!clip || !markerZone) {
        throw new Error("Timeline clip or marker zone was not found");
      }

      const clipBounds = clip.getBoundingClientRect();
      const markerBounds = markerZone.getBoundingClientRect();
      const durationSeconds = Number(clip.dataset.clipDurationSeconds);

      return {
        x:
          clipBounds.left +
          clipBounds.width * (offsetSeconds / durationSeconds),
        y: markerBounds.top + markerBounds.height / 2,
      };
    },
    { clipId: input.clipId, offsetSeconds: input.offsetSeconds },
  );

  await input.page.mouse.click(point.x, point.y);
}

async function dragLocatorBy(
  locator: Locator,
  input: { x: number; y: number },
) {
  const box = await locator.boundingBox();
  if (!box) {
    throw new Error("Cannot drag an element without a bounding box");
  }

  const startX = box.x + box.width / 2;
  const startY = box.y + box.height / 2;
  await locator.page().mouse.move(startX, startY);
  await locator.page().mouse.down();
  await locator.page().mouse.move(startX + input.x, startY + input.y, {
    steps: 8,
  });
  await locator.page().mouse.up();
}

async function completeEditorE2EExport(page: Page): Promise<void> {
  await page.evaluate(() => {
    (
      window as unknown as {
        __HINEKORA_E2E_COMPLETE_EDITOR_EXPORT__: () => void;
      }
    ).__HINEKORA_E2E_COMPLETE_EDITOR_EXPORT__();
  });
}

export {
  clickTimelineMarkerAtClipOffset,
  completeEditorE2EExport,
  createEditorE2EAsset,
  createEditorE2EClip,
  createEditorE2EProject,
  dragLocatorBy,
  expectNoTimelineOverlap,
  expectNoUnexpectedEditorBridgeCalls,
  expectTimelineOrder,
  getEditorE2ECalls,
  openEditorActionsMenu,
  readRenderedTimelineClips,
  setupEditorE2E,
  type TimelineClipSnapshot,
  waitForSavedProjectCount,
};
