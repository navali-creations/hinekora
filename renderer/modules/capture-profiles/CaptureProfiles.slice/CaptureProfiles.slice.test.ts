import { beforeEach, describe, expect, it, vi } from "vitest";

import { createCaptureProfilesSlice } from "~/renderer/modules/capture-profiles/CaptureProfiles.slice/CaptureProfiles.slice";
import { createCaptureProfileTestFixture as createProfile } from "~/renderer/modules/capture-profiles/CaptureProfiles.test-utils";
import { createManagedRecorderStatusTestFixture as createManagedRecorderStatus } from "~/renderer/modules/managed-recorder/ManagedRecorder.test-utils";
import type { BoundStore } from "~/renderer/store/store.types";
import { createBoundStoreForTests } from "~/renderer/test/createBoundStoreForTests";
import { createPoeLeagueFixtureCatalog } from "~/types/test-fixtures/poe-leagues";

import {
  type CapturePreviewSource,
  type CaptureProfile,
  createDefaultSettings,
  getCurrentLeague,
  type ManagedRecorderStatus,
} from "~/types";

const poe1Source: CapturePreviewSource = {
  displayId: "display-poe1",
  height: 1080,
  id: "screen:poe1",
  kind: "screen",
  name: "PoE 1 Screen",
  thumbnailDataUrl: null,
  width: 1920,
};

const poe2Source: CapturePreviewSource = {
  displayId: "display-poe2",
  height: 1080,
  id: "screen:poe2",
  kind: "screen",
  name: "PoE 2 Screen",
  thumbnailDataUrl: null,
  width: 1920,
};

const poe2AltSource: CapturePreviewSource = {
  displayId: "display-poe2-alt",
  height: 1440,
  id: "screen:poe2-alt",
  kind: "screen",
  name: "PoE 2 Alt Screen",
  thumbnailDataUrl: null,
  width: 2560,
};

const poe1Profile = createProfile({
  captureTarget: {
    id: "display-poe1",
    kind: "display",
    label: "PoE 1 Screen",
  },
  game: "poe1",
  id: "poe1",
  name: "PoE 1 Capture",
});

const poe2Profile = createProfile({
  captureTarget: {
    id: "display-poe2",
    kind: "display",
    label: "PoE 2 Screen",
  },
  game: "poe2",
  id: "poe2",
  name: "PoE 2 Capture",
});

const poe2AltProfile = createProfile({
  captureTarget: {
    id: "display-poe2-alt",
    kind: "display",
    label: "PoE 2 Alt Screen",
  },
  game: "poe2",
  id: "poe2-alt",
  name: "PoE 2 Alt Capture",
});

function createSyncedLeagueStatus() {
  return {
    error: null,
    isFetching: false,
    lastSyncedAt: "2026-07-15T00:00:00.000Z",
    provider: "test-provider",
  };
}

function createFailedInitialLeagueStatus() {
  return {
    error: "offline",
    isFetching: false,
    lastSyncedAt: null,
    provider: "test-provider",
  };
}

