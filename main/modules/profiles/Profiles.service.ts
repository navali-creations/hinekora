import { BrowserWindow } from "electron";

import { DatabaseService } from "~/main/modules/database";
import { WindowName } from "~/main/modules/main-window/MainWindow.types";
import { logWarn } from "~/main/utils/app-log";
import {
  assertObject,
  assertString,
  handleValidationError,
  IpcValidationError,
  safeErrorMessage,
} from "~/main/utils/ipc-validation";
import {
  getIpcWindowRole,
  registerGuardedIpcHandler,
} from "~/main/utils/ipc-window-roles";

import {
  createDefaultProfile,
  hasRenderableAuraPlacements,
  type Profile,
  type ProfileCreateInput,
  ProfileCreateInputSchema,
  type ProfileDuplicateInput,
  ProfileDuplicateInputSchema,
  type ProfileUpdateInput,
  ProfileUpdateInputSchema,
  resolveAuraProfile,
} from "~/types";
import { SettingsStoreService } from "../settings-store/SettingsStore.service";
import { ProfilesChannel } from "./Profiles.channels";
import { ProfilesRepository } from "./Profiles.repository";

const profileChangeWindowRoles = new Set([
  WindowName.Main,
  WindowName.AuraOverlay,
  WindowName.RecorderOverlay,
]);
const PROFILES_SCOPE = "profiles";
const DEFAULT_AURA_PROFILE_NAME = "Default Aura Profile";

class ProfilesService {
  private static instance: ProfilesService | null = null;

  private readonly changeListeners = new Set<(profiles: Profile[]) => void>();
  private readonly repository: ProfilesRepository;

  static getInstance(): ProfilesService {
    if (!ProfilesService.instance) {
      ProfilesService.instance = new ProfilesService();
    }

    return ProfilesService.instance;
  }

  constructor() {
    this.repository = new ProfilesRepository(DatabaseService.getInstance());
    this.setupHandlers();
  }

  list(): Profile[] {
    return this.repository.list();
  }

  onDidChange(listener: (profiles: Profile[]) => void): () => void {
    this.changeListeners.add(listener);

    return () => {
      this.changeListeners.delete(listener);
    };
  }

  ensureDefaultProfile(): Profile {
    const profiles = this.list();
    const existingProfile = resolveAuraProfile(
      profiles,
      SettingsStoreService.getInstance().get().selectedProfileId,
    );
    if (existingProfile) {
      return existingProfile;
    }

    const database = DatabaseService.getInstance();
    const settingsStore = SettingsStoreService.getInstance();
    const created = database.transaction(() => {
      const defaults = [
        this.repository.create({ name: "PoE 1" }),
        this.repository.create({ name: "PoE 2" }),
      ];
      const selected =
        defaults[settingsStore.get().activeGame === "poe1" ? 0 : 1]!;
      const hasWorkflow = database.queryOne(
        database.kysely
          .selectFrom("settings")
          .select("key")
          .where("key", "=", "auraWorkflows"),
      );
      settingsStore.update({
        selectedProfileId: selected.id,
        ...(!hasWorkflow
          ? {
              auraWorkflows: {
                fallbackProfileId: null,
                whens: [{ id: "default-game", type: "game" as const }],
                options: defaults.map((_profile, index) => ({
                  id: `default-game-${index}`,
                  type: "game" as const,
                  operator: "and" as const,
                  conditions: [
                    {
                      whenId: "default-game",
                      game: index === 0 ? ("poe1" as const) : ("poe2" as const),
                      source: null,
                      width: null,
                      height: null,
                    },
                  ],
                })),
                rules: defaults.map((profile, index) => ({
                  id: `default-profile-${index}`,
                  profileId: profile.id,
                  enabled: true,
                  operator: "and" as const,
                  optionIds: [`default-game-${index}`],
                })),
              },
            }
          : {}),
      });
      return selected;
    });
    this.publishProfilesChanged();
    return created;
  }

  create(input: ProfileCreateInput): Profile {
    const profile = this.repository.create({
      ...ProfileCreateInputSchema.parse(input),
    });
    this.publishProfilesChanged();

    return profile;
  }

  duplicate(input: ProfileDuplicateInput): Profile {
    const parsed = ProfileDuplicateInputSchema.parse(input);
    const database = DatabaseService.getInstance();
    const duplicated = database.transaction(() => {
      const source = this.repository.get(parsed.sourceId);
      if (!source) {
        throw new IpcValidationError(
          ProfilesChannel.Duplicate,
          "source profile was not found",
        );
      }

      const emptyProfile = createDefaultProfile({
        game: null,
        name: parsed.name,
      });
      const profile: Profile = {
        ...emptyProfile,
        captureTarget: source.captureTarget,
        cropRegions: source.cropRegions,
        overlayPlacements: source.overlayPlacements,
        targetFps: source.targetFps,
      };
      this.repository.upsert(profile);

      return profile;
    });
    this.publishProfilesChanged();

    return duplicated;
  }

  update(input: ProfileUpdateInput): Profile {
    const profile = this.repository.update({
      ...ProfileUpdateInputSchema.parse(input),
    });
    this.publishProfilesChanged();

    return profile;
  }

