import { afterEach, describe, expect, it, vi } from "vitest";

import { mockIpcMainHandlers } from "~/main/test/ipc";
import { isWindowsOS } from "~/main/utils/platform";

import type { AppUpdateChannel } from "~/types";
import { UpdaterChannel } from "../Updater.channels";
import { UpdaterService } from "../Updater.service";

const electronMocks = vi.hoisted(() => {
  const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
  const autoUpdater = {
    checkForUpdates: vi.fn(),
    emit: (event: string, ...args: unknown[]) => {
      for (const listener of listeners.get(event) ?? []) {
        listener(...args);
      }
    },
    on: vi.fn((event: string, listener: (...args: unknown[]) => void) => {
      listeners.set(event, [...(listeners.get(event) ?? []), listener]);
      return autoUpdater;
    }),
    removeListener: vi.fn(
      (event: string, listener: (...args: unknown[]) => void) => {
        listeners.set(
          event,
          (listeners.get(event) ?? []).filter((entry) => entry !== listener),
        );
        return autoUpdater;
      },
    ),
    quitAndInstall: vi.fn(),
    reset: () => {
      listeners.clear();
      autoUpdater.checkForUpdates.mockReset();
      autoUpdater.on.mockClear();
      autoUpdater.removeListener.mockClear();
      autoUpdater.quitAndInstall.mockReset();
      autoUpdater.setFeedURL.mockReset();
    },
    setFeedURL: vi.fn(),
  };

  return {
    autoUpdater,
    getAppPath: vi.fn(),
    getVersion: vi.fn(),
    isPackaged: false,
    openExternal: vi.fn(),
  };
});

const fsMocks = vi.hoisted(() => ({
  existsSync: vi.fn(),
  readFileSync: vi.fn(),
}));

const settingsMocks = vi.hoisted(() => ({
  channel: "stable" as AppUpdateChannel,
}));

vi.mock("~/main/modules/settings-store/SettingsStore.service", () => ({
  SettingsStoreService: {
    getInstance: () => ({
      get: () => ({ appUpdateChannel: settingsMocks.channel }),
    }),
  },
}));

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();

  return {
    ...actual,
    existsSync: fsMocks.existsSync,
    readFileSync: fsMocks.readFileSync,
  };
});

vi.mock("electron", () => ({
  app: {
    get isPackaged() {
      return electronMocks.isPackaged;
    },
    getAppPath: electronMocks.getAppPath,
    getVersion: electronMocks.getVersion,
  },
  autoUpdater: electronMocks.autoUpdater,
  shell: {
    openExternal: electronMocks.openExternal,
  },
}));

const originalPlatformDescriptor = Object.getOwnPropertyDescriptor(
  process,
  "platform",
);
const originalResourcesPathDescriptor = Object.getOwnPropertyDescriptor(
  process,
  "resourcesPath",
);

function setPlatform(platform: NodeJS.Platform): void {
  Object.defineProperty(process, "platform", {
    configurable: true,
    enumerable: true,
    value: platform,
  });
}

function createWindow(send = vi.fn()) {
  return {
    webContents: { send },
  } as unknown as Electron.BrowserWindow;
}

function createPackagedLinuxUpdater(
  options: {
    fetch?: typeof fetch;
    openExternal?: (url: string) => Promise<void>;
    version?: string;
  } = {},
): UpdaterService {
  setPlatform("linux");
  electronMocks.isPackaged = true;
  electronMocks.getAppPath.mockReturnValue(process.cwd());
  electronMocks.getVersion.mockReturnValue(options.version ?? "1.0.0");
  if (options.fetch) {
    vi.stubGlobal("fetch", options.fetch);
  }
  if (options.openExternal) {
    electronMocks.openExternal.mockImplementation(options.openExternal);
  }

  return new UpdaterService();
}

function createJsonFetch(payload: unknown, ok = true): typeof fetch {
  return vi.fn().mockResolvedValue({
    ok,
    status: ok ? 200 : 500,
    statusText: ok ? "OK" : "Server Error",
    json: vi.fn().mockResolvedValue(payload),
  }) as unknown as typeof fetch;
}

function githubRelease(version: string, extra: Record<string, unknown> = {}) {
  return {
    tag_name: `v${version}`,
    name: `Hinekora v${version}`,
    html_url: `https://github.com/navali-creations/hinekora/releases/tag/v${version}`,
    body: "Beta release notes",
    published_at: "2026-12-10T10:00:00.000Z",
    prerelease: version.includes("-"),
    assets: [{ name: "RELEASES" }, { name: `hinekora-${version}-full.nupkg` }],
    ...extra,
  };
}

function createBetaUpdater(
  platform: NodeJS.Platform = "win32",
  squirrelInstalled = true,
) {
  vi.useFakeTimers();
  setPlatform(platform);
  mockIpcMainHandlers();
  electronMocks.isPackaged = true;
  electronMocks.getVersion.mockReturnValue("1.1.0-beta.2");
  fsMocks.existsSync.mockReturnValue(squirrelInstalled);
  settingsMocks.channel = "beta";
  const service = new UpdaterService();
  const send = vi.fn();
  service.initialize(createWindow(send));
  const internals = service as unknown as {
    checkForUpdatesViaGitHub(): Promise<void>;
    fetchLatestRelease(): Promise<ReturnType<typeof githubRelease> | null>;
    fetchRecentReleases(): Promise<Array<ReturnType<typeof githubRelease>>>;
    updateStatus: string;
    lastUpdateInfo: { latestVersion: string } | null;
  };
  return { service, internals, send };
}

afterEach(() => {
  settingsMocks.channel = "stable";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  electronMocks.autoUpdater.reset();
  electronMocks.getAppPath.mockReset();
  electronMocks.getVersion.mockReset();
  electronMocks.isPackaged = false;
  electronMocks.openExternal.mockReset();
  fsMocks.existsSync.mockReset();
  fsMocks.readFileSync.mockReset();
  if (originalPlatformDescriptor) {
    Object.defineProperty(process, "platform", originalPlatformDescriptor);
  }
  if (originalResourcesPathDescriptor) {
    Object.defineProperty(
      process,
      "resourcesPath",
      originalResourcesPathDescriptor,
    );
  } else {
    Reflect.deleteProperty(process, "resourcesPath");
  }
  delete (UpdaterService as unknown as { _instance?: UpdaterService })
    ._instance;
});

