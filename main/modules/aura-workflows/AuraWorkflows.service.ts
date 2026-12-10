import { screen } from "electron";

import { CapturePreviewService } from "~/main/modules/capture-preview";
import { CaptureProfilesService } from "~/main/modules/capture-profiles";
import { ProfilesService } from "~/main/modules/profiles";
import { SettingsStoreService } from "~/main/modules/settings-store";
import { logWarn } from "~/main/utils/app-log";
import { safeErrorMessage } from "~/main/utils/ipc-validation";

import type {
  AppSettings,
  CapturePreviewSource,
  CaptureProfile,
  Profile,
} from "~/types";
import {
  resolveAuraWorkflowProfile,
  workflowSourceMatches,
} from "./AuraWorkflows.compute";

export interface AuraWorkflowsDependencies {
  settings: {
    get(): AppSettings;
    update(input: Partial<AppSettings>): unknown;
    onDidChange(listener: (settings: AppSettings) => void): () => void;
  };
  profiles: {
    list(): Profile[];
    onDidChange(listener: (profiles: Profile[]) => void): () => void;
  };
  captures: {
    list(): CaptureProfile[];
    onDidChange(listener: (captures: CaptureProfile[]) => void): () => void;
  };
  listSources(): Promise<CapturePreviewSource[]>;
}

export class AuraWorkflowsService {
  private static instance: AuraWorkflowsService | null = null;
  private readonly unsubscribers: (() => void)[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private generation = 0;
  private disposed = false;
  private inputKey = "";
  private evaluating = false;
  private queued = false;
  private profiles: Profile[] | null = null;
  private captures: CaptureProfile[] | null = null;

  static getInstance(): AuraWorkflowsService {
    AuraWorkflowsService.instance ??= new AuraWorkflowsService({
      settings: SettingsStoreService.getInstance(),
      profiles: ProfilesService.getInstance(),
      captures: CaptureProfilesService.getInstance(),
      listSources: () =>
        CapturePreviewService.getInstance().listSources({ forceRefresh: true }),
    });
    return AuraWorkflowsService.instance;
  }

  static stopIfInitialized(): void {
    AuraWorkflowsService.instance?.dispose();
    AuraWorkflowsService.instance = null;
  }

  constructor(private readonly dependencies: AuraWorkflowsDependencies) {
    this.unsubscribers.push(
      dependencies.settings.onDidChange(this.handleInputs),
    );
    this.unsubscribers.push(
      dependencies.profiles.onDidChange((profiles) => {
        this.profiles = profiles;
        this.handleInputs();
      }),
    );
    this.unsubscribers.push(
      dependencies.captures.onDidChange((captures) => {
        this.captures = captures;
        this.handleInputs();
      }),
    );
    screen.on("display-added", this.requestEvaluation);
    screen.on("display-removed", this.requestEvaluation);
    screen.on("display-metrics-changed", this.requestEvaluation);
    this.handleInputs();
  }

  dispose(): void {
    this.disposed = true;
    this.generation++;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const unsubscribe of this.unsubscribers) unsubscribe();
    screen.off("display-added", this.requestEvaluation);
    screen.off("display-removed", this.requestEvaluation);
    screen.off("display-metrics-changed", this.requestEvaluation);
  }

  private readonly handleInputs = (): void => {
    const settings = this.dependencies.settings.get();
    const enabled = settings.auraWorkflows.rules.some((rule) => rule.enabled);
    const needsSource = enabled && this.needsSource(settings);
    if (needsSource) this.captures ??= this.dependencies.captures.list();
    if (enabled) this.profiles ??= this.dependencies.profiles.list();
    const key = JSON.stringify([
      settings.activeGame,
      settings.selectedCaptureProfileId,
      settings.auraWorkflows,
      needsSource
        ? this.captures!.map((capture) => [
            capture.id,
            capture.game,
            capture.captureTarget,
          ])
        : null,
      enabled ? this.profiles!.map((profile) => profile.id).sort() : null,
    ]);
    if (key === this.inputKey) return;
    this.inputKey = key;
    if (this.timer) clearInterval(this.timer);
    this.timer = needsSource
      ? setInterval(this.requestEvaluation, 10_000)
      : null;
    this.timer?.unref();
    this.requestEvaluation();
  };

  private needsSource(settings: AppSettings): boolean {
    return settings.auraWorkflows.rules.some(
      (rule) =>
        rule.enabled &&
        rule.optionIds.some((id) =>
          settings.auraWorkflows.options.some(
            (option) => option.id === id && option.type !== "game",
          ),
        ),
    );
  }

  private readonly requestEvaluation = (): void => {
    if (this.disposed) return;
    this.generation++;
    if (this.evaluating) {
      this.queued = true;
      return;
    }
    this.evaluating = true;
    queueMicrotask(() => {
      if (!this.disposed) void this.evaluate();
    });
  };

  private async evaluate(): Promise<void> {
    this.evaluating = true;
    const generation = this.generation;
    try {
      const { settings } = this.dependencies;
      const current = settings.get();
      if (!current.auraWorkflows.rules.some((rule) => rule.enabled)) return;
      const needsSource = this.needsSource(current);
      if (needsSource) this.captures ??= this.dependencies.captures.list();
      this.profiles ??= this.dependencies.profiles.list();
      const target = needsSource
        ? (this.captures!.find(
            (capture) =>
              capture.id === current.selectedCaptureProfileId &&
              capture.game === current.activeGame,
          )?.captureTarget ?? null)
        : null;
      const sources =
        target && this.needsSource(current)
          ? await this.dependencies.listSources()
          : [];
      if (this.disposed || generation !== this.generation) return;
      const source = target
        ? (sources.find((candidate) =>
            workflowSourceMatches(candidate, target),
          ) ?? null)
        : null;
      const profileId = resolveAuraWorkflowProfile(
        current.auraWorkflows,
        { game: current.activeGame, source },
        this.profiles,
      );
      if (!profileId || profileId === settings.get().selectedProfileId) return;
      settings.update({ selectedProfileId: profileId });
    } catch (error) {
      logWarn("aura-workflows", "Unable to evaluate aura profile rules", {
        error: safeErrorMessage(error),
      });
    } finally {
      this.evaluating = false;
      if (this.queued && !this.disposed) {
        this.queued = false;
        void this.evaluate();
      }
    }
  }
}
