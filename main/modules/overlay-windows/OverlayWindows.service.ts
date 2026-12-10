import { AuraManagerOverlaysService } from "~/main/modules/aura-manager-overlays";
import { DeathClipsOverlayService } from "~/main/modules/death-clips-overlay";
import { GridLinesOverlayService } from "~/main/modules/grid-lines-overlay";
import { WindowName } from "~/main/modules/main-window/MainWindow.types";
import {
  type ManagedRecorderChangeSnapshot,
  ManagedRecorderService,
} from "~/main/modules/managed-recorder";
import type {
  ManagedRecorderCaptureMode,
  ManagedRecorderStatus,
} from "~/main/modules/managed-recorder/ManagedRecorder.dto";
import {
  hasRenderableAuraPlacements,
  ProfilesService,
  resolveAuraProfile,
} from "~/main/modules/profiles";
import { RecordingControlsOverlayService } from "~/main/modules/recording-controls-overlay";
import {
  type ReplayStatusOverlayActiveStatus,
  type ReplayStatusOverlayFinalStatus,
  ReplayStatusOverlayService,
} from "~/main/modules/replay-status-overlay";
import { SettingsStoreService } from "~/main/modules/settings-store";
import { logInfo, logWarn } from "~/main/utils/app-log";
import {
  assertObject,
  assertOptionalBoolean,
  assertString,
  handleValidationError,
  safeErrorMessage,
} from "~/main/utils/ipc-validation";
import { registerGuardedIpcHandler } from "~/main/utils/ipc-window-roles";

import type { AppSettings, GameId, ReplayClip } from "~/types";
import { GameOverlayCoordinator } from "./GameOverlayCoordinator";
import { setOverlayDevToolsEnabled } from "./OverlayWindow.shared";
import { OverlayWindowsChannel } from "./OverlayWindows.channels";
import type {
  CropRegionSelection,
  CropRegionSelectionShape,
  RecorderOverlayMode,
  SelectCropRegionOptions,
  ShowAuraOverlayOptions,
} from "./OverlayWindows.dto";

const OVERLAY_WINDOWS_SCOPE = "overlay-windows";
const ACTIVE_GAME_FOCUS_HANDOFF_ID = "active-game-focus-handoff";
const ACTIVE_GAME_FOCUS_HANDOFF_GRACE_MS = 2_500;
const RECORDER_SUPPRESSION_AURA_OVERLAY = "aura-overlay";

function resolveOverlayCaptureProtectionEnabled(
  settings: Pick<
    AppSettings,
    "recordingHideOverlaysFromRecording" | "recordingHideOverlaysFromRewind"
  >,
  recorderState: {
    captureMode: ManagedRecorderCaptureMode;
    status: Pick<ManagedRecorderStatus, "bufferActive" | "runRecordingActive">;
  },
): boolean {
  const activeCaptureMode = recorderState.status.runRecordingActive
    ? "session"
    : recorderState.status.bufferActive
      ? "rewind"
      : recorderState.captureMode;

  return activeCaptureMode === "session"
    ? settings.recordingHideOverlaysFromRecording === true
    : settings.recordingHideOverlaysFromRewind === true;
}

type ActiveGameFocusRestoreReason =
  | "aura-locked"
  | "crop-selector-hidden"
  | "clip-preview-hidden"
  | "recorder-overlay-shown";
type ActiveGameFocusHandoffEndReason =
  | "destroy"
  | "game-focused"
  | "game-stopped"
  | "grace-expired"
  | "restart"
  | "system-suspend";

class OverlayWindowsService {
  private static instance: OverlayWindowsService | null = null;