describe("UpdaterService beta channel", () => {
  it("selects the highest beta version by semver and excludes drafts and other prerelease channels", async () => {
    const fetchMock = createJsonFetch([
      githubRelease("2.0.0-alpha.1"),
      githubRelease("2.0.0-beta.1", { draft: true }),
      githubRelease("1.1.0-beta.2"),
      githubRelease("1.1.0-beta.10"),
      githubRelease("invalid"),
      githubRelease("3.0.0", { prerelease: true }),
      githubRelease("1.0.0"),
    ]);
    vi.stubGlobal("fetch", fetchMock);
    const { internals } = createBetaUpdater();

    await expect(internals.fetchLatestRelease()).resolves.toMatchObject({
      tag_name: "v1.1.0-beta.10",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/releases?per_page=100"),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("promotes beta users to a newer stable release", async () => {
    vi.stubGlobal(
      "fetch",
      createJsonFetch([githubRelease("1.1.0-beta.10"), githubRelease("1.1.0")]),
    );
    const { internals } = createBetaUpdater();
    await expect(internals.fetchLatestRelease()).resolves.toMatchObject({
      tag_name: "v1.1.0",
    });
  });

  it("downloads Windows beta updates from the release Squirrel feed and keeps GitHub metadata", async () => {
    vi.stubGlobal("fetch", createJsonFetch([githubRelease("1.1.0-beta.10")]));
    const { service, internals, send } = createBetaUpdater();
    expect(electronMocks.autoUpdater.setFeedURL).not.toHaveBeenCalled();

    await internals.checkForUpdatesViaGitHub();

    expect(electronMocks.autoUpdater.setFeedURL).toHaveBeenCalledWith({
      url: "https://github.com/navali-creations/hinekora/releases/download/v1.1.0-beta.10",
    });
    expect(
      electronMocks.autoUpdater.checkForUpdates,
    ).toHaveBeenCalledExactlyOnceWith();
    expect(send).toHaveBeenLastCalledWith(
      UpdaterChannel.OnStateChanged,
      expect.objectContaining({ status: "downloading" }),
    );
    service.checkForUpdates();
    expect(electronMocks.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1);

    electronMocks.autoUpdater.emit(
      "update-downloaded",
      {},
      "Squirrel notes",
      "1.1.0-beta10",
      null,
      "untrusted-url",
    );
    expect(send).toHaveBeenCalledWith(
      UpdaterChannel.OnStateChanged,
      expect.objectContaining({
        updateInfo: expect.objectContaining({
          latestVersion: "1.1.0-beta.10",
          releaseNotes: "Beta release notes",
          releaseUrl:
            "https://github.com/navali-creations/hinekora/releases/tag/v1.1.0-beta.10",
          manualDownload: false,
        }),
      }),
    );
    expect(service.installUpdate()).toEqual({ success: true });
    expect(electronMocks.autoUpdater.quitAndInstall).toHaveBeenCalledOnce();
  });

  it.each([
    { assets: [] },
    { assets: [{ name: "RELEASES" }] },
    { assets: [{ name: "app-full.nupkg" }] },
  ])("rejects incomplete native release assets: %j", async ({ assets }) => {
    vi.stubGlobal(
      "fetch",
      createJsonFetch([githubRelease("1.1.0-beta.3", { assets })]),
    );
    const { internals } = createBetaUpdater();
    await internals.checkForUpdatesViaGitHub();
    expect(electronMocks.autoUpdater.checkForUpdates).not.toHaveBeenCalled();
    expect(internals.updateStatus).toBe("error");
    expect(internals.lastUpdateInfo).toMatchObject({
      latestVersion: "1.1.0-beta.3",
    });
  });

  it("retries safely if Squirrel throws while checking", async () => {
    vi.stubGlobal("fetch", createJsonFetch([githubRelease("1.1.0-beta.3")]));
    const { internals } = createBetaUpdater();
    electronMocks.autoUpdater.checkForUpdates.mockImplementationOnce(() => {
      throw new Error("download failed");
    });
    await internals.checkForUpdatesViaGitHub();
    expect(internals.updateStatus).toBe("error");
    await internals.checkForUpdatesViaGitHub();
    expect(electronMocks.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(2);
  });

  it("does not run concurrent API checks", async () => {
    let resolveFetch!: (value: unknown) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { service, internals } = createBetaUpdater();
    const check = internals.checkForUpdatesViaGitHub();
    service.checkForUpdates();
    await internals.checkForUpdatesViaGitHub();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    resolveFetch({ ok: true, json: async () => [] });
    await check;
  });

  it.each(["linux", "darwin"] as const)(
    "offers a manual beta download on %s",
    async (platform) => {
      vi.stubGlobal("fetch", createJsonFetch([githubRelease("1.1.0-beta.10")]));
      const { service, internals, send } = createBetaUpdater(platform);
      await internals.checkForUpdatesViaGitHub();
      expect(send).toHaveBeenCalledWith(
        UpdaterChannel.OnStateChanged,
        expect.objectContaining({
          updateInfo: expect.objectContaining({ manualDownload: true }),
        }),
      );
      expect(service.installUpdate()).toEqual({ success: true });
      expect(electronMocks.openExternal).toHaveBeenCalledWith(
        "https://github.com/navali-creations/hinekora/releases/tag/v1.1.0-beta.10",
      );
      expect(electronMocks.autoUpdater.checkForUpdates).not.toHaveBeenCalled();
    },
  );

  it("offers manual downloads for a Windows beta installation without Squirrel", async () => {
    vi.stubGlobal("fetch", createJsonFetch([githubRelease("1.1.0-beta.10")]));
    const { service, internals } = createBetaUpdater("win32", false);
    await internals.checkForUpdatesViaGitHub();
    expect(service.installUpdate()).toEqual({ success: true });
    expect(electronMocks.openExternal).toHaveBeenCalledWith(
      "https://github.com/navali-creations/hinekora/releases/tag/v1.1.0-beta.10",
    );
  });

  it("keeps the active channel until restart", async () => {
    vi.stubGlobal("fetch", createJsonFetch([githubRelease("1.1.0-beta.10")]));
    const { internals } = createBetaUpdater();
    settingsMocks.channel = "stable";
    await expect(internals.fetchLatestRelease()).resolves.toMatchObject({
      tag_name: "v1.1.0-beta.10",
    });
  });

  it("keeps a beta build up to date if no newer release exists", async () => {
    vi.stubGlobal("fetch", createJsonFetch([githubRelease("1.1.0-beta.1")]));
    const { internals, send } = createBetaUpdater();
    await internals.checkForUpdatesViaGitHub();
    expect(send).toHaveBeenLastCalledWith(
      UpdaterChannel.OnStateChanged,
      expect.objectContaining({ status: "idle", updateInfo: null }),
    );
    expect(electronMocks.autoUpdater.checkForUpdates).not.toHaveBeenCalled();
  });

  it("handles an empty beta channel", async () => {
    vi.stubGlobal("fetch", createJsonFetch([]));
    const { internals } = createBetaUpdater();
    await expect(internals.fetchLatestRelease()).resolves.toBeNull();
  });

  it.each(["1.1.0-beta.1", "1.1.0"])(
    "does not offer an untrusted prerelease through the stable endpoint: %s",
    async (version) => {
      vi.stubGlobal(
        "fetch",
        createJsonFetch(githubRelease(version, { prerelease: true })),
      );
      const service = createPackagedLinuxUpdater();
      const internals = service as unknown as {
        fetchLatestRelease(): Promise<unknown>;
      };
      await expect(internals.fetchLatestRelease()).resolves.toBeNull();
    },
  );
});

describe("UpdaterService parsing helpers", () => {
  it("compares semantic versions", () => {
    const service = new UpdaterService();
    const internals = service as unknown as {
      isNewerVersion(current: string, latest: string): boolean;
      parseVersionFromName(name: string | null): string;
    };

    expect(internals.isNewerVersion("1.2.3", "1.2.4")).toBe(true);
    expect(internals.isNewerVersion("1.2.3", "1.3.0")).toBe(true);
    expect(internals.isNewerVersion("1.2.3", "2.0.0")).toBe(true);
    expect(internals.isNewerVersion("1.2.3", "1.2.3")).toBe(false);
    expect(internals.isNewerVersion("1.2.3", "1.2.2")).toBe(false);
    expect(internals.parseVersionFromName("Hinekora v2.3.4")).toBe("2.3.4");
    expect(internals.parseVersionFromName(null)).toBe("0.0.0");
    expect(internals.parseVersionFromName("latest")).toBe("latest");
    expect(internals.isNewerVersion("1.1.0-beta.2", "1.1.0-beta.10")).toBe(
      true,
    );
    expect(internals.isNewerVersion("1.1.0-beta.10", "1.1.0-beta.2")).toBe(
      false,
    );
    expect(internals.isNewerVersion("1.1.0-beta.10", "1.1.0")).toBe(true);
    expect(internals.isNewerVersion("1.1.0", "1.1.0-beta.11")).toBe(false);
    expect(internals.isNewerVersion("1.1.0+build.1", "1.1.0+build.2")).toBe(
      false,
    );
    expect(internals.isNewerVersion("invalid", "1.1.0")).toBe(false);
    expect(internals.isNewerVersion("1.0.0", "invalid")).toBe(false);
    expect(internals.parseVersionFromName("Hinekora v1.1.0-beta.10")).toBe(
      "1.1.0-beta.10",
    );
  });

  it("parses changelog releases, rich entries, subitems, and markdown content", () => {
    const service = new UpdaterService();
    const internals = service as unknown as {
      parseChangelog(markdown: string): unknown;
    };

    expect(
      internals.parseChangelog(`
## 1.2.0

### Patch Changes

- [\`abcdef1\`](https://github.com/navali-creations/hinekora/commit/abcdef1) Thanks [@seb](https://github.com/seb)! - Fix updater
More context
  - Keep Squirrel path intact
  - Keep updater status stable

#### Notes

Extra markdown.

### Minor Changes

- 1234567: Add overlays

### Patch Changes

- [\`fedcba9\`](https://github.com/navali-creations/hinekora/commit/fedcba9) Thanks [@seb](https://github.com/seb)!
# Ignored heading continuation

## 1.1.0

- Plain entry
`),
    ).toEqual([
      {
        version: "1.2.0",
        changeType: "Minor Changes",
        entries: [
          {
            description: "Fix updater More context",
            commitHash: "abcdef1",
            commitUrl:
              "https://github.com/navali-creations/hinekora/commit/abcdef1",
            contributor: "seb",
            contributorUrl: "https://github.com/seb",
            subItems: [
              "Keep Squirrel path intact",
              "Keep updater status stable",
            ],
            content: "#### Notes\n\nExtra markdown.",
          },
          {
            description: "Add overlays",
            commitHash: "1234567",
          },
          {
            description: "",
            commitHash: "fedcba9",
            commitUrl:
              "https://github.com/navali-creations/hinekora/commit/fedcba9",
            contributor: "seb",
            contributorUrl: "https://github.com/seb",
          },
        ],
      },
      {
        version: "1.1.0",
        changeType: "Changes",
        entries: [{ description: "Plain entry" }],
      },
    ]);
    expect(
      internals.parseChangelog(`
## 1.0.0

- Empty content


`),
    ).toEqual([
      {
        version: "1.0.0",
        changeType: "Changes",
        entries: [{ description: "Empty content" }],
      },
    ]);
    expect(
      internals.parseChangelog(`
## 1.0.1

- Parent
  -    

#### Empty section
`),
    ).toEqual([
      {
        version: "1.0.1",
        changeType: "Changes",
        entries: [
          {
            description: "Parent",
            content: "#### Empty section",
          },
        ],
      },
    ]);

    expect(
      internals.parseChangelog(`
## 1.0.2

- Paragraph content

Body paragraph
Second paragraph

- Heading content

#### First
#### Second
`),
    ).toEqual([
      {
        version: "1.0.2",
        changeType: "Changes",
        entries: [
          {
            description: "Paragraph content",
            content: "Body paragraph\nSecond paragraph",
          },
          {
            description: "Heading content",
            content: "#### First\n#### Second",
          },
        ],
      },
    ]);
  });

  it("maps GitHub release bodies to renderer release info", () => {
    const service = new UpdaterService();
    const internals = service as unknown as {
      isTrustedReleaseUrl(value: string | null | undefined): boolean;
      resolveTrustedReleaseUrl(value: string | null | undefined): string;
      toLatestReleaseInfo(release: unknown): unknown;
    };

    expect(
      internals.toLatestReleaseInfo({
        tag_name: "v3.0.0",
        name: "",
        body: "### Major Changes\n\n- Breaking change",
        published_at: "2026-06-12T10:00:00.000Z",
        html_url:
          "https://github.com/navali-creations/hinekora/releases/v3.0.0",
      }),
    ).toEqual({
      version: "3.0.0",
      name: "v3.0.0",
      body: "### Major Changes\n\n- Breaking change",
      publishedAt: "2026-06-12T10:00:00.000Z",
      url: "https://github.com/navali-creations/hinekora/releases/v3.0.0",
      changeType: "Major Changes",
      entries: [{ description: "Breaking change" }],
    });
    expect(
      internals.toLatestReleaseInfo({
        tag_name: "v3.0.1",
        name: "Patch",
        body: null,
        published_at: "2026-06-12T10:00:00.000Z",
        html_url:
          "https://github.com/navali-creations/hinekora/releases/v3.0.1",
      }),
    ).toEqual({
      version: "3.0.1",
      name: "Patch",
      body: "",
      publishedAt: "2026-06-12T10:00:00.000Z",
      url: "https://github.com/navali-creations/hinekora/releases/v3.0.1",
      changeType: "Changes",
      entries: [],
    });
    expect(
      internals.resolveTrustedReleaseUrl("https://example.test/release"),
    ).toBe("https://github.com/navali-creations/hinekora/releases/latest");
    expect(internals.resolveTrustedReleaseUrl(null)).toBe(
      "https://github.com/navali-creations/hinekora/releases/latest",
    );
    expect(internals.resolveTrustedReleaseUrl("not a url")).toBe(
      "https://github.com/navali-creations/hinekora/releases/latest",
    );
    expect(internals.isTrustedReleaseUrl(null)).toBe(false);
    expect(internals.isTrustedReleaseUrl("not a url")).toBe(false);
    expect(internals.isTrustedReleaseUrl("https://example.test/release")).toBe(
      false,
    );
    expect(
      internals.isTrustedReleaseUrl(
        "https://github.com/navali-creations/hinekora/releases/v3.0.0",
      ),
    ).toBe(true);
    expect(
      internals.resolveTrustedReleaseUrl(
        "https://github.com/navali-creations/hinekora/releases/v3.0.0",
      ),
    ).toBe("https://github.com/navali-creations/hinekora/releases/v3.0.0");
  });

  it("returns empty release body parsing results for empty changelog bodies", () => {
    const service = new UpdaterService();
    const internals = service as unknown as {
      parseChangelog(markdown: string): Array<{
        changeType: string;
        entries: unknown[];
      }>;
      parseReleaseBody(body: string): unknown;
    };

    expect(internals.parseReleaseBody("")).toEqual({
      changeType: "Changes",
      entries: [],
    });

    const parseChangelog = vi
      .spyOn(internals, "parseChangelog")
      .mockReturnValue([]);

    expect(internals.parseReleaseBody("ignored")).toEqual({
      changeType: "Changes",
      entries: [],
    });
    parseChangelog.mockRestore();
  });

  it("creates and reuses the singleton instance", () => {
    const first = UpdaterService.getInstance();
    const second = UpdaterService.getInstance();

    expect(first).toBe(second);
  });

  it("refuses install when no native update has been downloaded", () => {
    setPlatform("win32");
    const service = new UpdaterService();

    expect(service.installUpdate()).toEqual({
      success: false,
      error: "No update has been downloaded yet",
    });
    service.destroy();
    expect(
      (service as unknown as { mainWindow: Electron.BrowserWindow | null })
        .mainWindow,
    ).toBeNull();
  });

  it("initializes packaged Linux checks on timers and cleans them up", async () => {
    vi.useFakeTimers();
    const { handle } = mockIpcMainHandlers();
    const service = createPackagedLinuxUpdater({
      fetch: createJsonFetch({
        tag_name: "v1.0.0",
        html_url:
          "https://github.com/navali-creations/hinekora/releases/v1.0.0",
        name: "Hinekora v1.0.0",
        body: "",
        published_at: "2026-06-12T10:00:00.000Z",
      }),
      version: "1.0.0",
    });
    const checkForUpdates = vi
      .spyOn(service, "checkForUpdates")
      .mockReturnValue(undefined);
    const firstWindow = createWindow();
    const secondWindow = createWindow();

    service.initialize(firstWindow);
    service.initialize(secondWindow);

    expect(
      (service as unknown as { mainWindow: Electron.BrowserWindow }).mainWindow,
    ).toBe(secondWindow);
    expect(handle).toHaveBeenCalledTimes(4);

    await vi.advanceTimersByTimeAsync(10_000);
    expect(checkForUpdates).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    expect(checkForUpdates).toHaveBeenCalledTimes(2);

    service.destroy();
    expect(
      (service as unknown as { mainWindow: Electron.BrowserWindow | null })
        .mainWindow,
    ).toBeNull();
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    expect(checkForUpdates).toHaveBeenCalledTimes(2);
  });

  it("clears a pending initial update check during shutdown", async () => {
    vi.useFakeTimers();
    const service = createPackagedLinuxUpdater({
      fetch: createJsonFetch({
        tag_name: "v1.0.0",
        html_url:
          "https://github.com/navali-creations/hinekora/releases/v1.0.0",
        name: "Hinekora v1.0.0",
        body: "",
        published_at: "2026-06-12T10:00:00.000Z",
      }),
      version: "1.0.0",
    });
    const checkForUpdates = vi
      .spyOn(service, "checkForUpdates")
      .mockReturnValue(undefined);

    service.initialize(createWindow());
    service.destroy();
    await vi.advanceTimersByTimeAsync(10_000);

    expect(checkForUpdates).not.toHaveBeenCalled();
  });

  it("initializes native updater feeds and skips unsupported native platforms", () => {
    vi.useFakeTimers();
    const { handle } = mockIpcMainHandlers();
    setPlatform("win32");
    electronMocks.isPackaged = true;
    electronMocks.getVersion.mockReturnValue("1.2.3");
    fsMocks.existsSync.mockReturnValue(true);
    const service = new UpdaterService();

    service.initialize(createWindow());

    expect(electronMocks.autoUpdater.setFeedURL).toHaveBeenCalledWith({
      url: expect.stringContaining("/win32-"),
    });
    expect(handle).toHaveBeenCalledTimes(4);

    const unsupported = new UpdaterService();
    setPlatform("freebsd");

    unsupported.initialize(createWindow());

    expect(
      (
        unsupported as unknown as {
          autoUpdaterConfigured: boolean;
        }
      ).autoUpdaterConfigured,
    ).toBe(false);
  });

  it("skips native Windows updater setup when Squirrel Update.exe is missing", () => {
    const { handle } = mockIpcMainHandlers();
    setPlatform("win32");
    electronMocks.isPackaged = true;
    electronMocks.getVersion.mockReturnValue("1.2.3");
    fsMocks.existsSync.mockReturnValue(false);
    const service = new UpdaterService();

    service.initialize(createWindow());

    expect(electronMocks.autoUpdater.setFeedURL).not.toHaveBeenCalled();
    expect(handle).toHaveBeenCalledTimes(4);
  });

  it("checks GitHub releases on Linux and notifies the renderer when newer", async () => {
    const send = vi.fn();
    const service = createPackagedLinuxUpdater({
      fetch: createJsonFetch({
        tag_name: "v1.2.0",
        html_url:
          "https://github.com/navali-creations/hinekora/releases/v1.2.0",
        name: "",
        body: "Release notes",
        published_at: "2026-06-12T10:00:00.000Z",
      }),
      version: "1.0.0",
    });
    const internals = service as unknown as {
      checkForUpdatesViaGitHub(): Promise<void>;
      mainWindow: { webContents: { send: typeof send } };
      lastUpdateInfo: unknown;
    };
    internals.mainWindow = { webContents: { send } };

    await internals.checkForUpdatesViaGitHub();

    expect(internals.lastUpdateInfo).toMatchObject({
      updateAvailable: true,
      currentVersion: "1.0.0",
      latestVersion: "1.2.0",
      releaseName: "v1.2.0",
      manualDownload: true,
    });
    expect(send).toHaveBeenCalledWith(
      UpdaterChannel.OnStateChanged,
      expect.objectContaining({
        updateInfo: expect.objectContaining({ latestVersion: "1.2.0" }),
      }),
    );
  });

  it("keeps Linux updater idle when GitHub has no newer stable release", async () => {
    const send = vi.fn();
    const service = createPackagedLinuxUpdater({
      fetch: createJsonFetch({
        tag_name: "v1.0.0",
        html_url:
          "https://github.com/navali-creations/hinekora/releases/v1.0.0",
        name: "Hinekora v1.0.0",
        body: "",
        published_at: "2026-06-12T10:00:00.000Z",
      }),
      version: "1.0.0",
    });
    const internals = service as unknown as {
      checkForUpdatesViaGitHub(): Promise<void>;
      mainWindow: { webContents: { send: typeof send } };
      lastUpdateInfo: unknown;
    };
    internals.mainWindow = { webContents: { send } };

    await internals.checkForUpdatesViaGitHub();

    expect(internals.lastUpdateInfo).toBeNull();
    expect(send).toHaveBeenLastCalledWith(
      UpdaterChannel.OnStateChanged,
      expect.objectContaining({ status: "idle", updateInfo: null }),
    );
  });

  it("handles GitHub fetch failures without update info", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const service = createPackagedLinuxUpdater({
      fetch: createJsonFetch({ message: "nope" }, false),
    });
    const internals = service as unknown as {
      checkForUpdatesViaGitHub(): Promise<void>;
      fetchLatestRelease(): Promise<unknown>;
      fetchRecentReleases(): Promise<unknown[]>;
      lastUpdateInfo: unknown;
    };

    await expect(internals.fetchLatestRelease()).rejects.toThrow(
      "GitHub release request failed (500)",
    );
    await expect(internals.fetchRecentReleases()).rejects.toThrow(
      "GitHub release request failed (500)",
    );
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining(
        "WARN [updater] GitHub API responded with an error",
      ),
      expect.objectContaining({
        status: 500,
        statusText: "Server Error",
      }),
    );

    vi.spyOn(internals, "fetchLatestRelease").mockResolvedValue(null);
    await expect(internals.checkForUpdatesViaGitHub()).resolves.toBeUndefined();
    expect(internals.lastUpdateInfo).toBeNull();
  });

  it("keeps GitHub update checks non-fatal when fetch throws", async () => {
    const service = createPackagedLinuxUpdater({
      fetch: vi
        .fn()
        .mockRejectedValue(
          new Error("network down"),
        ) as unknown as typeof fetch,
    });
    const internals = service as unknown as {
      checkForUpdatesViaGitHub(): Promise<void>;
      lastUpdateInfo: unknown;
    };

    await expect(internals.checkForUpdatesViaGitHub()).resolves.toBeUndefined();
    expect(internals.lastUpdateInfo).toBeNull();
  });

  it("starts Linux update checks through the public check method", async () => {
    const service = createPackagedLinuxUpdater({
      fetch: createJsonFetch({
        tag_name: "v1.1.0",
        html_url:
          "https://github.com/navali-creations/hinekora/releases/v1.1.0",
        name: "Hinekora v1.1.0",
        body: "",
        published_at: "2026-06-12T10:00:00.000Z",
      }),
      version: "1.0.0",
    });
    const internals = service as unknown as {
      lastUpdateInfo: unknown;
      mainWindow: Electron.BrowserWindow;
    };
    internals.mainWindow = createWindow();

    expect(service.checkForUpdates()).toBeUndefined();
    await vi.waitFor(() => {
      expect(internals.lastUpdateInfo).toMatchObject({
        latestVersion: "1.1.0",
      });
    });
  });

  it("filters recent releases to stable releases only", async () => {
    const service = createPackagedLinuxUpdater({
      fetch: createJsonFetch([
        {
          tag_name: "v1.2.0",
          html_url:
            "https://github.com/navali-creations/hinekora/releases/v1.2.0",
          name: "Stable",
          body: "- Stable",
          published_at: "2026-06-12T10:00:00.000Z",
        },
        {
          tag_name: "v1.3.0-beta",
          html_url: "beta-url",
          name: "Beta",
          body: "",
          published_at: "2026-06-12T10:00:00.000Z",
          prerelease: true,
        },
        {
          tag_name: "v1.4.0",
          html_url: "draft-url",
          name: "Draft",
          body: "",
          published_at: "2026-06-12T10:00:00.000Z",
          draft: true,
        },
      ]),
    });
    const internals = service as unknown as {
      fetchRecentReleases(): Promise<unknown[]>;
    };

    await expect(internals.fetchRecentReleases()).resolves.toEqual([
      expect.objectContaining({ tag_name: "v1.2.0" }),
    ]);
  });

  it("wires native updater events into status and renderer notifications", () => {
    const send = vi.fn();
    setPlatform("win32");
    electronMocks.isPackaged = true;
    electronMocks.getVersion.mockReturnValue("1.0.0");
    const service = new UpdaterService();
    const internals = service as unknown as {
      lastUpdateInfo: unknown;
      mainWindow: { webContents: { send: typeof send } };
      updateDownloaded: boolean;
      updateStatus: string;
      wireAutoUpdaterEvents(): void;
    };
    internals.mainWindow = { webContents: { send } };

    internals.wireAutoUpdaterEvents();
    electronMocks.autoUpdater.emit("checking-for-update");
    electronMocks.autoUpdater.emit("update-available");
    expect(internals.updateStatus).toBe("downloading");
    expect(send).toHaveBeenCalledWith(
      UpdaterChannel.OnStateChanged,
      expect.objectContaining({
        downloadProgress: {
          percent: -1,
          totalBytes: 0,
          transferredBytes: 0,
        },
      }),
    );

    electronMocks.autoUpdater.emit(
      "update-downloaded",
      {},
      "Release notes",
      "Hinekora v2.0.0",
      "2026-06-12T10:00:00.000Z",
      "https://example.test/update",
    );

    expect(internals.updateDownloaded).toBe(true);
    expect(internals.updateStatus).toBe("ready");
    expect(internals.lastUpdateInfo).toMatchObject({
      currentVersion: "1.0.0",
      latestVersion: "2.0.0",
      manualDownload: false,
    });
    expect(send).toHaveBeenCalledWith(
      UpdaterChannel.OnStateChanged,
      expect.objectContaining({
        updateInfo: expect.objectContaining({ latestVersion: "2.0.0" }),
      }),
    );
    expect(send).toHaveBeenCalledWith(
      UpdaterChannel.OnStateChanged,
      expect.objectContaining({
        downloadProgress: {
          percent: 100,
          totalBytes: 0,
          transferredBytes: 0,
        },
      }),
    );

    electronMocks.autoUpdater.emit("update-not-available");
    expect(internals.updateStatus).toBe("idle");
    electronMocks.autoUpdater.emit("error", new Error("network down"));
    expect(internals.updateStatus).toBe("error");

    electronMocks.autoUpdater.emit(
      "update-downloaded",
      {},
      "",
      "",
      "2026-06-12T10:00:00.000Z",
      "https://github.com/navali-creations/hinekora/releases/v0.0.0",
    );
    expect(internals.lastUpdateInfo).toMatchObject({
      latestVersion: "0.0.0",
      releaseName: "v0.0.0",
      releaseNotes: "",
    });
  });

  it("checks native updater only when packaged and configured", () => {
    setPlatform("win32");
    electronMocks.isPackaged = true;
    electronMocks.getVersion.mockReturnValue("1.0.0");
    const service = new UpdaterService();
    const internals = service as unknown as { autoUpdaterConfigured: boolean };
    internals.autoUpdaterConfigured = true;

    expect(service.checkForUpdates()).toBeUndefined();
    expect(electronMocks.autoUpdater.checkForUpdates).toHaveBeenCalled();

    electronMocks.isPackaged = false;
    const devService = new UpdaterService();
    expect(devService.checkForUpdates()).toBeUndefined();
  });

  it("handles native update checks that are unconfigured, unsupported, or failing", () => {
    setPlatform("win32");
    electronMocks.isPackaged = true;
    electronMocks.getVersion.mockReturnValue("1.0.0");
    const unconfigured = new UpdaterService();
    expect(unconfigured.checkForUpdates()).toBeUndefined();

    setPlatform("freebsd");
    const unsupported = new UpdaterService();
    expect(unsupported.checkForUpdates()).toBeUndefined();

    setPlatform("win32");
    electronMocks.autoUpdater.checkForUpdates.mockImplementation(() => {
      throw new Error("check failed");
    });
    const failing = new UpdaterService();
    (
      failing as unknown as {
        autoUpdaterConfigured: boolean;
        lastUpdateInfo: unknown;
      }
    ).autoUpdaterConfigured = true;
    (
      failing as unknown as {
        autoUpdaterConfigured: boolean;
        lastUpdateInfo: unknown;
      }
    ).lastUpdateInfo = { latestVersion: "2.0.0" };

    expect(failing.checkForUpdates()).toBeUndefined();
  });

  it("detects Windows Squirrel Update.exe availability", () => {
    setPlatform("darwin");
    const supportedNonWindows = new UpdaterService();
    const supportedNonWindowsInternals = supportedNonWindows as unknown as {
      canUseNativeAutoUpdater(): boolean;
    };
    expect(supportedNonWindowsInternals.canUseNativeAutoUpdater()).toBe(true);

    setPlatform("win32");
    const missing = new UpdaterService();
    const missingInternals = missing as unknown as {
      canUseNativeAutoUpdater(): boolean;
    };
    fsMocks.existsSync.mockReturnValue(false);
    expect(missingInternals.canUseNativeAutoUpdater()).toBe(!isWindowsOS());

    const present = new UpdaterService();
    const presentInternals = present as unknown as {
      canUseNativeAutoUpdater(): boolean;
    };
    fsMocks.existsSync.mockReturnValue(true);
    expect(presentInternals.canUseNativeAutoUpdater()).toBe(true);
  });

  it("opens release pages for Linux installs", () => {
    const openExternal = vi.fn().mockResolvedValue(undefined);
    const service = createPackagedLinuxUpdater({ openExternal });
    const internals = service as unknown as {
      lastUpdateInfo: { releaseUrl: string } | null;
    };
    internals.lastUpdateInfo = {
      releaseUrl:
        "https://github.com/navali-creations/hinekora/releases/v1.2.0",
    };

    expect(service.installUpdate()).toEqual({ success: true });
    expect(openExternal).toHaveBeenCalledWith(
      "https://github.com/navali-creations/hinekora/releases/v1.2.0",
    );
  });

  it("opens the latest release page when no trusted Linux update info is cached", () => {
    const openExternal = vi.fn().mockResolvedValue(undefined);
    const service = createPackagedLinuxUpdater({ openExternal });
    const internals = service as unknown as {
      lastUpdateInfo: { releaseUrl: string } | null;
    };

    expect(service.installUpdate()).toEqual({ success: true });
    expect(openExternal).toHaveBeenCalledWith(
      "https://github.com/navali-creations/hinekora/releases/latest",
    );

    openExternal.mockClear();
    internals.lastUpdateInfo = { releaseUrl: "https://example.test/release" };

    expect(service.installUpdate()).toEqual({ success: true });
    expect(openExternal).toHaveBeenCalledWith(
      "https://github.com/navali-creations/hinekora/releases/latest",
    );
  });

  it("runs native quit-and-install only after a downloaded update", () => {
    setPlatform("win32");
    const service = new UpdaterService();
    const internals = service as unknown as { updateDownloaded: boolean };
    internals.updateDownloaded = true;

    expect(service.installUpdate()).toEqual({ success: true });
    expect(electronMocks.autoUpdater.quitAndInstall).toHaveBeenCalled();
  });

  it("returns native install errors without throwing", () => {
    setPlatform("win32");
    electronMocks.autoUpdater.quitAndInstall.mockImplementation(() => {
      throw new Error("install failed");
    });
    const service = new UpdaterService();
    const internals = service as unknown as { updateDownloaded: boolean };
    internals.updateDownloaded = true;

    expect(service.installUpdate()).toEqual({
      success: false,
      error: "install failed",
    });
  });

  it("returns unknown native install errors without throwing", () => {
    setPlatform("win32");
    electronMocks.autoUpdater.quitAndInstall.mockImplementation(() => {
      throw "install failed";
    });
    const service = new UpdaterService();
    const internals = service as unknown as { updateDownloaded: boolean };
    internals.updateDownloaded = true;

    expect(service.installUpdate()).toEqual({
      success: false,
      error: "Unknown install error",
    });
  });

  it("registers IPC handlers for update and release metadata", async () => {
    const { handlers } = mockIpcMainHandlers();
    setPlatform("linux");
    electronMocks.isPackaged = false;
    electronMocks.getAppPath.mockReturnValue(process.cwd());
    electronMocks.getVersion.mockReturnValue("1.0.0");
    vi.stubGlobal(
      "fetch",
      createJsonFetch([
        {
          tag_name: "v1.1.0",
          html_url:
            "https://github.com/navali-creations/hinekora/releases/v1.1.0",
          name: "Hinekora v1.1.0",
          body: "- Fix one",
          published_at: "2026-06-12T10:00:00.000Z",
        },
      ]),
    );
    fsMocks.readFileSync.mockReturnValue("## 1.1.0\n\n- Changelog entry");
    electronMocks.openExternal.mockResolvedValue(undefined);
    const service = new UpdaterService();
    service.initialize({
      webContents: { send: vi.fn() },
    } as unknown as Electron.BrowserWindow);

    expect(
      await handlers.get(UpdaterChannel.CheckForUpdates)?.({}),
    ).toBeUndefined();
    expect(await handlers.get(UpdaterChannel.InstallUpdate)?.({})).toEqual({
      success: true,
    });
    expect(await handlers.get(UpdaterChannel.GetRecentReleases)?.({})).toEqual([
      expect.objectContaining({
        version: "1.1.0",
        entries: [{ description: "Fix one" }],
      }),
    ]);
    expect(await handlers.get(UpdaterChannel.GetChangelog)?.({})).toEqual({
      success: true,
      releases: [
        {
          version: "1.1.0",
          changeType: "Changes",
          entries: [{ description: "Changelog entry" }],
        },
      ],
    });

    electronMocks.isPackaged = true;
    Object.defineProperty(process, "resourcesPath", {
      configurable: true,
      value: "C:/Hinekora/resources",
    });
    fsMocks.readFileSync.mockClear();
    fsMocks.readFileSync.mockReturnValue("## 1.2.0\n\n- Packaged entry");

    expect(await handlers.get(UpdaterChannel.GetChangelog)?.({})).toEqual({
      success: true,
      releases: [
        {
          version: "1.2.0",
          changeType: "Changes",
          entries: [{ description: "Packaged entry" }],
        },
      ],
    });
    expect(fsMocks.readFileSync).toHaveBeenCalledWith(
      expect.stringContaining("CHANGELOG.md"),
      "utf-8",
    );
  });

  it("handles updater IPC failure paths and non-Linux download states", async () => {
    const { handlers } = mockIpcMainHandlers();
    setPlatform("win32");
    electronMocks.isPackaged = false;
    electronMocks.getAppPath.mockReturnValue(process.cwd());
    electronMocks.getVersion.mockReturnValue("1.0.0");
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockRejectedValue(
          new Error("network down"),
        ) as unknown as typeof fetch,
    );
    fsMocks.readFileSync.mockImplementation(() => {
      throw new Error("missing changelog");
    });
    const service = new UpdaterService();
    service.initialize(createWindow());

    expect(await handlers.get(UpdaterChannel.GetRecentReleases)?.({})).toEqual(
      [],
    );
    expect(await handlers.get(UpdaterChannel.GetChangelog)?.({})).toEqual({
      success: false,
      releases: [],
      error: "missing changelog",
    });
  });
});