  delete(id: string): Profile[] {
    const database = DatabaseService.getInstance();
    let remainingProfiles: Profile[] = [];
    database.transaction(() => {
      const profile = this.repository.get(id);
      if (!profile) {
        throw new IpcValidationError(
          ProfilesChannel.Delete,
          "profile was not found",
        );
      }

      if (this.repository.count() === 1) {
        this.repository.upsert(createResetProfile(profile));
      } else {
        this.repository.delete(id);
      }
      remainingProfiles = this.list();
    });
    this.publishProfilesChanged(remainingProfiles);

    return remainingProfiles;
  }

  deleteAll(fallbackId: string): Profile[] {
    const database = DatabaseService.getInstance();
    let remainingProfiles: Profile[] = [];
    database.transaction(() => {
      const fallback = this.repository.get(fallbackId);
      if (!fallback) {
        throw new IpcValidationError(
          ProfilesChannel.DeleteAll,
          "fallback profile was not found",
        );
      }

      this.repository.replaceAll([createResetProfile(fallback)]);
      remainingProfiles = this.list();
    });
    this.publishProfilesChanged(remainingProfiles);

    return remainingProfiles;
  }

  select(id: string): void {
    const settingsStore = SettingsStoreService.getInstance();
    const profile = this.list().find((item) => item.id === id) ?? null;
    if (!profile) {
      throw new IpcValidationError(
        ProfilesChannel.Select,
        "profile was not found",
      );
    }

    settingsStore.update({ selectedProfileId: id });
  }

  replaceAll(profiles: Profile[]): void {
    this.repository.replaceAll(profiles);
    this.publishProfilesChanged();
  }

  upsertMany(profiles: Profile[]): void {
    const database = DatabaseService.getInstance();
    database.transaction(() => {
      for (const profile of profiles) {
        this.repository.upsert(profile);
      }
    });
    this.publishProfilesChanged();
  }

  private publishProfilesChanged(profiles = this.list()): void {
    for (const listener of this.changeListeners) {
      try {
        listener(profiles);
      } catch (error) {
        logWarn(PROFILES_SCOPE, "Profile listener failed", {
          error: safeErrorMessage(error),
        });
      }
    }

    for (const window of BrowserWindow.getAllWindows()) {
      if (window.isDestroyed()) {
        continue;
      }

      const role = getIpcWindowRole({ sender: window.webContents });
      if (role && profileChangeWindowRoles.has(role)) {
        window.webContents.send(ProfilesChannel.Changed, profiles);
      }
    }
  }

  private setupHandlers(): void {
    registerGuardedIpcHandler(
      ProfilesChannel.List,
      [WindowName.Main, WindowName.AuraOverlay, WindowName.RecorderOverlay],
      () => this.list(),
    );
    registerGuardedIpcHandler(
      ProfilesChannel.Create,
      [WindowName.Main],
      (_event, input: unknown) => {
        try {
          assertObject(input, "profile", ProfilesChannel.Create);
          return this.create(input as ProfileCreateInput);
        } catch (error) {
          return handleValidationError(error);
        }
      },
    );
    registerGuardedIpcHandler(
      ProfilesChannel.Duplicate,
      [WindowName.Main],
      (_event, input: unknown) => {
        try {
          assertObject(input, "profile", ProfilesChannel.Duplicate);
          return this.duplicate(input as ProfileDuplicateInput);
        } catch (error) {
          return handleValidationError(error);
        }
      },
    );
    registerGuardedIpcHandler(
      ProfilesChannel.Update,
      [WindowName.Main, WindowName.AuraOverlay],
      (_event, input: unknown) => {
        try {
          assertObject(input, "profile", ProfilesChannel.Update);
          return this.update(input as ProfileUpdateInput);
        } catch (error) {
          return handleValidationError(error);
        }
      },
    );
    registerGuardedIpcHandler(
      ProfilesChannel.Delete,
      [WindowName.Main],
      (_event, id: unknown) => {
        try {
          assertString(id, "id", ProfilesChannel.Delete, {
            min: 1,
            max: 128,
          });
          return this.delete(id);
        } catch (error) {
          return handleValidationError(error);
        }
      },
    );
    registerGuardedIpcHandler(
      ProfilesChannel.DeleteAll,
      [WindowName.Main],
      (_event, fallbackId: unknown) => {
        try {
          assertString(fallbackId, "fallbackId", ProfilesChannel.DeleteAll, {
            min: 1,
            max: 128,
          });
          return this.deleteAll(fallbackId);
        } catch (error) {
          return handleValidationError(error);
        }
      },
    );
    registerGuardedIpcHandler(
      ProfilesChannel.Select,
      [WindowName.Main, WindowName.RecorderOverlay],
      (_event, id: unknown) => {
        try {
          assertString(id, "id", ProfilesChannel.Select, {
            min: 1,
            max: 128,
          });
          this.select(id);
        } catch (error) {
          return handleValidationError(error);
        }
      },
    );
  }
}

function createResetProfile(profile: Profile): Profile {
  return {
    ...profile,
    captureTarget: null,
    cropRegions: [],
    game: null,
    name: DEFAULT_AURA_PROFILE_NAME,
    overlayPlacements: [],
    targetFps: 30,
    updatedAt: new Date().toISOString(),
  };
}

export { hasRenderableAuraPlacements, ProfilesService, resolveAuraProfile };