  private overlayCaptureProtectionEnabled = false;
  private includeOverlaysInCaptures = false;
  private overlayCaptureProtectionSettings: Pick<
    AppSettings,
    "recordingHideOverlaysFromRecording" | "recordingHideOverlaysFromRewind"
  > = {
    recordingHideOverlaysFromRecording: true,
    recordingHideOverlaysFromRewind: true,
  };
  private overlayFocusSettings: Pick<
    AppSettings,
    | "auraOverlayIgnoreGameFocus"
    | "clipPreviewOverlayIgnoreGameFocus"
    | "gridLinesOverlayIgnoreGameFocus"
    | "recorderOverlayIgnoreGameFocus"
  > = {
    auraOverlayIgnoreGameFocus: false,
    clipPreviewOverlayIgnoreGameFocus: false,
    gridLinesOverlayIgnoreGameFocus: false,
    recorderOverlayIgnoreGameFocus: false,
  };
  private recorderCaptureMode: ManagedRecorderCaptureMode = "rewind";
  private recorderStatus: Pick<
    ManagedRecorderStatus,
    "bufferActive" | "runRecordingActive"
  > = {
    bufferActive: false,
    runRecordingActive: false,
  };
  private readonly getOverlayCaptureProtectionEnabled = () =>
    this.overlayCaptureProtectionEnabled && !this.includeOverlaysInCaptures;
  private readonly shouldRecorderOverlayIgnoreGameFocus = () =>
    this.overlayFocusSettings.recorderOverlayIgnoreGameFocus;
  private readonly shouldClipPreviewOverlayIgnoreGameFocus = () =>
    this.overlayFocusSettings.clipPreviewOverlayIgnoreGameFocus;
  private readonly shouldAuraOverlayIgnoreGameFocus = () =>
    this.overlayFocusSettings.auraOverlayIgnoreGameFocus;
  private readonly shouldGridLinesOverlayIgnoreGameFocus = () =>
    this.overlayFocusSettings.gridLinesOverlayIgnoreGameFocus;
  private managedRecorderChangeUnsubscribe: (() => void) | null = null;
  private settingsChangeUnsubscribe: (() => void) | null = null;
  private readonly coordinator = new GameOverlayCoordinator();
  private readonly recorderOverlaySuppressionIds = new Set<string>();
  private readonly recordingControlsOverlay =
    new RecordingControlsOverlayService(
      this.coordinator,
      this.getOverlayCaptureProtectionEnabled,
      () => !this.isRecorderOverlaySuppressed(),
      this.shouldRecorderOverlayIgnoreGameFocus,
    );
  private readonly deathClipsOverlay = new DeathClipsOverlayService(
    this.coordinator,
    () => this.recordingControlsOverlay.createAnchorBounds(),
    this.getOverlayCaptureProtectionEnabled,
    () => this.restoreClipPreviewResources(),
    this.shouldClipPreviewOverlayIgnoreGameFocus,
  );
  private readonly replayStatusOverlay = new ReplayStatusOverlayService(
    this.coordinator,
    () => this.recordingControlsOverlay.createAnchorBounds(),
    this.getOverlayCaptureProtectionEnabled,
  );
  private readonly gridLinesOverlay = new GridLinesOverlayService(
    this.coordinator,
    this.getOverlayCaptureProtectionEnabled,
    () => this.startActiveGameFocusHandoff("crop-selector-hidden"),
    this.shouldGridLinesOverlayIgnoreGameFocus,
  );
  private readonly auraManagerOverlays = new AuraManagerOverlaysService(
    this.coordinator,
    this.getOverlayCaptureProtectionEnabled,
    (active) =>
      this.setRecorderOverlaySuppressed(
        RECORDER_SUPPRESSION_AURA_OVERLAY,
        active,
      ),
    this.shouldAuraOverlayIgnoreGameFocus,
  );
  private runningGame: GameId | null = null;
  private persistentAuraOverlayRequested = false;
  private clipPreviewResourcesSuspended = false;
  private clipPreviewResourceRestoreEnabled = true;
  private activeGameFocusHandoffTimer: NodeJS.Timeout | null = null;
  private cropSelectionGeneration = 0;

  static getInstance(): OverlayWindowsService {
    if (!OverlayWindowsService.instance) {
      OverlayWindowsService.instance = new OverlayWindowsService();
    }

    return OverlayWindowsService.instance;
  }

