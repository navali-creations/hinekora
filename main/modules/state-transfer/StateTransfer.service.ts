import fs from "node:fs/promises";
import { dirname, join } from "node:path";

import { app, dialog } from "electron";
import { z } from "zod";

import {
  convertLegacyAuraProfileGames,
  mergeAuraWorkflows,
} from "~/main/modules/aura-workflows/AuraWorkflows.compute";
import { CaptureProfilesService } from "~/main/modules/capture-profiles";
import { DatabaseService } from "~/main/modules/database";
import { WindowName } from "~/main/modules/main-window/MainWindow.types";
import { ProfilesService } from "~/main/modules/profiles";
import { RecordingStorageService } from "~/main/modules/recording-storage";
import { resolveRecordingStorageRoot } from "~/main/modules/recording-storage/RecordingStorage.utils";
import { ReplayClipsService } from "~/main/modules/replay-clips";
import { sanitizeReplayClipStoragePathList } from "~/main/modules/replay-clips/ReplayClips.files";
import { SettingsStoreService } from "~/main/modules/settings-store";
import { logWarn } from "~/main/utils/app-log";
import {
  handleValidationError,
  safeErrorMessage,
} from "~/main/utils/ipc-validation";
import { registerGuardedIpcHandler } from "~/main/utils/ipc-window-roles";

import {
  type AppSettings,
  type CaptureProfile,
  type GameId,
  gameIds,
  type StateBundle,
  StateBundleSchema,
  type StateImportMode,
  StateImportModeSchema,
  type StateImportPreview,
} from "~/types";
import { StateTransferChannel } from "./StateTransfer.channels";
import type {
  StateImportPreviewResult,
  StateImportResult,
  StateTransferResult,
} from "./StateTransfer.dto";

const STATE_TRANSFER_LOG_SCOPE = "state-transfer";

function sanitizeImportedSettings(
  settings: AppSettings,
  captureProfiles: CaptureProfile[] = [],
): AppSettings {
  const sanitizedSettings = {
    ...settings,
    editorExportStoragePath: null,
    recordingStoragePath: null,
    poe1ClientTxtPath: null,
    poe2ClientTxtPath: null,
  };
  const selectedProfile = resolveImportedSelectedCaptureProfile(
    sanitizedSettings,
    captureProfiles,
  );
  const activeGame = selectedProfile?.game ?? sanitizedSettings.activeGame;
  const activeLeague = getSelectedLeagueForGame(sanitizedSettings, activeGame);
  const selectedCaptureProfileIdsByGame =
    sanitizeImportedCaptureProfileSelections(
      sanitizedSettings,
      captureProfiles,
    );
  if (selectedProfile) {
    selectedCaptureProfileIdsByGame[activeGame] = selectedProfile.id;
  }

  return {
    ...sanitizedSettings,
    activeGame,
    activeLeague,
    selectedCaptureProfileId: selectedProfile?.id ?? null,
    selectedCaptureProfileIdsByGame,
  };
}

function sanitizeImportedCaptureProfileSelections(
  settings: AppSettings,
  captureProfiles: CaptureProfile[],
): AppSettings["selectedCaptureProfileIdsByGame"] {
  const selections: AppSettings["selectedCaptureProfileIdsByGame"] = {};
  for (const game of gameIds) {
    const selectedProfileId = settings.selectedCaptureProfileIdsByGame[game];
    if (
      selectedProfileId &&
      captureProfiles.some(
        (profile) => profile.id === selectedProfileId && profile.game === game,
      )
    ) {
      selections[game] = selectedProfileId;
    }
  }

  return selections;
}