describe("UpdaterService response validation and shutdown", () => {
  it("skips malformed entries while keeping valid releases and normalizing null metadata", async () => {
    vi.stubGlobal(
      "fetch",
      createJsonFetch([
        null,
        {},
        githubRelease("9.0.0-beta.1", { tag_name: 42 }),
        githubRelease("8.0.0-beta.1", { assets: [{ name: null }] }),
        githubRelease("1.1.0-beta.3", {
          name: null,
          body: null,
          html_url: "javascript:alert(1)",
        }),
      ]),
    );
    const { service, internals, send } = createBetaUpdater("linux");
    await internals.checkForUpdatesViaGitHub();
    expect(send).toHaveBeenLastCalledWith(
      UpdaterChannel.OnStateChanged,
      expect.objectContaining({
        status: "ready",
        updateInfo: expect.objectContaining({
          latestVersion: "1.1.0-beta.3",
          releaseNotes: "",
          releaseUrl: "https://github.com/navali-creations/hinekora/releases",
        }),
      }),
    );
    expect(service.installUpdate()).toEqual({ success: true });
    expect(electronMocks.openExternal).toHaveBeenCalledWith(
      "https://github.com/navali-creations/hinekora/releases",
    );
  });
  it.each([
    null,
    {},
    Array.from({ length: 101 }, () => githubRelease("1.1.0-beta.3")),
  ])("reports invalid release lists and recovers on retry", async (payload) => {
    const fetchMock = createJsonFetch(payload);
    vi.stubGlobal("fetch", fetchMock);
    const { internals, send } = createBetaUpdater();
    await internals.checkForUpdatesViaGitHub();
    expect(send).toHaveBeenLastCalledWith(
      UpdaterChannel.OnStateChanged,
      expect.objectContaining({
        status: "error",
        updateInfo: null,
        error: expect.stringContaining("Try again"),
      }),
    );
    vi.stubGlobal("fetch", createJsonFetch([githubRelease("1.1.0-beta.3")]));
    await internals.checkForUpdatesViaGitHub();
    expect(send).toHaveBeenLastCalledWith(
      UpdaterChannel.OnStateChanged,
      expect.objectContaining({ status: "downloading", error: null }),
    );
  });
  it("rejects malformed stable releases and normalizes nullable metadata", async () => {
    const service = createPackagedLinuxUpdater({ fetch: createJsonFetch({}) });
    const internals = service as unknown as {
      fetchLatestRelease(): Promise<unknown>;
    };
    await expect(internals.fetchLatestRelease()).rejects.toThrow(
      "Invalid GitHub release response",
    );
    vi.stubGlobal(
      "fetch",
      createJsonFetch(githubRelease("1.1.0", { name: null, body: null })),
    );
    await expect(internals.fetchLatestRelease()).resolves.toMatchObject({
      name: "",
      body: "",
    });
  });
  it.each(["resolve", "reject"])(
    "aborts active requests and ignores late %s after shutdown",
    async (outcome) => {
      let resolveResponse!: (response: unknown) => void;
      let rejectResponse!: (error: Error) => void;
      const fetchMock = vi.fn(
        () =>
          new Promise((resolve, reject) => {
            resolveResponse = resolve;
            rejectResponse = reject;
          }),
      );
      vi.stubGlobal("fetch", fetchMock);
      const { service, internals, send } = createBetaUpdater();
      const pending = internals.checkForUpdatesViaGitHub();
      const signal = (
        fetchMock.mock.calls[0] as unknown as [string, RequestInit]
      )[1].signal!;
      service.destroy();
      expect(signal.aborted).toBe(true);
      if (outcome === "resolve")
        resolveResponse({
          ok: true,
          json: async () => [githubRelease("1.1.0-beta.3")],
        });
      else rejectResponse(new Error("aborted"));
      await pending;
      await internals.checkForUpdatesViaGitHub();
      service.checkForUpdates();
      service.initialize(createWindow());
      service.destroy();
      expect(fetchMock).toHaveBeenCalledOnce();
      expect(send).not.toHaveBeenCalled();
      expect(electronMocks.autoUpdater.checkForUpdates).not.toHaveBeenCalled();
      expect(electronMocks.autoUpdater.setFeedURL).not.toHaveBeenCalled();
      expect(service.installUpdate()).toEqual({
        success: false,
        error: "Updater has stopped",
      });
      await expect(internals.fetchRecentReleases()).rejects.toThrow();
    },
  );
  it("removes only its own native listeners and ignores native events after shutdown", () => {
    const external = vi.fn();
    electronMocks.autoUpdater.on("update-available", external);
    const { service, send } = createBetaUpdater();
    service.destroy();
    service.destroy();
    electronMocks.autoUpdater.emit("update-available");
    electronMocks.autoUpdater.emit("update-downloaded", {}, "", "", null, "");
    electronMocks.autoUpdater.emit("error", new Error("late"));
    expect(external).toHaveBeenCalledOnce();
    expect(send).not.toHaveBeenCalled();
    expect(electronMocks.autoUpdater.removeListener).toHaveBeenCalledTimes(5);
  });
  it("sends native failures with no metadata and clears the error when checking again", () => {
    const { send } = createBetaUpdater();
    electronMocks.autoUpdater.emit("error", new Error("secret"));
    expect(send).toHaveBeenLastCalledWith(
      UpdaterChannel.OnStateChanged,
      expect.objectContaining({
        status: "error",
        updateInfo: null,
        error: "Could not check or download updates. Try again.",
      }),
    );
    electronMocks.autoUpdater.emit("checking-for-update");
    expect(send).toHaveBeenLastCalledWith(
      UpdaterChannel.OnStateChanged,
      expect.objectContaining({ status: "idle", error: null }),
    );
  });
});