describe("CaptureProfiles slice", () => {
  let captureProfilesChanged: ((profiles: CaptureProfile[]) => void) | null =
    null;
  const createCaptureProfile = vi.fn();
  const deleteCaptureProfile = vi.fn();
  const listCaptureProfiles = vi.fn();
  const updateCaptureProfile = vi.fn();
  const updateSettings = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    captureProfilesChanged = null;
    createCaptureProfile.mockResolvedValue(poe1Profile);
    deleteCaptureProfile.mockResolvedValue(undefined);
    listCaptureProfiles.mockResolvedValue([
      poe1Profile,
      poe2Profile,
      poe2AltProfile,
    ]);
    updateCaptureProfile.mockResolvedValue(poe1Profile);
    updateSettings.mockResolvedValue(undefined);

    Object.defineProperty(window, "electron", {
      configurable: true,
      value: {
        captureProfiles: {
          create: createCaptureProfile,
          delete: deleteCaptureProfile,
          list: listCaptureProfiles,
          onChanged: (callback: (profiles: CaptureProfile[]) => void) => {
            captureProfilesChanged = callback;

            return () => {
              captureProfilesChanged = null;
            };
          },
          update: updateCaptureProfile,
        },
      },
    });
  });

  function createTestStore() {
    const store = createBoundStoreForTests((set, get, api) => {
      const captureProfilesSlice = createCaptureProfilesSlice(set, get, api);

      return {
        ...captureProfilesSlice,
        capturePreview: {
          error: null,
          getThumbnail: vi.fn(),
          hydrate: vi.fn(),
          isLoading: false,
          refresh: vi.fn(),
          select: vi.fn(),
          selectedSourceId: poe1Source.id,
          sources: [poe1Source, poe2Source, poe2AltSource],
          startListening: vi.fn(),
          thumbnailsBySourceId: {},
        },
        settings: {
          hydrate: vi.fn(),
          update: updateSettings,
          value: {
            ...createDefaultSettings(),
            activeGame: "poe1",
            recordingFps: 30,
            selectedCaptureProfileId: poe1Profile.id,
          },
        },
        managedRecorder: {
          captureMode: "rewind",
          hydrate: vi.fn(),
          setCaptureMode: vi.fn(),
          startBuffer: vi.fn(),
          startListening: vi.fn(),
          startRunRecording: vi.fn(),
          status: null,
          stopBuffer: vi.fn(),
          stopRunRecording: vi.fn(),
        },
        poeLeagues: {
          byGame: createPoeLeagueFixtureCatalog(),
          errors: {},
          hydrate: vi.fn(),
          isFetchingByGame: { poe1: false, poe2: false },
          isSessionUserIdLoading: false,
          loadSessionUserId: vi.fn(),
          previousSessionUserIds: [],
          sessionUserId: null,
          sessionUserIdError: null,
          startListening: vi.fn(),
          statusByGame: {
            poe1: createSyncedLeagueStatus(),
            poe2: createSyncedLeagueStatus(),
          },
        },
      } as unknown as BoundStore;
    });

    store.setState((state) => ({
      captureProfiles: {
        ...state.captureProfiles,
        items: [poe1Profile, poe2Profile, poe2AltProfile],
        selectedProfileId: poe1Profile.id,
      },
    }));

    return store;
  }

  function createDeferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((next, fail) => {
      resolve = next;
      reject = fail;
    });

    return { promise, reject, resolve };
  }

  it("switches to the requested game's profile and capture target", async () => {
    const store = createTestStore();

    await store.getState().captureProfiles.selectForGame("poe2");

    expect(store.getState().captureProfiles.selectedProfileId).toBe("poe2");
    expect(store.getState().capturePreview.selectedSourceId).toBe(
      poe2Source.id,
    );
    expect(updateSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({
        activeGame: "poe2",
        activeLeague: "Standard",
        selectedCaptureProfileId: "poe2",
      }),
    );
  });
  it("uses the saved capture target when live source discovery is empty", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      capturePreview: {
        ...state.capturePreview,
        sources: [],
        selectedSourceId: null,
      },
    }));
    expect(
      await store.getState().captureProfiles.create("Offline source"),
    ).toMatchObject({ status: "applied" });
    expect(createCaptureProfile).toHaveBeenCalledWith(
      expect.objectContaining({ captureTarget: poe1Profile.captureTarget }),
    );
  });
  it.each(["create", "refresh"])(
    "keeps new profiles unselected when recording starts during %s",
    async (stage) => {
      const store = createTestStore();
      const creating = createDeferred<CaptureProfile>();
      const listing = createDeferred<CaptureProfile[]>();
      createCaptureProfile.mockReturnValueOnce(creating.promise);
      listCaptureProfiles.mockReturnValueOnce(listing.promise);
      const request = store.getState().captureProfiles.create("New");
      if (stage === "refresh") {
        creating.resolve(poe1Profile);
        await vi.waitFor(() => expect(listCaptureProfiles).toHaveBeenCalled());
      }
      store.setState((state) => ({
        managedRecorder: {
          ...state.managedRecorder,
          status: createManagedRecorderStatus({ bufferActive: true }),
        },
      }));
      if (stage === "create") creating.resolve(poe1Profile);
      else listing.resolve([poe1Profile]);
      expect(await request).toMatchObject({
        status: "created-not-applied",
        message: expect.stringContaining("recording started"),
      });
      expect(updateSettings).not.toHaveBeenCalled();
    },
  );
  it.each([
    ["update", "operation"],
    ["update", "refresh"],
    ["delete", "operation"],
    ["delete", "refresh"],
  ])(
    "ignores stale %s results when recording starts during %s",
    async (action, stage) => {
      const store = createTestStore();
      const operation = createDeferred<CaptureProfile>();
      const listing = createDeferred<CaptureProfile[]>();
      const api =
        action === "update" ? updateCaptureProfile : deleteCaptureProfile;
      api.mockReturnValueOnce(operation.promise);
      listCaptureProfiles.mockReturnValueOnce(listing.promise);
      const request =
        action === "update"
          ? store
              .getState()
              .captureProfiles.update({ id: "poe1", name: "Renamed" })
          : store.getState().captureProfiles.delete("poe1");
      if (stage === "refresh") {
        operation.resolve({ ...poe1Profile, name: "Renamed" });
        await vi.waitFor(() => expect(listCaptureProfiles).toHaveBeenCalled());
      }
      store.setState((state) => ({
        managedRecorder: {
          ...state.managedRecorder,
          status: createManagedRecorderStatus({ bufferActive: true }),
        },
      }));
      if (stage === "operation")
        operation.resolve({ ...poe1Profile, name: "Renamed" });
      else listing.resolve([]);
      await request;
      expect(store.getState().captureProfiles.items).toEqual([
        poe1Profile,
        poe2Profile,
        poe2AltProfile,
      ]);
      expect(updateSettings).not.toHaveBeenCalled();
    },
  );
  it("retains selection if recording begins as a newly created profile is selected", async () => {
    const store = createTestStore();
    const created = createProfile({ id: "created", game: "poe1" });
    createCaptureProfile.mockResolvedValueOnce(created);
    listCaptureProfiles.mockResolvedValueOnce([poe1Profile, created]);
    let started = false;
    const stop = store.subscribe((state) => {
      if (!started && state.captureProfiles.selectedProfileId === created.id) {
        started = true;
        store.setState({
          managedRecorder: {
            ...state.managedRecorder,
            status: createManagedRecorderStatus({ bufferActive: true }),
          },
        });
      }
    });
    expect(await store.getState().captureProfiles.create("New")).toMatchObject({
      status: "created-not-applied",
      message: expect.stringContaining("could not be selected"),
    });
    expect(store.getState().captureProfiles.selectedProfileId).toBe("poe1");
    expect(updateSettings).not.toHaveBeenCalled();
    stop();
  });
  it.each([false, true])(
    "blocks game selection if recording starts from a selection notification (has profile: %s)",
    async (hasProfile) => {
      const store = createTestStore();
      if (!hasProfile)
        store.setState((state) => ({
          captureProfiles: { ...state.captureProfiles, items: [poe1Profile] },
        }));
      let started = false;
      const stop = store.subscribe((state) => {
        if (!started && state.captureProfiles.selectedProfileId !== "poe1") {
          started = true;
          store.setState({
            managedRecorder: {
              ...state.managedRecorder,
              status: createManagedRecorderStatus({ bufferActive: true }),
            },
          });
        }
      });
      await store.getState().captureProfiles.selectForGame("poe2");
      expect(updateSettings).not.toHaveBeenCalled();
      stop();
    },
  );
  it("omits an unavailable or incompatible capture target and supports older settings without a league catalog", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      captureProfiles: {
        ...state.captureProfiles,
        items: [],
        selectedProfileId: null,
      },
      capturePreview: {
        ...state.capturePreview,
        selectedSourceId: poe1Source.id,
        sources: [{ ...poe1Source, kind: "window", game: "poe2" }],
      },
      settings: { ...state.settings, value: { activeGame: "poe1" } },
      poeLeagues: undefined as never,
    }));
    await store.getState().captureProfiles.create("New");
    expect(createCaptureProfile.mock.calls[0]![0]).not.toHaveProperty(
      "captureTarget",
    );
    expect(updateSettings).toHaveBeenCalled();
    store.setState((state) => ({
      captureProfiles: {
        ...state.captureProfiles,
        items: [],
        selectedProfileId: null,
      },
      capturePreview: {
        ...state.capturePreview,
        sources: [],
        selectedSourceId: null,
      },
    }));
    await store.getState().captureProfiles.selectForGame("poe2");
    expect(updateSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({
        activeGame: "poe2",
        selectedCaptureProfileId: null,
      }),
    );
  });
  it("reports non-Error creation failures and ignores persistence errors after recording starts", async () => {
    const store = createTestStore();
    createCaptureProfile.mockRejectedValueOnce("unknown");
    expect(await store.getState().captureProfiles.create("New")).toMatchObject({
      status: "failed",
      message: "Unable to create profile",
    });
    listCaptureProfiles.mockRejectedValueOnce("unknown");
    expect(await store.getState().captureProfiles.create("New")).toMatchObject({
      status: "created-not-applied",
      message: "The profile was saved, but profiles could not refresh.",
    });
    const saving = createDeferred<CaptureProfile>();
    updateCaptureProfile.mockReturnValueOnce(saving.promise);
    store.getState().captureProfiles.setProfileUnlocked(true);
    store.setState((state) => ({
      managedRecorder: {
        ...state.managedRecorder,
        status: createManagedRecorderStatus({ bufferActive: true }),
      },
    }));
    saving.reject(new Error("obsolete"));
    await Promise.resolve();
    await Promise.resolve();
    expect(store.getState().captureProfiles.error).toBeNull();
    const empty = createTestStore();
    empty.setState((state) => ({
      captureProfiles: { ...state.captureProfiles, items: [] },
    }));
    const settings = createDeferred<void>();
    updateSettings.mockReturnValueOnce(settings.promise);
    const request = empty.getState().captureProfiles.selectForGame("poe2");
    empty.setState((state) => ({
      managedRecorder: {
        ...state.managedRecorder,
        status: createManagedRecorderStatus({ bufferActive: true }),
      },
    }));
    settings.reject(new Error("obsolete"));
    await request;
    expect(empty.getState().captureProfiles.error).toBeNull();
  });

  it("does not persist a fallback league when selecting a profile during catalog fetch", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      poeLeagues: {
        ...state.poeLeagues,
        isFetchingByGame: { poe1: false, poe2: true },
        statusByGame: {
          ...state.poeLeagues.statusByGame,
          poe2: { ...createSyncedLeagueStatus(), isFetching: true },
        },
      },
    }));

    store.getState().captureProfiles.select("poe2-alt");

    await vi.waitFor(() => {
      expect(updateSettings).toHaveBeenCalled();
    });
    const update = updateSettings.mock.lastCall?.[0];
    expect(update).toMatchObject({
      activeGame: "poe2",
      selectedCaptureProfileId: "poe2-alt",
    });
    expect(update).not.toHaveProperty("activeLeague");
    expect(update).not.toHaveProperty("poe2SelectedLeague");
  });

  it("does not persist a fallback league when switching to a game without a profile during catalog fetch", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      captureProfiles: {
        ...state.captureProfiles,
        items: [poe1Profile],
      },
      poeLeagues: {
        ...state.poeLeagues,
        isFetchingByGame: { poe1: false, poe2: true },
        statusByGame: {
          ...state.poeLeagues.statusByGame,
          poe2: { ...createSyncedLeagueStatus(), isFetching: true },
        },
      },
    }));

    await store.getState().captureProfiles.selectForGame("poe2");

    const update = updateSettings.mock.lastCall?.[0];
    expect(update).toMatchObject({
      activeGame: "poe2",
      selectedCaptureProfileId: null,
    });
    expect(update).not.toHaveProperty("activeLeague");
    expect(update).not.toHaveProperty("poe2SelectedLeague");
  });

  it("does not persist a fallback league when selecting a profile after the first catalog refresh fails", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      poeLeagues: {
        ...state.poeLeagues,
        byGame: {
          ...state.poeLeagues.byGame,
          poe2: state.poeLeagues.byGame.poe2.filter(
            (league) => league.name === "Standard",
          ),
        },
        statusByGame: {
          ...state.poeLeagues.statusByGame,
          poe2: createFailedInitialLeagueStatus(),
        },
      },
    }));

    store.getState().captureProfiles.select("poe2-alt");

    await vi.waitFor(() => expect(updateSettings).toHaveBeenCalled());
    const update = updateSettings.mock.lastCall?.[0];
    expect(update).toMatchObject({
      activeGame: "poe2",
      selectedCaptureProfileId: "poe2-alt",
    });
    expect(update).not.toHaveProperty("activeLeague");
    expect(update).not.toHaveProperty("poe2SelectedLeague");
  });

  it("does not persist a fallback league when switching games after the first catalog refresh fails", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      captureProfiles: {
        ...state.captureProfiles,
        items: [poe1Profile],
      },
      poeLeagues: {
        ...state.poeLeagues,
        statusByGame: {
          ...state.poeLeagues.statusByGame,
          poe2: createFailedInitialLeagueStatus(),
        },
      },
    }));

    await store.getState().captureProfiles.selectForGame("poe2");

    const update = updateSettings.mock.lastCall?.[0];
    expect(update).toMatchObject({
      activeGame: "poe2",
      selectedCaptureProfileId: null,
    });
    expect(update).not.toHaveProperty("activeLeague");
    expect(update).not.toHaveProperty("poe2SelectedLeague");
  });

  it("persists the dynamic league when a fetched catalog is ready", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      captureProfiles: {
        ...state.captureProfiles,
        items: [poe1Profile],
      },
      settings: {
        ...state.settings,
        value: {
          ...state.settings.value!,
          poe2SelectedLeague: "Missing League",
        },
      },
    }));

    await store.getState().captureProfiles.selectForGame("poe2");

    expect(updateSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({
        activeGame: "poe2",
        activeLeague: "Runes of Aldur",
        poe2SelectedLeague: "Runes of Aldur",
      }),
    );
  });

  it("stores hydrate errors", async () => {
    listCaptureProfiles.mockRejectedValueOnce(
      new Error("profiles unavailable"),
    );
    const store = createTestStore();

    await store.getState().captureProfiles.hydrate();

    expect(store.getState().captureProfiles).toMatchObject({
      error: "profiles unavailable",
      isLoading: false,
    });
  });

  it("stores fallback hydrate errors for unknown failures", async () => {
    listCaptureProfiles.mockRejectedValueOnce("blocked");
    const store = createTestStore();

    await store.getState().captureProfiles.hydrate();

    expect(store.getState().captureProfiles).toMatchObject({
      error: "Load failed",
      isLoading: false,
    });
  });

  it("hydrates with default game fallback when settings are not loaded", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      settings: {
        ...state.settings,
        value: null,
      },
    }));

    await store.getState().captureProfiles.hydrate();

    expect(store.getState().captureProfiles.selectedProfileId).toBe(
      poe1Profile.id,
    );
    expect(updateSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({
        activeGame: "poe1",
        selectedCaptureProfileId: poe1Profile.id,
      }),
    );
  });

  it("ignores invalid persisted per-game profile memory while hydrating", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      settings: {
        ...state.settings,
        value: {
          ...state.settings.value!,
          activeGame: "poe2",
          selectedCaptureProfileId: null,
          selectedCaptureProfileIdsByGame: {
            poe1: null,
            poe2: "missing-profile",
          },
        },
      },
    }));

    await store.getState().captureProfiles.hydrate();

    expect(store.getState().captureProfiles.selectedProfileId).toBe(
      poe2Profile.id,
    );
  });

  it("hydrates with a cross-game fallback when the active game has no profile", async () => {
    listCaptureProfiles.mockResolvedValueOnce([poe1Profile]);
    const store = createTestStore();
    store.setState((state) => ({
      settings: {
        ...state.settings,
        value: {
          ...state.settings.value!,
          activeGame: "poe2",
          selectedCaptureProfileId: null,
        },
      },
    }));

    await store.getState().captureProfiles.hydrate();

    expect(store.getState().captureProfiles.selectedProfileId).toBe(
      poe1Profile.id,
    );
  });

  it("reports capture profile creation failures without rejecting", async () => {
    createCaptureProfile.mockRejectedValueOnce(new Error("create failed"));
    const store = createTestStore();

    await expect(
      store.getState().captureProfiles.create("Failed profile"),
    ).resolves.toEqual({
      message: "create failed",
      status: "failed",
    });
    expect(store.getState().captureProfiles.error).toBe("create failed");
    expect(listCaptureProfiles).not.toHaveBeenCalled();
  });

  it("hydrates with no selected profile when no profiles exist", async () => {
    listCaptureProfiles.mockResolvedValueOnce([]);
    const store = createTestStore();

    await store.getState().captureProfiles.hydrate();

    expect(store.getState().captureProfiles.selectedProfileId).toBeNull();
  });

  it("creates a profile for the active game and selects it", async () => {
    const createdProfile = createProfile({
      game: "poe2",
      id: "poe2-created",
      name: "Bossing",
      recordingEncoder: "hardware_h265",
      recordingFps: 60,
      recordingOutputResolution: "2560x1440",
    });
    createCaptureProfile.mockResolvedValueOnce(createdProfile);
    listCaptureProfiles.mockResolvedValueOnce([
      poe1Profile,
      poe2Profile,
      poe2AltProfile,
      createdProfile,
    ]);
    const store = createTestStore();
    store.setState((state) => ({
      settings: {
        ...state.settings,
        value: {
          ...state.settings.value!,
          activeGame: "poe2",
        },
      },
    }));

    const result = await store.getState().captureProfiles.create("Bossing", {
      recordingEncoder: "hardware_h265",
      recordingFps: 60,
      recordingOutputResolution: "2560x1440",
    });

    expect(createCaptureProfile).toHaveBeenCalledWith({
      captureTarget: {
        game: null,
        height: 1080,
        id: "display-poe1",
        kind: "display",
        label: "PoE 1 Screen",
        width: 1920,
      },
      game: "poe2",
      name: "Bossing",
      recordingEncoder: "hardware_h265",
      recordingFps: 60,
      recordingOutputResolution: "2560x1440",
    });
    expect(store.getState().captureProfiles.selectedProfileId).toBe(
      "poe2-created",
    );
    expect(updateSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({
        activeGame: "poe2",
        selectedCaptureProfileId: "poe2-created",
      }),
    );
    expect(result).toEqual({ profile: createdProfile, status: "applied" });
  });

  it("creates a profile with the default game when settings are not loaded", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      settings: {
        ...state.settings,
        value: null,
      },
    }));

    await store.getState().captureProfiles.create("Leveling");

    expect(createCaptureProfile).toHaveBeenCalledWith({
      captureTarget: {
        game: null,
        height: 1080,
        id: "display-poe1",
        kind: "display",
        label: "PoE 1 Screen",
        width: 1920,
      },
      game: "poe1",
      name: "Leveling",
    });
  });

  it("preserves the selected profile target when preview sources are unavailable", async () => {
    const createdProfile = createProfile({
      id: "poe1-created",
      name: "Mapping",
    });
    createCaptureProfile.mockResolvedValueOnce(createdProfile);
    listCaptureProfiles.mockResolvedValueOnce([poe1Profile, createdProfile]);
    const store = createTestStore();
    store.setState((state) => ({
      capturePreview: {
        ...state.capturePreview,
        selectedSourceId: "missing-window:poe1",
        sources: [
          {
            available: false,
            displayId: null,
            game: "poe1",
            height: null,
            id: "missing-window:poe1",
            kind: "window",
            name: "Path of Exile 1 (not running)",
            thumbnailDataUrl: null,
            width: null,
          },
        ],
      },
      captureProfiles: {
        ...state.captureProfiles,
        items: [poe1Profile],
        selectedProfileId: poe1Profile.id,
      },
    }));

    await store.getState().captureProfiles.create("Mapping");

    expect(createCaptureProfile).toHaveBeenCalledWith(
      expect.objectContaining({ captureTarget: poe1Profile.captureTarget }),
    );
  });

  it("reports a durable profile when selecting its settings fails", async () => {
    const createdProfile = createProfile({
      id: "created-with-failed-settings",
      name: "Created with failed settings",
      recordingFps: 60,
    });
    createCaptureProfile.mockResolvedValueOnce(createdProfile);
    listCaptureProfiles.mockResolvedValueOnce([poe1Profile, createdProfile]);
    updateSettings.mockRejectedValueOnce(new Error("settings failed"));
    const store = createTestStore();

    const result = await store
      .getState()
      .captureProfiles.create("Created with failed settings", {
        recordingFps: 60,
      });

    expect(result).toMatchObject({
      message: "settings failed",
      profile: createdProfile,
      status: "created-not-applied",
    });
    expect(store.getState().captureProfiles.selectedProfileId).toBe(
      poe1Profile.id,
    );
    expect(store.getState().captureProfiles.error).toBe("settings failed");
  });

  it("reports a durable profile when the profile list cannot refresh", async () => {
    const createdProfile = createProfile({
      id: "created-with-failed-refresh",
      name: "Created with failed refresh",
    });
    createCaptureProfile.mockResolvedValueOnce(createdProfile);
    listCaptureProfiles.mockRejectedValueOnce(new Error("refresh failed"));
    const store = createTestStore();

    const result = await store
      .getState()
      .captureProfiles.create("Created with failed refresh");

    expect(result).toMatchObject({
      message: expect.stringContaining("refresh failed"),
      profile: createdProfile,
      status: "created-not-applied",
    });
    expect(store.getState().captureProfiles.selectedProfileId).toBe(
      poe1Profile.id,
    );
    expect(store.getState().captureProfiles.error).toContain("refresh failed");
  });

  it("does not apply a newly created profile if recording starts meanwhile", async () => {
    const createdProfile = createProfile({
      id: "created-during-recording-start",
      name: "Created during recording start",
    });
    const createDeferredProfile = createDeferred<CaptureProfile>();
    createCaptureProfile.mockReturnValueOnce(createDeferredProfile.promise);
    const store = createTestStore();
    const createRequest = store
      .getState()
      .captureProfiles.create("Created during recording start");

    store.setState((state) => ({
      managedRecorder: {
        ...state.managedRecorder,
        status: createManagedRecorderStatus({ runRecordingActive: true }),
      },
    }));
    createDeferredProfile.resolve(createdProfile);
    const result = await createRequest;

    expect(result).toMatchObject({
      profile: createdProfile,
      status: "created-not-applied",
    });
    expect(listCaptureProfiles).not.toHaveBeenCalled();
    expect(updateSettings).not.toHaveBeenCalled();
  });

  it("updates the selected profile and reapplies its settings", async () => {
    const updatedProfile = {
      ...poe1Profile,
      recordingFps: 30,
    };
    updateCaptureProfile.mockResolvedValueOnce(updatedProfile);
    listCaptureProfiles.mockResolvedValueOnce([
      updatedProfile,
      poe2Profile,
      poe2AltProfile,
    ]);
    const store = createTestStore();

    await store
      .getState()
      .captureProfiles.update({ id: poe1Profile.id, recordingFps: 30 });

    expect(store.getState().captureProfiles.items[0]?.recordingFps).toBe(30);
    expect(store.getState().captureProfiles.selectedProfileId).toBe(
      poe1Profile.id,
    );
    expect(updateSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({
        recordingFps: 30,
        selectedCaptureProfileId: poe1Profile.id,
      }),
    );
  });

  it("updates an inactive profile without changing selection", async () => {
    const updatedProfile = {
      ...poe2AltProfile,
      recordingFps: 30,
    };
    updateCaptureProfile.mockResolvedValueOnce(updatedProfile);
    listCaptureProfiles.mockResolvedValueOnce([
      poe1Profile,
      poe2Profile,
      updatedProfile,
    ]);
    const store = createTestStore();

    await store
      .getState()
      .captureProfiles.update({ id: poe2AltProfile.id, recordingFps: 30 });

    expect(store.getState().captureProfiles.selectedProfileId).toBe(
      poe1Profile.id,
    );
    expect(updateSettings).not.toHaveBeenCalled();
  });

  it("reports missing profiles for profile-only selection", () => {
    const store = createTestStore();

    store.getState().captureProfiles.select("missing-profile");

    expect(store.getState().captureProfiles.error).toBe(
      "Capture profile not found",
    );
  });

  it("reports missing profiles for profile and preview-source selection", () => {
    const store = createTestStore();

    store.getState().captureProfiles.selectWithPreviewSource("missing-profile");

    expect(store.getState().captureProfiles.error).toBe(
      "Capture profile not found",
    );
  });

  it("selects the profile capture target in live preview when a profile is selected", () => {
    const store = createTestStore();

    store.getState().captureProfiles.selectWithPreviewSource("poe2-alt");

    expect(store.getState().captureProfiles.selectedProfileId).toBe("poe2-alt");
    expect(store.getState().capturePreview.selectedSourceId).toBe(
      poe2AltSource.id,
    );
    expect(updateSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({
        activeGame: "poe2",
        selectedCaptureProfileId: "poe2-alt",
      }),
    );
  });

  it.each([
    "profile-only selection",
    "profile and preview-source selection",
    "game selection",
  ] as const)(
    "blocks %s while recording or rewind is active",
    async (label) => {
      const store = createTestStore();
      store.setState((state) => ({
        managedRecorder: {
          ...state.managedRecorder,
          status: createManagedRecorderStatus({ runRecordingActive: true }),
        },
      }));

      if (label === "profile-only selection") {
        store.getState().captureProfiles.select("poe2-alt");
      } else if (label === "profile and preview-source selection") {
        store.getState().captureProfiles.selectWithPreviewSource("poe2-alt");
      } else {
        await store.getState().captureProfiles.selectForGame("poe2");
      }

      expect(store.getState().captureProfiles.selectedProfileId).toBe("poe1");
      expect(store.getState().capturePreview.selectedSourceId).toBe(
        poe1Source.id,
      );
      expect(updateSettings).not.toHaveBeenCalled();
    },
  );

  it("blocks profile creation while recording or rewind is active", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      managedRecorder: {
        ...state.managedRecorder,
        status: createManagedRecorderStatus({ runRecordingActive: true }),
      },
    }));

    await store.getState().captureProfiles.create("Bossing");

    expect(createCaptureProfile).not.toHaveBeenCalled();
    expect(listCaptureProfiles).not.toHaveBeenCalled();
    expect(store.getState().captureProfiles.selectedProfileId).toBe("poe1");
    expect(updateSettings).not.toHaveBeenCalled();
  });

  it("blocks profile updates while recording or rewind is active", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      managedRecorder: {
        ...state.managedRecorder,
        status: createManagedRecorderStatus({ runRecordingActive: true }),
      },
    }));

    await store
      .getState()
      .captureProfiles.update({ id: poe1Profile.id, recordingFps: 30 });

    expect(updateCaptureProfile).not.toHaveBeenCalled();
    expect(listCaptureProfiles).not.toHaveBeenCalled();
    expect(store.getState().captureProfiles.items[0]?.recordingFps).toBe(60);
    expect(updateSettings).not.toHaveBeenCalled();
  });

  it("ignores profile update results when recording starts before completion", async () => {
    const updateDeferred = createDeferred<CaptureProfile>();
    updateCaptureProfile.mockReturnValueOnce(updateDeferred.promise);
    const store = createTestStore();

    const update = store
      .getState()
      .captureProfiles.update({ id: poe1Profile.id, recordingFps: 30 });
    expect(updateCaptureProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        id: poe1Profile.id,
        recordingFps: 30,
      }),
    );

    store.setState((state) => ({
      managedRecorder: {
        ...state.managedRecorder,
        status: createManagedRecorderStatus({ runRecordingActive: true }),
      },
    }));
    updateDeferred.resolve({
      ...poe1Profile,
      recordingFps: 30,
    });
    await update;

    expect(listCaptureProfiles).not.toHaveBeenCalled();
    expect(store.getState().captureProfiles.items[0]?.recordingFps).toBe(60);
    expect(updateSettings).not.toHaveBeenCalled();
  });

  it("blocks profile deletion while recording or rewind is active", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      managedRecorder: {
        ...state.managedRecorder,
        status: createManagedRecorderStatus({ runRecordingActive: true }),
      },
    }));

    await store.getState().captureProfiles.delete(poe1Profile.id);

    expect(deleteCaptureProfile).not.toHaveBeenCalled();
    expect(listCaptureProfiles).not.toHaveBeenCalled();
    expect(store.getState().captureProfiles.selectedProfileId).toBe("poe1");
    expect(updateSettings).not.toHaveBeenCalled();
  });

  it("remembers the last selected capture profile for each game", async () => {
    const store = createTestStore();

    store.getState().captureProfiles.select("poe2-alt");
    store.getState().captureProfiles.select("poe1");
    await store.getState().captureProfiles.selectForGame("poe2");

    expect(store.getState().captureProfiles.selectedProfileId).toBe("poe2-alt");
    expect(store.getState().capturePreview.selectedSourceId).toBe(
      poe2AltSource.id,
    );
    expect(updateSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({
        selectedCaptureProfileId: "poe2-alt",
        selectedCaptureProfileIdsByGame: expect.objectContaining({
          poe2: "poe2-alt",
        }),
      }),
    );
  });

  it("restores per-game capture profile memory from persisted settings", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      settings: {
        ...state.settings,
        value: {
          ...state.settings.value!,
          selectedCaptureProfileIdsByGame: {
            poe1: "poe1",
            poe2: "poe2-alt",
          },
        },
      },
    }));

    await store.getState().captureProfiles.hydrate();
    await store.getState().captureProfiles.selectForGame("poe2");

    expect(store.getState().captureProfiles.selectedProfileId).toBe("poe2-alt");
    expect(store.getState().capturePreview.selectedSourceId).toBe(
      poe2AltSource.id,
    );
  });

  it("does not resave settings when persisted profile memory already matches", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      settings: {
        ...state.settings,
        value: {
          ...createDefaultSettings(),
          activeGame: "poe2",
          activeLeague: getCurrentLeague("poe2"),
          recordingFps: 60,
          selectedCaptureProfileId: "poe2-alt",
          selectedCaptureProfileIdsByGame: {
            poe2: "poe2-alt",
          },
        },
      },
    }));

    await store.getState().captureProfiles.hydrate();

    expect(store.getState().captureProfiles.selectedProfileId).toBe("poe2-alt");
    expect(updateSettings).not.toHaveBeenCalled();
  });

  it("restores the persisted selected capture profile even when active game is stale", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      settings: {
        ...state.settings,
        value: {
          ...createDefaultSettings(),
          activeGame: "poe1",
          selectedCaptureProfileId: "poe2-alt",
          selectedCaptureProfileIdsByGame: {
            poe2: "poe2-alt",
          },
        },
      },
    }));

    await store.getState().captureProfiles.hydrate();

    expect(store.getState().captureProfiles.selectedProfileId).toBe("poe2-alt");
    expect(updateSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({
        activeGame: "poe2",
        selectedCaptureProfileId: "poe2-alt",
        selectedCaptureProfileIdsByGame: {
          poe2: "poe2-alt",
        },
      }),
    );
  });

  it("removes a deleted inactive profile from persisted per-game memory", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      settings: {
        ...state.settings,
        value: {
          ...state.settings.value!,
          selectedCaptureProfileIdsByGame: {
            poe1: poe1Profile.id,
            poe2: poe2AltProfile.id,
          },
        },
      },
    }));
    listCaptureProfiles.mockResolvedValueOnce([poe1Profile, poe2Profile]);

    await store.getState().captureProfiles.delete(poe2AltProfile.id);

    expect(deleteCaptureProfile).toHaveBeenCalledWith(poe2AltProfile.id);
    expect(updateSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({
        selectedCaptureProfileId: poe1Profile.id,
        selectedCaptureProfileIdsByGame: {
          poe1: poe1Profile.id,
        },
      }),
    );
  });

  it("falls back after deleting the selected profile", async () => {
    const store = createTestStore();
    listCaptureProfiles.mockResolvedValueOnce([poe2Profile]);

    await store.getState().captureProfiles.delete(poe1Profile.id);

    expect(store.getState().captureProfiles.selectedProfileId).toBe(
      poe2Profile.id,
    );
  });

  it("clears selection after deleting the last selected profile", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      settings: {
        ...state.settings,
        value: null,
      },
    }));
    listCaptureProfiles.mockResolvedValueOnce([]);

    await store.getState().captureProfiles.delete(poe1Profile.id);

    expect(store.getState().captureProfiles.selectedProfileId).toBeNull();
  });

  it("prunes remembered profiles that disappear from the profile list", async () => {
    const store = createTestStore();

    store.getState().captureProfiles.select("poe2-alt");
    store.getState().captureProfiles.select("poe1");
    listCaptureProfiles.mockResolvedValueOnce([poe1Profile, poe2Profile]);

    await store.getState().captureProfiles.delete(poe2AltProfile.id);

    expect(updateSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({
        selectedCaptureProfileId: poe1Profile.id,
        selectedCaptureProfileIdsByGame: {
          poe1: poe1Profile.id,
        },
      }),
    );
  });

  it("clears the selected game's memory when no profile exists for that game", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      captureProfiles: {
        ...state.captureProfiles,
        items: [poe1Profile],
      },
      settings: {
        ...state.settings,
        value: {
          ...state.settings.value!,
          selectedCaptureProfileIdsByGame: {
            poe1: poe1Profile.id,
            poe2: poe2AltProfile.id,
          },
        },
      },
    }));

    await store.getState().captureProfiles.selectForGame("poe2");

    expect(store.getState().captureProfiles.selectedProfileId).toBeNull();
    expect(updateSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({
        activeGame: "poe2",
        selectedCaptureProfileId: null,
        selectedCaptureProfileIdsByGame: {
          poe1: poe1Profile.id,
        },
      }),
    );
  });

  it("stores game-switch persistence errors", async () => {
    updateSettings.mockRejectedValueOnce(new Error("settings offline"));
    const store = createTestStore();
    store.setState((state) => ({
      captureProfiles: {
        ...state.captureProfiles,
        items: [poe1Profile],
      },
    }));

    await store.getState().captureProfiles.selectForGame("poe2");

    expect(store.getState().captureProfiles.error).toBe("settings offline");
  });

  it("stores fallback game-switch persistence errors", async () => {
    updateSettings.mockRejectedValueOnce("failed");
    const store = createTestStore();
    store.setState((state) => ({
      captureProfiles: {
        ...state.captureProfiles,
        items: [poe1Profile],
      },
    }));

    await store.getState().captureProfiles.selectForGame("poe2");

    expect(store.getState().captureProfiles.error).toBe(
      "Unable to persist selected capture profile",
    );
  });

  it("can switch games without loaded settings or a matching profile", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      captureProfiles: {
        ...state.captureProfiles,
        items: [poe1Profile],
      },
      settings: {
        ...state.settings,
        value: null,
      },
    }));

    await store.getState().captureProfiles.selectForGame("poe2");

    expect(store.getState().captureProfiles.selectedProfileId).toBeNull();
    expect(updateSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({
        activeGame: "poe2",
        selectedCaptureProfileId: null,
        selectedCaptureProfileIdsByGame: {},
      }),
    );
  });

  it("saves current settings into the selected profile when unlocked", async () => {
    const store = createTestStore();
    updateCaptureProfile.mockResolvedValue({
      ...poe1Profile,
      recordingFps: 30,
    });

    store.getState().captureProfiles.setProfileUnlocked(true);

    await vi.waitFor(() => {
      expect(updateCaptureProfile).toHaveBeenCalledWith({
        id: poe1Profile.id,
        captureTarget: {
          game: null,
          height: 1080,
          id: "display-poe1",
          kind: "display",
          label: "PoE 1 Screen",
          width: 1920,
        },
        deathClipsEnabled: true,
        deathClipSeconds: 10,
        manualReplayShowPreview: true,
        manualReplaySeconds: 10,
        recordingAudioInputDeviceId: null,
        recordingAudioOutputDeviceId: null,
        recordingAutoStartMode: "off",
        recordingClipQuality: "high",
        recordingEncoder: "hardware_h264",
        recordingFps: 30,
        recordingHideOverlaysFromRecording: true,
        recordingHideOverlaysFromRewind: true,
        recordingOutputResolution: "native",
        recordingRunQuality: "moderate",
        recordingTrackBookmarksInRewind: true,
      });
    });
    expect(store.getState().captureProfiles.isProfileUnlocked).toBe(true);
    expect(store.getState().captureProfiles.items[0]?.recordingFps).toBe(30);
  });

  it("saves unlocked profile settings without a capture target when no source is selected", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      capturePreview: {
        ...state.capturePreview,
        selectedSourceId: "missing-source",
      },
    }));

    store.getState().captureProfiles.setProfileUnlocked(true);

    await vi.waitFor(() => {
      expect(updateCaptureProfile).toHaveBeenCalledWith(
        expect.not.objectContaining({
          captureTarget: expect.anything(),
        }),
      );
    });
  });

  it("saves unlocked profile settings without a target for another game's source", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      capturePreview: {
        ...state.capturePreview,
        selectedSourceId: "window:poe2",
        sources: [
          ...state.capturePreview.sources,
          {
            available: true,
            displayId: null,
            game: "poe2",
            height: 1440,
            id: "window:poe2",
            kind: "window",
            name: "Path of Exile 2",
            thumbnailDataUrl: null,
            width: 2560,
          },
        ],
      },
    }));

    store.getState().captureProfiles.setProfileUnlocked(true);

    await vi.waitFor(() => {
      expect(updateCaptureProfile).toHaveBeenCalledWith(
        expect.not.objectContaining({
          captureTarget: expect.anything(),
        }),
      );
    });
  });

  it("keeps unlocked persistence selection when the updated profile is not listed", async () => {
    updateCaptureProfile.mockResolvedValueOnce({
      ...poe1Profile,
      id: "poe1-recreated",
    });
    const store = createTestStore();

    store.getState().captureProfiles.setProfileUnlocked(true);

    await vi.waitFor(() => {
      expect(store.getState().captureProfiles.selectedProfileId).toBe(
        "poe1-recreated",
      );
    });
  });

  it("toggles profile lock state", async () => {
    const store = createTestStore();

    store.getState().captureProfiles.toggleProfileLock();

    await vi.waitFor(() => {
      expect(updateCaptureProfile).toHaveBeenCalled();
    });
    expect(store.getState().captureProfiles.isProfileUnlocked).toBe(true);

    store.getState().captureProfiles.toggleProfileLock();

    expect(store.getState().captureProfiles.isProfileUnlocked).toBe(false);
  });

  it("skips unlocked persistence when no profile is selected", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      captureProfiles: {
        ...state.captureProfiles,
        selectedProfileId: null,
      },
    }));

    store.getState().captureProfiles.setProfileUnlocked(true);
    await Promise.resolve();

    expect(updateCaptureProfile).not.toHaveBeenCalled();
    expect(store.getState().captureProfiles.isProfileUnlocked).toBe(true);
  });

  it("skips unlocked persistence when the selected profile is stale", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      captureProfiles: {
        ...state.captureProfiles,
        items: [poe2Profile],
      },
    }));

    store.getState().captureProfiles.setProfileUnlocked(true);
    await Promise.resolve();

    expect(updateCaptureProfile).not.toHaveBeenCalled();
    expect(store.getState().captureProfiles.isProfileUnlocked).toBe(true);
  });

  it("stores unlocked profile persistence errors", async () => {
    updateCaptureProfile.mockRejectedValueOnce(new Error("save failed"));
    const store = createTestStore();

    store.getState().captureProfiles.setProfileUnlocked(true);

    await vi.waitFor(() => {
      expect(store.getState().captureProfiles.error).toBe("save failed");
    });
  });

  it("stores fallback unlocked profile persistence errors", async () => {
    updateCaptureProfile.mockRejectedValueOnce("failed");
    const store = createTestStore();

    store.getState().captureProfiles.setProfileUnlocked(true);

    await vi.waitFor(() => {
      expect(store.getState().captureProfiles.error).toBe(
        "Unable to update selected capture profile",
      );
    });
  });

  it.each([
    ["rewind is active", { bufferActive: true }],
    ["run recording is active", { runRecordingActive: true }],
    ["recording is active", { recording: true }],
    ["recording is starting", { isStartingRecording: true }],
    ["recording is stopping", { isStoppingRecording: true }],
  ] satisfies Array<[string, Partial<ManagedRecorderStatus>]>)(
    "does not unlock while %s",
    async (_label, status) => {
      const store = createTestStore();
      store.setState((state) => ({
        managedRecorder: {
          ...state.managedRecorder,
          status: createManagedRecorderStatus(status),
        },
      }));

      store.getState().captureProfiles.setProfileUnlocked(true);

      await vi.waitFor(() => {
        expect(updateCaptureProfile).not.toHaveBeenCalled();
      });
      expect(store.getState().captureProfiles.isProfileUnlocked).toBe(false);
    },
  );

  it("ignores stale unlock persistence after the selection changes", async () => {
    let resolveUpdate: (profile: CaptureProfile) => void = () => undefined;
    updateCaptureProfile.mockReturnValue(
      new Promise<CaptureProfile>((resolve) => {
        resolveUpdate = resolve;
      }),
    );
    const store = createTestStore();

    store.getState().captureProfiles.setProfileUnlocked(true);
    store.getState().captureProfiles.select("poe2");
    resolveUpdate({
      ...poe1Profile,
      recordingFps: 30,
    });

    await vi.waitFor(() => {
      expect(updateCaptureProfile).toHaveBeenCalled();
    });
    expect(store.getState().captureProfiles.selectedProfileId).toBe("poe2");
    expect(store.getState().captureProfiles.items[0]?.recordingFps).toBe(60);
  });

  it("ignores unlock persistence results when recording starts before completion", async () => {
    const updateDeferred = createDeferred<CaptureProfile>();
    updateCaptureProfile.mockReturnValueOnce(updateDeferred.promise);
    const store = createTestStore();

    store.getState().captureProfiles.setProfileUnlocked(true);
    expect(updateCaptureProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        id: poe1Profile.id,
        recordingFps: 30,
      }),
    );

    store.setState((state) => ({
      managedRecorder: {
        ...state.managedRecorder,
        status: createManagedRecorderStatus({ runRecordingActive: true }),
      },
    }));
    updateDeferred.resolve({
      ...poe1Profile,
      recordingFps: 30,
    });

    await vi.waitFor(() => {
      expect(updateCaptureProfile).toHaveBeenCalled();
    });
    expect(store.getState().captureProfiles.items[0]?.recordingFps).toBe(60);
  });

  it("ignores stale selected profile persistence failures", async () => {
    let rejectFirstUpdate: (error: unknown) => void = () => undefined;
    const firstUpdate = new Promise<CaptureProfile>((_resolve, reject) => {
      rejectFirstUpdate = reject;
    });
    updateSettings
      .mockReturnValueOnce(firstUpdate)
      .mockResolvedValueOnce(undefined);
    const store = createTestStore();

    store.getState().captureProfiles.select("poe2");
    store.getState().captureProfiles.select("poe1");
    rejectFirstUpdate(new Error("stale failure"));
    await Promise.resolve();

    expect(store.getState().captureProfiles.error).toBeNull();
  });

  it("stores selected profile persistence errors", async () => {
    updateSettings.mockRejectedValueOnce(new Error("profile settings failed"));
    const store = createTestStore();

    store.getState().captureProfiles.select("poe2");

    await vi.waitFor(() => {
      expect(store.getState().captureProfiles.error).toBe(
        "profile settings failed",
      );
    });
  });

  it("stores fallback selected profile persistence errors", async () => {
    updateSettings.mockRejectedValueOnce("failed");
    const store = createTestStore();

    store.getState().captureProfiles.select("poe2");

    await vi.waitFor(() => {
      expect(store.getState().captureProfiles.error).toBe(
        "Unable to persist selected capture profile",
      );
    });
  });

  it("applies selected profile settings when settings are not loaded", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      settings: {
        ...state.settings,
        value: null,
      },
    }));

    store.getState().captureProfiles.select("poe2");

    await vi.waitFor(() => {
      expect(updateSettings).toHaveBeenLastCalledWith(
        expect.objectContaining({
          activeGame: "poe2",
          selectedCaptureProfileId: "poe2",
        }),
      );
    });
  });

  it("keeps the current selected profile when profile changes arrive before settings catch up", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      captureProfiles: {
        ...state.captureProfiles,
        selectedProfileId: poe2Profile.id,
      },
      settings: {
        ...state.settings,
        value: {
          ...state.settings.value!,
          activeGame: "poe1",
          selectedCaptureProfileId: poe2Profile.id,
        },
      },
    }));
    store.getState().captureProfiles.startListening();

    captureProfilesChanged?.([
      poe1Profile,
      {
        ...poe2Profile,
        captureTarget: {
          id: "display-poe2-next",
          kind: "display",
          label: "PoE 2 Next Screen",
        },
      },
    ]);

    expect(store.getState().captureProfiles.selectedProfileId).toBe(
      poe2Profile.id,
    );
    await vi.waitFor(() => {
      expect(updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          activeGame: "poe2",
          selectedCaptureProfileId: poe2Profile.id,
        }),
      );
    });
  });

  it("does not change selection or apply profile settings from profile changes while recording or rewind is active", () => {
    const store = createTestStore();
    store.setState((state) => ({
      managedRecorder: {
        ...state.managedRecorder,
        status: createManagedRecorderStatus({ runRecordingActive: true }),
      },
    }));
    store.getState().captureProfiles.startListening();

    captureProfilesChanged?.([poe2Profile]);

    expect(store.getState().captureProfiles.items).toEqual([poe2Profile]);
    expect(store.getState().captureProfiles.selectedProfileId).toBe(
      poe1Profile.id,
    );
    expect(updateSettings).not.toHaveBeenCalled();
  });

  it("falls back to the active game profile when the selected profile disappears", async () => {
    const store = createTestStore();
    store.setState((state) => ({
      captureProfiles: {
        ...state.captureProfiles,
        selectedProfileId: poe2AltProfile.id,
      },
      settings: {
        ...state.settings,
        value: {
          ...state.settings.value!,
          activeGame: "poe2",
          selectedCaptureProfileId: poe2AltProfile.id,
        },
      },
    }));
    store.getState().captureProfiles.startListening();

    captureProfilesChanged?.([poe1Profile, poe2Profile]);

    expect(store.getState().captureProfiles.selectedProfileId).toBe(
      poe2Profile.id,
    );
    await vi.waitFor(() => {
      expect(updateSettings).toHaveBeenLastCalledWith(
        expect.objectContaining({
          selectedCaptureProfileId: poe2Profile.id,
        }),
      );
    });
  });

  it("clears selection when changed profiles contain no fallback", () => {
    const store = createTestStore();
    store.setState((state) => ({
      captureProfiles: {
        ...state.captureProfiles,
        selectedProfileId: poe2AltProfile.id,
      },
      settings: {
        ...state.settings,
        value: {
          ...state.settings.value!,
          activeGame: "poe2",
          selectedCaptureProfileId: poe2AltProfile.id,
        },
      },
    }));
    store.getState().captureProfiles.startListening();

    captureProfilesChanged?.([]);

    expect(store.getState().captureProfiles.selectedProfileId).toBeNull();
  });

  it("uses default game fallback when profile changes arrive before settings load", () => {
    const store = createTestStore();
    store.setState((state) => ({
      captureProfiles: {
        ...state.captureProfiles,
        selectedProfileId: "missing-profile",
      },
      settings: {
        ...state.settings,
        value: null,
      },
    }));
    store.getState().captureProfiles.startListening();

    captureProfilesChanged?.([poe1Profile]);

    expect(store.getState().captureProfiles.selectedProfileId).toBe(
      poe1Profile.id,
    );
  });
});