function resolveImportedSelectedCaptureProfile(
  settings: AppSettings,
  captureProfiles: CaptureProfile[],
): CaptureProfile | null {
  const activeGameSelection =
    settings.selectedCaptureProfileIdsByGame[settings.activeGame];
  if (!settings.selectedCaptureProfileId) {
    return activeGameSelection
      ? (captureProfiles.find(
          (profile) =>
            profile.id === activeGameSelection &&
            profile.game === settings.activeGame,
        ) ?? null)
      : null;
  }

  return (
    captureProfiles.find(
      (profile) => profile.id === settings.selectedCaptureProfileId,
    ) ??
    captureProfiles.find((profile) => profile.game === settings.activeGame) ??
    captureProfiles[0] ??
    null
  );
}

function getSelectedLeagueForGame(settings: AppSettings, game: GameId): string {
  return game === "poe1"
    ? settings.poe1SelectedLeague
    : settings.poe2SelectedLeague;
}

class StateTransferService {
  private static instance: StateTransferService | null = null;

  private pendingImportBundle: StateBundle | null = null;

  static getInstance(): StateTransferService {
    if (!StateTransferService.instance) {
      StateTransferService.instance = new StateTransferService();
    }

    return StateTransferService.instance;
  }

  constructor() {
    this.setupHandlers();
  }

  async exportPortable(): Promise<StateTransferResult> {
    try {
      const result = await dialog.showSaveDialog({
        title: "Export Hinekora Profile Backup",
        defaultPath: `hinekora-profile-backup-${new Date().toISOString().slice(0, 10)}.json`,
        filters: [{ name: "Hinekora Profile Backup", extensions: ["json"] }],
      });

      if (result.canceled || !result.filePath) {
        return { ok: false, path: null, error: null };
      }

      const bundle = await this.createBundle();
      await fs.writeFile(
        result.filePath,
        JSON.stringify(bundle, null, 2),
        "utf8",
      );

      return { ok: true, path: result.filePath, error: null };
    } catch (error) {
      return { ok: false, path: null, error: safeErrorMessage(error) };
    }
  }

  async previewImport(): Promise<StateImportPreview | null> {
    this.cancelImport();
    const result = await dialog.showOpenDialog({
      title: "Import Hinekora Profile Backup",
      properties: ["openFile"],
      filters: [{ name: "Hinekora Profile Backup", extensions: ["json"] }],
    });

    if (result.canceled || !result.filePaths[0]) {
      return null;
    }

    const file = await fs.readFile(result.filePaths[0], "utf8");
    const raw: unknown = JSON.parse(file);
    const bundle = StateBundleSchema.parse(raw);
    // Read the old switch before settings parsing strips it from the public shape.
    const disabled = z
      .object({
        sections: z.object({
          settings: z.object({
            auraWorkflows: z.object({ enabled: z.literal(false) }),
          }),
        }),
      })
      .safeParse(raw).success;
    const converted = convertLegacyAuraProfileGames(
      bundle.sections.profiles,
      bundle.sections.settings.auraWorkflows,
      bundle.sections.settings.selectedProfileId,
      !disabled,
    );
    bundle.sections.profiles = converted.profiles;
    bundle.sections.settings.auraWorkflows = converted.workflow;
    this.pendingImportBundle = bundle;

    return {
      profileCount: bundle.sections.profiles.length,
      captureProfileCount: bundle.sections.captureProfiles.length,
      replayClipCount: bundle.sections.replayClips.length,
      settingsIncluded: true,
    };
  }

  cancelImport(): void {
    this.pendingImportBundle = null;
  }