  constructor() {
    const settingsStore = SettingsStoreService.getInstance();
    const managedRecorder = ManagedRecorderService.getInstance();
    const settings = settingsStore.get();
    this.overlayCaptureProtectionSettings = settings;
    this.includeOverlaysInCaptures =
      settings.overlayWindowsIncludeInCaptures === true;
    setOverlayDevToolsEnabled(settings.overlayDevToolsEnabled);
    this.overlayFocusSettings = settings;
    this.updateManagedRecorderSnapshot({
      captureMode: managedRecorder.getCaptureMode(),
      status: managedRecorder.getStatus(),
    });
    this.applyOverlayCaptureProtection();
    let selectedAuraProfileId = settings.selectedProfileId;
    this.settingsChangeUnsubscribe = settingsStore.onDidChange(
      (nextSettings) => {
        if (selectedAuraProfileId !== nextSettings.selectedProfileId) {
          selectedAuraProfileId = nextSettings.selectedProfileId;
          if (selectedAuraProfileId) {
            void this.auraManagerOverlays
              .switchRequestedProfile(selectedAuraProfileId)
              .catch((error) => {
                logWarn(
                  OVERLAY_WINDOWS_SCOPE,
                  "Unable to switch aura overlay profile",
                  { error: safeErrorMessage(error) },
                );
              });
          }
        }
        const focusSettingsChanged =
          this.haveOverlayFocusSettingsChanged(nextSettings);
        this.overlayCaptureProtectionSettings = nextSettings;
        this.includeOverlaysInCaptures =
          nextSettings.overlayWindowsIncludeInCaptures === true;
        this.overlayFocusSettings = nextSettings;
        this.applyOverlayCaptureProtection();
        setOverlayDevToolsEnabled(nextSettings.overlayDevToolsEnabled);
        if (focusSettingsChanged) {
          void this.coordinator.applyFocusGateToGameOverlays();
        }
      },
    );
    this.managedRecorderChangeUnsubscribe = managedRecorder.onDidChange(
      (snapshot) => {
        this.updateManagedRecorderSnapshot(snapshot);
        this.applyOverlayCaptureProtection();
      },
    );
    this.setupHandlers();
  }

  showRecorderOverlay(): Promise<void> {
    this.startActiveGameFocusHandoff("recorder-overlay-shown");
    return this.recordingControlsOverlay.show();
  }

  hideRecorderOverlay(): void {
    this.recordingControlsOverlay.hide();
  }

  toggleRecorderOverlay(): Promise<void> {
    if (!this.recordingControlsOverlay.isVisible()) {
      this.startActiveGameFocusHandoff("recorder-overlay-shown");
    }

    return this.recordingControlsOverlay.toggle();
  }

  isRecorderOverlayVisible(): boolean {
    return this.recordingControlsOverlay.isVisible();
  }

  isRecorderOverlayRequested(): boolean {
    return this.recordingControlsOverlay.isRequested();
  }

  getRecorderOverlayMode(): RecorderOverlayMode {
    return this.recordingControlsOverlay.getMode();
  }

  setRecorderOverlayMode(mode: RecorderOverlayMode): RecorderOverlayMode {
    return this.recordingControlsOverlay.setMode(mode);
  }

  setPoeFocusActive(active: boolean): void {
    if (active) {
      this.endActiveGameFocusHandoff("game-focused");
    }
    this.coordinator.setPoeFocusActive(active);
  }

  setRunningGame(runningGame: GameId | null): void {
    const previousRunningGame = this.runningGame;
    const active = runningGame !== null;
    const runningGameChanged = previousRunningGame !== runningGame;
    this.runningGame = runningGame;

    if (
      active &&
      runningGameChanged &&
      (this.persistentAuraOverlayRequested || previousRunningGame !== null)
    ) {
      this.persistentAuraOverlayRequested = false;
      this.auraManagerOverlays.hide();
    }
    this.auraManagerOverlays.setRunningGame(runningGame);
    this.coordinator.setGameRunningActive(active);
    if (!active) {
      this.endActiveGameFocusHandoff("game-stopped");
    }

    if (active && runningGameChanged) {
      this.requestPersistentAuraOverlay();
    }
  }

  setReplaySaveActive(clipId: string, active: boolean): void {
    this.deathClipsOverlay.setReplaySaveActive(clipId, active);
  }