  async importPortable(mode: StateImportMode): Promise<StateImportResult> {
    try {
      const parsedMode = StateImportModeSchema.parse(mode);
      if (!this.pendingImportBundle) {
        return {
          ok: false,
          backupPath: null,
          error: "No import bundle has been previewed",
        };
      }

      const backupPath =
        parsedMode === "replace" ? this.backupDatabaseFile() : null;

      const database = DatabaseService.getInstance();
      const replayClipStorageRoot = this.resolveReplayClipStorageRoot();
      database.transaction(() => {
        const bundle = this.pendingImportBundle;
        if (!bundle) {
          throw new Error("No import bundle has been previewed");
        }
        const replayClips = sanitizeReplayClipStoragePathList(
          bundle.sections.replayClips,
          replayClipStorageRoot,
        );
        const settings = sanitizeImportedSettings(
          bundle.sections.settings,
          bundle.sections.captureProfiles,
        );
        if (parsedMode === "merge")
          settings.auraWorkflows = mergeAuraWorkflows(
            SettingsStoreService.getInstance().get().auraWorkflows,
            settings.auraWorkflows,
          );

        if (parsedMode === "replace") {
          ProfilesService.getInstance().replaceAll(bundle.sections.profiles);
          CaptureProfilesService.getInstance().replaceAll(
            bundle.sections.captureProfiles,
          );
          SettingsStoreService.getInstance().replace(settings);
          ReplayClipsService.getInstance().replaceAll(
            replayClips,
            replayClipStorageRoot,
          );
          return;
        }

        ProfilesService.getInstance().upsertMany(bundle.sections.profiles);
        CaptureProfilesService.getInstance().upsertMany(
          bundle.sections.captureProfiles,
        );
        SettingsStoreService.getInstance().update(settings);
        ReplayClipsService.getInstance().upsertMany(
          replayClips,
          replayClipStorageRoot,
        );
      });

      this.pendingImportBundle = null;
      this.scheduleRecordingStorageCleanup();
      return { ok: true, backupPath, error: null };
    } catch (error) {
      return { ok: false, backupPath: null, error: safeErrorMessage(error) };
    }
  }

  private scheduleRecordingStorageCleanup(): void {
    try {
      RecordingStorageService.getInstance().scheduleCleanup({ force: true });
    } catch (error) {
      logWarn(STATE_TRANSFER_LOG_SCOPE, "Recording storage cleanup failed", {
        error: safeErrorMessage(error),
      });
    }
  }

  private async createBundle(): Promise<StateBundle> {
    return StateBundleSchema.parse({
      format: "hinekora-state",
      formatVersion: 1,
      exportedAt: new Date().toISOString(),
      appVersion: app.getVersion(),
      sections: {
        profiles: ProfilesService.getInstance().list(),
        captureProfiles: CaptureProfilesService.getInstance().list(),
        settings: SettingsStoreService.getInstance().get(),
        replayClips: await ReplayClipsService.getInstance().list(),
      },
    });
  }

  private backupDatabaseFile(): string | null {
    const databasePath = DatabaseService.getInstance().path;
    if (databasePath === ":memory:") {
      return null;
    }

    const backupPath = join(
      dirname(databasePath),
      `hinekora-backup-${new Date().toISOString().replace(/[:.]/g, "-")}.sqlite`,
    );
    DatabaseService.getInstance().backupToFile(backupPath);

    return backupPath;
  }

  private resolveReplayClipStorageRoot(): string {
    const settings = SettingsStoreService.getInstance().get();
    return resolveRecordingStorageRoot(
      settings.recordingStoragePath,
      app.getPath("videos"),
    );
  }

  private setupHandlers(): void {
    registerGuardedIpcHandler(
      StateTransferChannel.CancelImport,
      [WindowName.Main],
      () => this.cancelImport(),
    );
    registerGuardedIpcHandler(
      StateTransferChannel.ExportPortable,
      [WindowName.Main],
      () => this.exportPortable(),
    );
    registerGuardedIpcHandler(
      StateTransferChannel.PreviewImport,
      [WindowName.Main],
      async (): Promise<StateImportPreviewResult> => {
        try {
          return { ok: true, preview: await this.previewImport() };
        } catch (error) {
          return handleValidationError(error);
        }
      },
    );
    registerGuardedIpcHandler(
      StateTransferChannel.ImportPortable,
      [WindowName.Main],
      (_event, mode: unknown) => {
        try {
          return this.importPortable(StateImportModeSchema.parse(mode));
        } catch (error) {
          return handleValidationError(error);
        }
      },
    );
  }
}

export { StateTransferService, sanitizeImportedSettings };