  async showClipPreviewOverlay(clip: ReplayClip): Promise<boolean> {
    this.suspendClipPreviewResources();
    try {
      await this.deathClipsOverlay.showClip(clip);
      const requested = this.deathClipsOverlay.isRequested();
      if (requested) {
        this.replayStatusOverlay.hide(clip.id);
      }
      return requested;
    } finally {
      if (!this.deathClipsOverlay.isRequested()) {
        this.restoreClipPreviewResources();
      }
    }
  }

  showReplayStatusOverlay(
    clipId: string,
    status: ReplayStatusOverlayActiveStatus = "processing",
  ): Promise<void> {
    return status === "saving"
      ? this.replayStatusOverlay.showSaving(clipId)
      : this.replayStatusOverlay.showProcessing(clipId);
  }

  finishReplayStatusOverlay(
    clipId: string,
    status: ReplayStatusOverlayFinalStatus,
  ): void {
    this.replayStatusOverlay.finish(clipId, status);
  }

  hideClipPreviewOverlay(): void {
    if (this.deathClipsOverlay.hide()) {
      this.startActiveGameFocusHandoff("clip-preview-hidden");
    }
  }

  showAuraOverlay(
    profileId?: string,
    options?: ShowAuraOverlayOptions,
  ): Promise<void> {
    this.persistentAuraOverlayRequested = true;
    return options === undefined
      ? this.auraManagerOverlays.show(profileId)
      : this.auraManagerOverlays.show(profileId, options);
  }

  requestPersistentAuraOverlay(): boolean {
    const profile = this.resolveRenderableAuraProfile();
    if (!profile) {
      return false;
    }

    void this.showAuraOverlay(profile.id);
    return true;
  }

  isAuraOverlayLocked(): boolean {
    return this.auraManagerOverlays.isLocked();
  }

  setAuraOverlayLocked(locked: boolean): void {
    if (locked) {
      this.cancelCropRegionSelection();
    }
    this.auraManagerOverlays.setLocked(locked);
    if (locked) {
      this.startActiveGameFocusHandoff("aura-locked");
    }
  }

  getRecorderWindow(): Electron.BrowserWindow | null {
    return this.recordingControlsOverlay.getWindow();
  }

  destroyAll(): void {
    this.settingsChangeUnsubscribe?.();
    this.settingsChangeUnsubscribe = null;
    this.managedRecorderChangeUnsubscribe?.();
    this.managedRecorderChangeUnsubscribe = null;
    this.endActiveGameFocusHandoff("destroy");
    this.coordinator.setGameRunningActive(false);
    this.cropSelectionGeneration += 1;
    this.coordinator.resetExclusiveParticipant();
    this.clipPreviewResourceRestoreEnabled = false;
    this.recordingControlsOverlay.destroy();
    this.deathClipsOverlay.destroy();
    this.replayStatusOverlay.destroy();
    this.gridLinesOverlay.destroy();
    this.auraManagerOverlays.setClipPreviewSuspended(false);
    this.auraManagerOverlays.destroy();
  }

  suspendForSystem(): void {
    this.coordinator.setGameRunningActive(false);
    this.setPoeFocusActive(false);
    this.endActiveGameFocusHandoff("system-suspend");
    this.cropSelectionGeneration += 1;
    this.coordinator.resetExclusiveParticipant();
    this.clipPreviewResourceRestoreEnabled = false;
    this.recordingControlsOverlay.suspendForSystem();
    this.deathClipsOverlay.destroy();
    this.replayStatusOverlay.destroy();
    this.gridLinesOverlay.destroy();
    this.auraManagerOverlays.setClipPreviewSuspended(false);
    this.auraManagerOverlays.suspendForSystem();
    this.clipPreviewResourceRestoreEnabled = true;
  }

  restoreRequestedOverlays(): Promise<void> {
    return this.coordinator.applyFocusGateToGameOverlays();
  }

  private suspendClipPreviewResources(): void {
    if (this.clipPreviewResourcesSuspended) {
      return;
    }

    this.clipPreviewResourcesSuspended = true;
    this.auraManagerOverlays.setClipPreviewSuspended(true);
    logInfo(OVERLAY_WINDOWS_SCOPE, "Clip preview resources suspended", {
      auraCaptureSuspended: true,
    });
  }

  private restoreClipPreviewResources(): void {
    if (!this.clipPreviewResourcesSuspended) {
      return;
    }

    this.clipPreviewResourcesSuspended = false;
    this.auraManagerOverlays.setClipPreviewSuspended(false);
    if (!this.clipPreviewResourceRestoreEnabled) {
      return;
    }

    logInfo(OVERLAY_WINDOWS_SCOPE, "Clip preview resources restored", {
      auraCaptureSuspended: false,
    });
    void this.auraManagerOverlays.restoreRequestedOverlay();
  }

  selectCropRegion(
    options: SelectCropRegionOptions = {},
  ): Promise<CropRegionSelection | null> {
    const generation = ++this.cropSelectionGeneration;

    return this.gridLinesOverlay
      .selectCropRegion(options, () => {
        if (generation !== this.cropSelectionGeneration) {
          return false;
        }

        this.coordinator.setExclusiveParticipant(this.gridLinesOverlay);
        return true;
      })
      .finally(() => {
        if (generation === this.cropSelectionGeneration) {
          this.coordinator.setExclusiveParticipant(null);
        }
      });
  }

  completeCropRegionSelection(selection: unknown): void {
    this.gridLinesOverlay.completeCropRegionSelection(selection);
  }

  cancelCropRegionSelection(): void {
    this.cropSelectionGeneration += 1;
    this.coordinator.setExclusiveParticipant(null);
    this.gridLinesOverlay.cancelCropRegionSelection();
  }

  private setupHandlers(): void {
    registerGuardedIpcHandler(
      OverlayWindowsChannel.ShowRecorder,
      [WindowName.Main],
      () => this.showRecorderOverlay(),
    );
    registerGuardedIpcHandler(
      OverlayWindowsChannel.HideRecorder,
      [WindowName.Main, WindowName.RecorderOverlay],
      () => this.hideRecorderOverlay(),
    );
    registerGuardedIpcHandler(
      OverlayWindowsChannel.ToggleRecorder,
      [WindowName.Main],
      () => this.toggleRecorderOverlay(),
    );
    registerGuardedIpcHandler(
      OverlayWindowsChannel.IsRecorderVisible,
      [WindowName.Main],
      () => this.isRecorderOverlayVisible(),
    );
    registerGuardedIpcHandler(
      OverlayWindowsChannel.IsRecorderRequested,
      [WindowName.Main],
      () => this.isRecorderOverlayRequested(),
    );
    registerGuardedIpcHandler(
      OverlayWindowsChannel.GetRecorderMode,
      [WindowName.Main, WindowName.RecorderOverlay],
      () => this.getRecorderOverlayMode(),
    );
    registerGuardedIpcHandler(
      OverlayWindowsChannel.SetRecorderMode,
      [WindowName.Main, WindowName.RecorderOverlay],
      (_event, mode) => {
        try {
          return this.setRecorderOverlayMode(parseRecorderOverlayMode(mode));
        } catch (error) {
          return handleValidationError(error);
        }
      },
    );
    registerGuardedIpcHandler(
      OverlayWindowsChannel.HideClipPreview,
      [WindowName.Main, WindowName.ClipPreviewOverlay],
      () => this.hideClipPreviewOverlay(),
    );
    registerGuardedIpcHandler(
      OverlayWindowsChannel.ToggleClipPreviewFullscreen,
      [WindowName.ClipPreviewOverlay],
      () => this.deathClipsOverlay.toggleFullscreen(),
    );
    registerGuardedIpcHandler(
      OverlayWindowsChannel.ShowAura,
      [WindowName.Main, WindowName.AuraOverlay, WindowName.RecorderOverlay],
      (_event, profileId, options) => {
        try {
          const normalizedProfileId = parseOptionalShowAuraProfileId(profileId);
          const parsedOptions = parseShowAuraOverlayOptions(options);

          return parsedOptions === undefined
            ? this.showAuraOverlay(normalizedProfileId)
            : this.showAuraOverlay(normalizedProfileId, parsedOptions);
        } catch (error) {
          return handleValidationError(error);
        }
      },
    );
    registerGuardedIpcHandler(
      OverlayWindowsChannel.IsAuraLocked,
      [WindowName.Main, WindowName.AuraOverlay, WindowName.RecorderOverlay],
      () => this.isAuraOverlayLocked(),
    );
    registerGuardedIpcHandler(
      OverlayWindowsChannel.SetAuraLocked,
      [WindowName.Main, WindowName.AuraOverlay, WindowName.RecorderOverlay],
      (_event, locked) => {
        try {
          if (typeof locked !== "boolean") {
            throw new Error("locked must be a boolean");
          }

          this.setAuraOverlayLocked(locked);
        } catch (error) {
          return handleValidationError(error);
        }
      },
    );
    registerGuardedIpcHandler(
      OverlayWindowsChannel.SelectCropRegion,
      [WindowName.Main, WindowName.AuraOverlay],
      (_event, options: unknown) => {
        try {
          return this.selectCropRegion(parseSelectCropRegionOptions(options));
        } catch (error) {
          return handleValidationError(error);
        }
      },
    );
    registerGuardedIpcHandler(
      OverlayWindowsChannel.CompleteCropRegionSelection,
      [WindowName.Main, WindowName.CropSelectorOverlay],
      (_event, selection: unknown) => {
        this.completeCropRegionSelection(selection);
      },
    );
    registerGuardedIpcHandler(
      OverlayWindowsChannel.CancelCropRegionSelection,
      [WindowName.Main, WindowName.CropSelectorOverlay],
      () => {
        this.cancelCropRegionSelection();
      },
    );
  }

  private resolveRenderableAuraProfile() {
    const { selectedProfileId } = SettingsStoreService.getInstance().get();
    const profile = resolveAuraProfile(
      ProfilesService.getInstance().list(),
      selectedProfileId,
    );

    return profile && hasRenderableAuraPlacements(profile) ? profile : null;
  }

  private startActiveGameFocusHandoff(
    reason: ActiveGameFocusRestoreReason,
  ): void {
    if (!this.runningGame) {
      return;
    }

    this.endActiveGameFocusHandoff("restart");
    this.coordinator.setOverlayFocusActive(ACTIVE_GAME_FOCUS_HANDOFF_ID, true);
    logInfo(OVERLAY_WINDOWS_SCOPE, "Active game focus handoff started", {
      activeGame: this.runningGame,
      graceMs: ACTIVE_GAME_FOCUS_HANDOFF_GRACE_MS,
      reason,
    });
    this.activeGameFocusHandoffTimer = setTimeout(() => {
      this.endActiveGameFocusHandoff("grace-expired");
    }, ACTIVE_GAME_FOCUS_HANDOFF_GRACE_MS);
    this.activeGameFocusHandoffTimer.unref?.();
  }

  private endActiveGameFocusHandoff(
    reason: ActiveGameFocusHandoffEndReason,
  ): void {
    if (!this.activeGameFocusHandoffTimer) {
      return;
    }

    clearTimeout(this.activeGameFocusHandoffTimer);
    this.activeGameFocusHandoffTimer = null;
    this.coordinator.setOverlayFocusActive(ACTIVE_GAME_FOCUS_HANDOFF_ID, false);
    logInfo(OVERLAY_WINDOWS_SCOPE, "Active game focus handoff ended", {
      reason,
    });
  }

  private setOverlayCaptureProtectionEnabled(enabled: boolean): void {
    this.overlayCaptureProtectionEnabled = enabled;
    const contentProtectionEnabled = this.getOverlayCaptureProtectionEnabled();
    this.recordingControlsOverlay.setContentProtectionEnabled(
      contentProtectionEnabled,
    );
    this.deathClipsOverlay.setContentProtectionEnabled(
      contentProtectionEnabled,
    );
    this.replayStatusOverlay.setContentProtectionEnabled(
      contentProtectionEnabled,
    );
    this.gridLinesOverlay.setContentProtectionEnabled(contentProtectionEnabled);
    this.auraManagerOverlays.setContentProtectionEnabled(
      contentProtectionEnabled,
    );
  }

  private updateManagedRecorderSnapshot(
    snapshot: ManagedRecorderChangeSnapshot,
  ): void {
    this.recorderCaptureMode = snapshot.captureMode;
    this.recorderStatus = {
      bufferActive: snapshot.status.bufferActive,
      runRecordingActive: snapshot.status.runRecordingActive,
    };
  }

  private applyOverlayCaptureProtection(): void {
    this.setOverlayCaptureProtectionEnabled(
      resolveOverlayCaptureProtectionEnabled(
        this.overlayCaptureProtectionSettings,
        {
          captureMode: this.recorderCaptureMode,
          status: this.recorderStatus,
        },
      ),
    );
  }

  private haveOverlayFocusSettingsChanged(settings: AppSettings): boolean {
    return (
      settings.recorderOverlayIgnoreGameFocus !==
        this.overlayFocusSettings.recorderOverlayIgnoreGameFocus ||
      settings.auraOverlayIgnoreGameFocus !==
        this.overlayFocusSettings.auraOverlayIgnoreGameFocus ||
      settings.clipPreviewOverlayIgnoreGameFocus !==
        this.overlayFocusSettings.clipPreviewOverlayIgnoreGameFocus ||
      settings.gridLinesOverlayIgnoreGameFocus !==
        this.overlayFocusSettings.gridLinesOverlayIgnoreGameFocus
    );
  }

  private isRecorderOverlaySuppressed(): boolean {
    return this.recorderOverlaySuppressionIds.size > 0;
  }

  private setRecorderOverlaySuppressed(
    suppressionId: string,
    active: boolean,
  ): void {
    const wasSuppressed = this.isRecorderOverlaySuppressed();
    if (active) {
      this.recorderOverlaySuppressionIds.add(suppressionId);
    } else {
      this.recorderOverlaySuppressionIds.delete(suppressionId);
    }

    if (wasSuppressed === this.isRecorderOverlaySuppressed()) {
      return;
    }

    if (this.isRecorderOverlaySuppressed()) {
      this.recordingControlsOverlay.suspendRequestedOverlay(
        "overlay-suppressed",
      );
      return;
    }

    void this.recordingControlsOverlay.restoreRequestedOverlay();
  }
}

function parseOptionalShowAuraProfileId(
  profileId: unknown,
): string | undefined {
  if (profileId === undefined) {
    return undefined;
  }

  assertString(profileId, "profileId", OverlayWindowsChannel.ShowAura, {
    min: 1,
    max: 128,
  });

  return profileId;
}

function parseShowAuraOverlayOptions(
  options: unknown,
): ShowAuraOverlayOptions | undefined {
  if (options === undefined) {
    return undefined;
  }

  assertObject(options, "show aura options", OverlayWindowsChannel.ShowAura);
  assertOptionalBoolean(
    options.startAddingAura,
    "startAddingAura",
    OverlayWindowsChannel.ShowAura,
  );
  const addAuraShape = parseOptionalCropRegionSelectionShape(
    options.addAuraShape,
    OverlayWindowsChannel.ShowAura,
  );

  return {
    ...(options.startAddingAura === true ? { startAddingAura: true } : {}),
    ...(addAuraShape ? { addAuraShape } : {}),
  };
}

function parseSelectCropRegionOptions(
  options: unknown,
): SelectCropRegionOptions {
  if (options === undefined) {
    return {};
  }

  assertObject(
    options,
    "crop selector options",
    OverlayWindowsChannel.SelectCropRegion,
  );
  const shape = parseOptionalCropRegionSelectionShape(
    options.shape,
    OverlayWindowsChannel.SelectCropRegion,
  );

  return shape ? { shape } : {};
}

function parseOptionalCropRegionSelectionShape(
  shape: unknown,
  channel: OverlayWindowsChannel,
): CropRegionSelectionShape | undefined {
  if (shape === undefined) {
    return undefined;
  }

  assertString(shape, "shape", channel, {
    min: 3,
    max: 6,
  });

  if (shape !== "rect" && shape !== "arc" && shape !== "points") {
    throw new Error("shape must be rect, arc, or points");
  }

  return shape;
}

function parseRecorderOverlayMode(mode: unknown): RecorderOverlayMode {
  assertString(mode, "mode", OverlayWindowsChannel.SetRecorderMode, {
    min: 1,
    max: 16,
  });

  if (mode !== "expanded" && mode !== "minimized") {
    throw new Error("mode must be expanded or minimized");
  }

  return mode;
}

export { OverlayWindowsService };
