import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { app, autoUpdater, type BrowserWindow, shell } from "electron";
import { gt, prerelease, rcompare, valid } from "semver";
import { z } from "zod";

import { WindowName } from "~/main/modules/main-window/MainWindow.types";
import { SettingsStoreService } from "~/main/modules/settings-store/SettingsStore.service";
import { logError, logInfo, logWarn } from "~/main/utils/app-log";
import { safeErrorMessage } from "~/main/utils/ipc-validation";
import { registerGuardedIpcHandler } from "~/main/utils/ipc-window-roles";
import { isWindowsOS } from "~/main/utils/platform";
import { resolveDevFile } from "~/main/utils/resolve-dev-path";

import type { AppUpdateChannel } from "~/types";
import type {
  ChangelogEntry,
  ChangelogRelease,
  LatestReleaseInfo,
} from "./Updater.api";
import { UpdaterChannel } from "./Updater.channels";
import type {
  DownloadProgress,
  UpdateInfo,
  UpdaterState,
  UpdateStatus,
} from "./Updater.dto";

const GitHubReleaseSchema = z.object({
  tag_name: z.string().min(1).max(256),
  html_url: z.string().max(2048),
  name: z
    .string()
    .max(256)
    .nullable()
    .transform((value) => value ?? ""),
  body: z
    .string()
    .max(125_000)
    .nullable()
    .transform((value) => value ?? ""),
  published_at: z.string().max(64),
  draft: z.boolean().optional(),
  prerelease: z.boolean().optional(),
  assets: z
    .array(z.object({ name: z.string().min(1).max(256) }))
    .max(1000)
    .optional(),
});
type GitHubRelease = z.infer<typeof GitHubReleaseSchema>;

const GITHUB_OWNER = "navali-creations";
const GITHUB_REPO = "hinekora";
const APP_NAME = "Hinekora";
const CHECK_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes
const INITIAL_CHECK_DELAY_MS = 10_000; // 10 seconds after startup
const RECENT_RELEASES_LIMIT = 5;
const BETA_RELEASES_LIMIT = 100;
const GITHUB_FETCH_TIMEOUT_MS = 10_000;
const GITHUB_RELEASES_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
const GITHUB_RELEASE_PATH_PREFIX = `/${GITHUB_OWNER}/${GITHUB_REPO}/releases/`;
const UPDATER_LOG_SCOPE = "updater";

class UpdaterService {
  private static _instance: UpdaterService;
  private initialCheckTimeout: ReturnType<typeof setTimeout> | null = null;
  private checkInterval: ReturnType<typeof setInterval> | null = null;
  private mainWindow: BrowserWindow | null = null;
  private lastUpdateInfo: UpdateInfo | null = null;
  private updateStatus: UpdateStatus = "idle";
  private updateDownloaded = false;
  private initialized = false;
  private autoUpdaterConfigured = false;
  private updateChannel: AppUpdateChannel = "stable";
  private checkingForUpdate = false;
  private nativeBetaUpdates = false;
  private pendingRelease: GitHubRelease | null = null;
  private readonly lifetimeController = new AbortController();
  private removeNativeListeners: (() => void) | null = null;
  private updateError: string | null = null;
  private downloadProgress: DownloadProgress = {
    percent: 0,
    transferredBytes: 0,
    totalBytes: 0,
  };

  static getInstance(): UpdaterService {
    if (!UpdaterService._instance) {
      UpdaterService._instance = new UpdaterService();
    }
    return UpdaterService._instance;
  }

  /**
   * Initialize the updater: configure autoUpdater feed (win32/darwin) or
   * GitHub API polling (linux), wire events, register IPC handlers, and
   * start periodic checks.
   *
   * On Windows, Electron's autoUpdater is powered by Squirrel.Windows which
   * handles atomic updates, rollback, shortcut management, and delta updates.
   * On macOS it uses Squirrel.Mac.
   * On Linux, autoUpdater is not supported — we poll the GitHub API for new
   * releases and direct the user to the releases page to download manually.
   */
  public initialize(mainWindow: BrowserWindow): void {
    if (this.lifetimeController.signal.aborted) return;
    if (this.initialized) {
      this.mainWindow = mainWindow;
      return;
    }

    this.initialized = true;
    this.mainWindow = mainWindow;
    // Keep the channel fixed for this session: Squirrel may already be
    // downloading an update, which it can also install on the next launch.
    this.updateChannel =
      SettingsStoreService.getInstance().get().appUpdateChannel;

    if (!app.isPackaged) {
      logInfo(UPDATER_LOG_SCOPE, "Skipping auto-update setup", {
        reason: "app is not packaged",
      });
      this.registerIpcHandlers();
      return;
    }

    if (this.updateChannel === "beta") {
      this.nativeBetaUpdates =
        process.platform === "win32" && this.canUseNativeAutoUpdater();
      if (this.nativeBetaUpdates) this.wireAutoUpdaterEvents();
      this.registerIpcHandlers();
      this.startPeriodicChecks();
      return;
    }

    if (process.platform === "linux") {
      // Linux: use GitHub API polling (no autoUpdater support)
      logInfo(UPDATER_LOG_SCOPE, "Linux detected; using GitHub API checks");
      this.registerIpcHandlers();
      this.startPeriodicChecks();
      return;
    }

    if (!["win32", "darwin"].includes(process.platform)) {
      logInfo(UPDATER_LOG_SCOPE, "Native autoUpdater unsupported", {
        platform: process.platform,
      });
      this.registerIpcHandlers();
      return;
    }

    if (!this.canUseNativeAutoUpdater()) {
      this.registerIpcHandlers();
      return;
    }

    // Configure the Squirrel update feed.
    // update.electronjs.org is the free Electron update service that proxies
    // GitHub Releases in the format Squirrel expects (RELEASES file for
    // Windows, JSON for macOS).
    const feedURL = `https://update.electronjs.org/${GITHUB_OWNER}/${GITHUB_REPO}/${
      process.platform
    }-${process.arch}/${app.getVersion()}`;

    logInfo(UPDATER_LOG_SCOPE, "Setting feed URL", { feedURL });
    autoUpdater.setFeedURL({ url: feedURL });
    this.autoUpdaterConfigured = true;

    this.wireAutoUpdaterEvents();
    this.registerIpcHandlers();
    this.startPeriodicChecks();
  }

  /**
   * Clean up interval on shutdown.
   */
  public destroy(): void {
    this.lifetimeController.abort();
    this.removeNativeListeners?.();
    this.removeNativeListeners = null;
    if (this.initialCheckTimeout) {
      clearTimeout(this.initialCheckTimeout);
      this.initialCheckTimeout = null;
    }
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
    }
    this.mainWindow = null;
  }

  // ─── Periodic checks ──────────────────────────────────────────────────

  private startPeriodicChecks(): void {
    // Initial check after a short delay so we don't block startup
    this.initialCheckTimeout = setTimeout(() => {
      this.initialCheckTimeout = null;
      this.checkForUpdates();
    }, INITIAL_CHECK_DELAY_MS);

    // Periodic checks
    this.checkInterval = setInterval(() => {
      this.checkForUpdates();
    }, CHECK_INTERVAL_MS);
  }

  // ─── autoUpdater event wiring (win32/darwin only) ─────────────────────

  private wireAutoUpdaterEvents(): void {
    const handleChecking = () => {
      logInfo(UPDATER_LOG_SCOPE, "Checking for update");
      this.updateStatus = "idle";
      this.updateError = null;
      this.sendState();
    };

    const handleAvailable = () => {
      logInfo(UPDATER_LOG_SCOPE, "Update available; downloading");
      this.updateStatus = "downloading";

      // We don't get granular download progress from Squirrel, so we send an
      // indeterminate progress (percent = -1) to let the UI show a spinner or
      // indeterminate bar.
      this.sendProgress({ percent: -1, transferredBytes: 0, totalBytes: 0 });
    };

    const handleUnavailable = () => {
      logInfo(UPDATER_LOG_SCOPE, "No update available");
      this.updateStatus = "idle";
      this.lastUpdateInfo = null;
      this.sendState();
    };

    const handleDownloaded = (
      _event: Electron.Event,
      releaseNotes: string,
      releaseName: string,
      _releaseDate: Date,
      updateURL: string,
    ) => {
      logInfo(UPDATER_LOG_SCOPE, "Update downloaded", {
        releaseName: releaseName || null,
      });

      this.updateDownloaded = true;
      this.updateStatus = "ready";
      this.updateError = null;

      // Build an UpdateInfo from whatever autoUpdater gives us
      const release = this.pendingRelease;
      const latestVersion = release
        ? release.tag_name.replace(/^v/, "")
        : this.parseVersionFromName(releaseName);

      const info: UpdateInfo = {
        updateAvailable: true,
        currentVersion: app.getVersion(),
        latestVersion,
        releaseUrl: this.resolveTrustedReleaseUrl(
          release?.html_url ?? updateURL,
        ),
        releaseName: release?.name || releaseName || `v${latestVersion}`,
        releaseNotes: release?.body || releaseNotes || "",
        publishedAt: release?.published_at ?? new Date().toISOString(),
        manualDownload: false,
      };

      this.lastUpdateInfo = info;

      // Also send progress = 100% so any progress UI completes
      this.sendProgress({ percent: 100, transferredBytes: 0, totalBytes: 0 });
    };

    const handleError = (err: Error) => {
      logError(UPDATER_LOG_SCOPE, "Native updater error", {
        error: safeErrorMessage(err),
      });
      this.failUpdate();
    };

    autoUpdater.on("checking-for-update", handleChecking);
    autoUpdater.on("update-available", handleAvailable);
    autoUpdater.on("update-not-available", handleUnavailable);
    autoUpdater.on("update-downloaded", handleDownloaded);
    autoUpdater.on("error", handleError);
    this.removeNativeListeners = () => {
      autoUpdater.removeListener("checking-for-update", handleChecking);
      autoUpdater.removeListener("update-available", handleAvailable);
      autoUpdater.removeListener("update-not-available", handleUnavailable);
      autoUpdater.removeListener("update-downloaded", handleDownloaded);
      autoUpdater.removeListener("error", handleError);
    };
  }

  // ─── IPC handlers ─────────────────────────────────────────────────────

  private registerIpcHandlers(): void {
    registerGuardedIpcHandler(
      UpdaterChannel.CheckForUpdates,
      [WindowName.Main],
      async () => {
        return this.checkForUpdates();
      },
    );

    registerGuardedIpcHandler(
      UpdaterChannel.InstallUpdate,
      [WindowName.Main],
      async () => {
        return this.installUpdate();
      },
    );

    // Fetch recent GitHub releases (for the "What's New" modal tabs)
    registerGuardedIpcHandler(
      UpdaterChannel.GetRecentReleases,
      [WindowName.Main],
      async () => {
        try {
          const releases = await this.fetchRecentReleases();
          return releases.map((release) => this.toLatestReleaseInfo(release));
        } catch (error) {
          logError(UPDATER_LOG_SCOPE, "Failed to fetch recent releases", {
            error: safeErrorMessage(error),
          });
          return [];
        }
      },
    );

    // Read and parse CHANGELOG.md from disk (for Changelog page)
    registerGuardedIpcHandler(
      UpdaterChannel.GetChangelog,
      [WindowName.Main],
      async () => {
        try {
          const changelogPath = app.isPackaged
            ? join(process.resourcesPath, "CHANGELOG.md")
            : resolveDevFile(app.getAppPath(), "CHANGELOG.md");

          const content = readFileSync(changelogPath, "utf-8");
          const releases = this.parseChangelog(content);
          return { success: true, releases };
        } catch (error) {
          logError(UPDATER_LOG_SCOPE, "Failed to read CHANGELOG.md", {
            error: safeErrorMessage(error),
          });
          return {
            success: false,
            releases: [],
            error: (error as Error).message,
          };
        }
      },
    );
  }

  // ─── Public methods ───────────────────────────────────────────────────

  /**
   * Trigger an update check.
   *
   * - win32/darwin: calls autoUpdater.checkForUpdates() which auto-downloads
   *   if an update is found.
   * - linux: fetches the GitHub API to compare versions and notifies the
   *   renderer if a newer release exists.
   */
  public checkForUpdates(): void {
    if (this.lifetimeController.signal.aborted) return;
    if (!app.isPackaged) {
      logInfo(UPDATER_LOG_SCOPE, "Skipping update check", {
        reason: "app is not packaged",
      });
      return;
    }

    if (
      this.checkingForUpdate ||
      this.updateDownloaded ||
      this.updateStatus === "downloading"
    ) {
      this.sendState();
      return;
    }

    if (process.platform === "linux" || this.updateChannel === "beta") {
      this.checkForUpdatesViaGitHub();
      return;
    }

    if (!["win32", "darwin"].includes(process.platform)) {
      return;
    }

    if (!this.autoUpdaterConfigured) {
      logInfo(UPDATER_LOG_SCOPE, "Skipping update check", {
        reason: "native autoUpdater is not configured",
      });
      return;
    }

    try {
      autoUpdater.checkForUpdates();
    } catch (err) {
      logError(UPDATER_LOG_SCOPE, "checkForUpdates failed", {
        error: safeErrorMessage(err),
      });
      this.failUpdate();
    }
  }

  /**
   * Apply the downloaded update.
   *
   * - win32/darwin: calls autoUpdater.quitAndInstall() which quits the app,
   *   lets Squirrel swap files atomically, and relaunches.
   * - linux: opens the GitHub Releases page in the default browser so the
   *   user can download the new .deb/.rpm manually.
   */
  public installUpdate(): { success: boolean; error?: string } {
    if (this.lifetimeController.signal.aborted) {
      return { success: false, error: "Updater has stopped" };
    }
    if (process.platform === "linux" || this.lastUpdateInfo?.manualDownload) {
      return this.openReleasePage();
    }

    if (!this.updateDownloaded) {
      return { success: false, error: "No update has been downloaded yet" };
    }

    try {
      logInfo(UPDATER_LOG_SCOPE, "Quitting and installing update");
      // autoUpdater.quitAndInstall() will:
      // 1. Quit the running app
      // 2. Squirrel applies the update (atomic file swap)
      // 3. Relaunch the new version
      autoUpdater.quitAndInstall();
      return { success: true };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unknown install error";
      logError(UPDATER_LOG_SCOPE, "Install failed", { error: message });
      return { success: false, error: message };
    }
  }

  // ─── GitHub API checks (Linux and beta channel) ───────────────────────

  /**
   * Fetch the latest release from the GitHub API and compare versions.
   * Windows beta updates download through the release's Squirrel feed.
   * Other GitHub checks offer the release page for manual download.
   */
  private async checkForUpdatesViaGitHub(): Promise<void> {
    if (this.checkingForUpdate || this.lifetimeController.signal.aborted)
      return;
    this.checkingForUpdate = true;
    this.updateStatus = "idle";
    this.updateError = null;
    try {
      const release = await this.fetchLatestRelease();
      if (this.lifetimeController.signal.aborted) return;
      if (!release) {
        this.lastUpdateInfo = null;
        this.updateStatus = "idle";
        this.sendState();
        return;
      }

      const currentVersion = app.getVersion();
      const latestVersion = release.tag_name.replace(/^v/, "");
      const updateAvailable = this.isNewerVersion(
        currentVersion,
        latestVersion,
      );

      if (!updateAvailable) {
        logInfo(UPDATER_LOG_SCOPE, "App is up to date", {
          currentVersion,
        });
        this.lastUpdateInfo = null;
        this.updateStatus = "idle";
        this.sendState();
        return;
      }

      logInfo(UPDATER_LOG_SCOPE, "Update available", {
        currentVersion,
        latestVersion,
      });

      this.lastUpdateInfo = {
        updateAvailable: true,
        currentVersion,
        latestVersion,
        releaseUrl: this.resolveTrustedReleaseUrl(release.html_url),
        releaseName: release.name || `v${latestVersion}`,
        releaseNotes: release.body,
        publishedAt: release.published_at,
        manualDownload: !this.nativeBetaUpdates,
      };

      if (this.nativeBetaUpdates) {
        // A release's Squirrel manifest and packages share this directory.
        // Construct the URL locally rather than trusting a remote asset URL.
        if (
          !release.assets?.some((asset) => asset.name === "RELEASES") ||
          !release.assets.some((asset) => asset.name.endsWith("-full.nupkg"))
        ) {
          throw new Error("Release is missing Squirrel update assets");
        }
        this.pendingRelease = release;
        const url = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/${encodeURIComponent(release.tag_name)}`;
        autoUpdater.setFeedURL({ url });
        this.updateStatus = "downloading";
        this.sendProgress({ percent: -1, transferredBytes: 0, totalBytes: 0 });
        autoUpdater.checkForUpdates();
        return;
      }

      // Manual downloads are ready immediately: the user opens the release page.
      this.updateStatus = "ready";

      this.sendState();
    } catch (error) {
      if (this.lifetimeController.signal.aborted) return;
      logError(UPDATER_LOG_SCOPE, "GitHub API check failed", {
        error: safeErrorMessage(error),
      });
      this.failUpdate();
    } finally {
      this.checkingForUpdate = false;
    }
  }

  /**
   * Fetch the newest eligible version for the active channel.
   */
  private async fetchLatestRelease(): Promise<GitHubRelease | null> {
    if (this.updateChannel === "beta") {
      const releases = await this.fetchRecentReleases(BETA_RELEASES_LIMIT);
      releases.sort((a, b) =>
        rcompare(a.tag_name.replace(/^v/, ""), b.tag_name.replace(/^v/, "")),
      );
      return releases[0] ?? null;
    }
    const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;

    const payload = await this.fetchReleaseData(url);
    const parsed = GitHubReleaseSchema.safeParse(payload);
    if (!parsed.success) throw new Error("Invalid GitHub release response");
    return this.isReleaseInChannel(parsed.data) ? parsed.data : null;
  }

  private async fetchReleaseData(url: string): Promise<unknown> {
    this.lifetimeController.signal.throwIfAborted();
    const response = await fetch(url, {
      headers: {
        Accept: "application/vnd.github.v3+json",
        "User-Agent": `${APP_NAME}/${app.getVersion()}`,
      },
      signal: AbortSignal.any([
        AbortSignal.timeout(GITHUB_FETCH_TIMEOUT_MS),
        this.lifetimeController.signal,
      ]),
    });

    if (!response.ok) {
      logWarn(UPDATER_LOG_SCOPE, "GitHub API responded with an error", {
        status: response.status,
        statusText: response.statusText,
      });
      throw new Error(`GitHub release request failed (${response.status})`);
    }

    return response.json();
  }

  /**
   * Fetch a bounded list of published GitHub releases for the active channel.
   */
  private async fetchRecentReleases(
    limit = RECENT_RELEASES_LIMIT,
  ): Promise<GitHubRelease[]> {
    const pageSize =
      this.updateChannel === "beta" ? BETA_RELEASES_LIMIT : limit;
    const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases?per_page=${pageSize}`;

    const payload = z
      .array(z.unknown())
      .max(BETA_RELEASES_LIMIT)
      .parse(await this.fetchReleaseData(url));
    const releases: GitHubRelease[] = [];
    for (const candidate of payload) {
      const parsed = GitHubReleaseSchema.safeParse(candidate);
      if (parsed.success && this.isReleaseInChannel(parsed.data))
        releases.push(parsed.data);
    }
    return releases.slice(0, limit);
  }

  private isReleaseInChannel(release: GitHubRelease): boolean {
    const version = valid(release.tag_name.replace(/^v/, ""));
    if (release.draft || !version) return false;
    const suffix = prerelease(version);
    if (!suffix) return !release.prerelease;
    return this.updateChannel === "beta" && suffix[0] === "beta";
  }

  /**
   * Open the GitHub Releases page in the user's default browser.
   */
  private openReleasePage(): { success: boolean; error?: string } {
    const url = this.resolveTrustedReleaseUrl(this.lastUpdateInfo?.releaseUrl);

    logInfo(UPDATER_LOG_SCOPE, "Opening release page", { url });
    void shell.openExternal(url);
    return { success: true };
  }

  // ─── Helpers ──────────────────────────────────────────────────────────

  private canUseNativeAutoUpdater(): boolean {
    if (!isWindowsOS()) {
      return true;
    }

    const appDir = dirname(process.execPath);
    const squirrelUpdatePaths = [
      join(appDir, "Update.exe"),
      resolve(appDir, "..", "Update.exe"),
    ];

    const hasSquirrelUpdateExe = squirrelUpdatePaths.some((candidate) =>
      existsSync(candidate),
    );

    if (!hasSquirrelUpdateExe) {
      logInfo(UPDATER_LOG_SCOPE, "Skipping Windows auto-update setup", {
        reason: "Squirrel Update.exe not found",
      });
    }

    return hasSquirrelUpdateExe;
  }

  /**
   * Send download progress to the renderer.
   */
  private sendProgress(progress: DownloadProgress): void {
    this.downloadProgress = progress;
    this.sendState();
  }

  private failUpdate(): void {
    this.updateStatus = "error";
    this.updateError = "Could not check or download updates. Try again.";
    this.sendState();
  }

  private sendState(): void {
    const state: UpdaterState = {
      updateInfo: this.lastUpdateInfo,
      status: this.updateStatus,
      error: this.updateError,
      downloadProgress: this.downloadProgress,
    };
    this.mainWindow?.webContents.send(UpdaterChannel.OnStateChanged, state);
  }

  /**
   * Try to extract a semver version string from a release name.
   * Handles formats like "v1.2.3", "Hinekora v1.2.3", "1.2.3", etc.
   */
  private parseVersionFromName(releaseName: string | null): string {
    if (!releaseName) return "0.0.0";

    const match = releaseName.match(
      /(\d+\.\d+\.\d+(?:-[\da-zA-Z.-]+)?(?:\+[\da-zA-Z.-]+)?)/,
    );
    return match?.[1] ?? releaseName;
  }

  private toLatestReleaseInfo(release: GitHubRelease): LatestReleaseInfo {
    const body = release.body || "";
    const parsed = this.parseReleaseBody(body);

    return {
      version: release.tag_name.replace(/^v/, ""),
      name: release.name || release.tag_name,
      body,
      publishedAt: release.published_at,
      url: this.resolveTrustedReleaseUrl(release.html_url),
      changeType: parsed.changeType,
      entries: parsed.entries,
    };
  }

  private isTrustedReleaseUrl(value: string | null | undefined): boolean {
    if (!value) {
      return false;
    }

    try {
      const url = new URL(value);

      return (
        url.protocol === "https:" &&
        url.hostname.toLowerCase() === "github.com" &&
        url.pathname.startsWith(GITHUB_RELEASE_PATH_PREFIX)
      );
    } catch {
      return false;
    }
  }

  private resolveTrustedReleaseUrl(value: string | null | undefined): string {
    if (typeof value === "string" && this.isTrustedReleaseUrl(value)) {
      return value;
    }

    return this.updateChannel === "beta"
      ? `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`
      : GITHUB_RELEASES_URL;
  }

  // ─── Release body parsing ─────────────────────────────────────────────

  /**
   * Parse a single GitHub release body into structured entries.
   * Wraps it as a fake versioned release and delegates to parseChangelog.
   */
  private parseReleaseBody(body: string): {
    changeType: string;
    entries: ChangelogEntry[];
  } {
    // Wrap body in a synthetic version header so parseChangelog can handle it
    const wrapped = `## 0.0.0\n\n${body}`;
    const releases = this.parseChangelog(wrapped);

    const release = releases[0];
    if (release) {
      return {
        changeType: release.changeType,
        entries: release.entries,
      };
    }

    return { changeType: "Changes", entries: [] };
  }

  // ─── Changelog parsing ────────────────────────────────────────────────

  /**
   * Parse a CHANGELOG.md string into structured release objects.
   * Handles Windows \r\n line endings.
   */
  private parseChangelog(markdown: string): ChangelogRelease[] {
    const releases: ChangelogRelease[] = [];
    // Normalize line endings to handle Windows \r\n
    const lines = markdown.replace(/\r\n/g, "\n").split("\n");

    let currentRelease: ChangelogRelease | null = null;
    let currentEntry: ChangelogEntry | null = null;
    // Tracks whether we've passed the description line and entered rich content
    // (i.e. after the first blank line following the entry's description).
    let contentStarted = false;

    const flushEntry = () => {
      if (currentEntry && currentRelease) {
        // Trim trailing whitespace from accumulated content
        if (currentEntry.content) {
          currentEntry.content = currentEntry.content.trim();
          if (!currentEntry.content) {
            delete currentEntry.content;
          }
        }
        currentRelease.entries.push(currentEntry);
        currentEntry = null;
      }
      contentStarted = false;
    };

    for (const line of lines) {
      // Version header: ## X.Y.Z
      const versionMatch = line.match(/^## (\d+\.\d+\.\d+.*)$/);
      const version = versionMatch?.[1];
      if (version) {
        flushEntry();
        currentRelease = {
          version: version.trim(),
          changeType: "Changes",
          entries: [],
        };
        releases.push(currentRelease);
        continue;
      }

      // Change type header: ### Patch Changes / ### Minor Changes / etc.
      // Only matches exactly 3 hashes (#### sub-headers are handled as content below)
      const changeTypeMatch = line.match(/^### (.+)$/);
      const changeType = changeTypeMatch?.[1];
      if (changeType && !line.startsWith("####") && currentRelease) {
        flushEntry();
        const incoming = changeType.trim();
        // Only upgrade changeType - never downgrade (Major > Minor > Patch).
        // This ensures a release with both Minor and Patch sections is
        // reported as "Minor Changes".
        if (
          this.changeTypePriority(incoming) >
          this.changeTypePriority(currentRelease.changeType)
        ) {
          currentRelease.changeType = incoming;
        }
        continue;
      }

      // Top-level list item (starts with "- ")
      if (line.match(/^- /) && currentRelease) {
        flushEntry();
        currentEntry = this.parseChangelogEntry(line);
        continue;
      }

      // Sub-item (indented list item, e.g. "  - something")
      if (line.match(/^\s{2,}-\s/) && currentEntry) {
        const subText = line.replace(/^\s+-\s*/, "").trim();
        if (subText) {
          if (!currentEntry.subItems) {
            currentEntry.subItems = [];
          }
          currentEntry.subItems.push(subText);
        }
        continue;
      }

      // ---- Rich content & continuation handling ----
      if (!currentEntry) continue;

      const trimmed = line.trim();

      // #### sub-section headers always start/append to content
      if (line.startsWith("####")) {
        contentStarted = true;
        if (!currentEntry.content) currentEntry.content = "";
        currentEntry.content += `${line}\n`;
        continue;
      }

      // Blank line
      if (!trimmed) {
        if (contentStarted) {
          // Preserve blank lines inside content
          if (!currentEntry.content) currentEntry.content = "";
          currentEntry.content += "\n";
        } else {
          // First blank line after entry description - content starts
          contentStarted = true;
        }
        continue;
      }

      // Non-blank, non-#### line
      if (contentStarted) {
        // We're in content mode — accumulate preserving markdown
        if (!currentEntry.content) currentEntry.content = "";
        currentEntry.content += `${line}\n`;
      } else if (!line.startsWith("#")) {
        // Simple description continuation (before any blank line)
        currentEntry.description += ` ${trimmed}`;
      }
    }

    // Flush last entry
    flushEntry();

    return releases;
  }

  /**
   * Parse a single changelog list-item line into a ChangelogEntry.
   */
  private parseChangelogEntry(line: string): ChangelogEntry {
    const trimmed = line.replace(/^-\s*/, "").trim();

    // Pattern: [`commitHash`](url) Thanks [@user](url)! - Description
    // The inline description after "! -" is optional (changesets often put it on the next line)
    const richPattern =
      /^\[`([a-f0-9]+)`\]\((https?:\/\/[^\s)]+)\)\s*Thanks\s*\[@([^\]]+)\]\((https?:\/\/[^\s)]+)\)!\s*(?:-\s*(.+))?$/;
    const richMatch = trimmed.match(richPattern);

    if (richMatch) {
      const commitHash = richMatch[1] as string;
      const commitUrl = richMatch[2] as string;
      const contributor = richMatch[3] as string;
      const contributorUrl = richMatch[4] as string;
      const description = richMatch[5];

      return {
        description: description?.trim() ?? "",
        commitHash,
        commitUrl,
        contributor,
        contributorUrl,
      };
    }

    // Pattern: commitHash: Description (simple)
    const simplePattern = /^([a-f0-9]{7,40}):\s*(.+)$/;
    const simpleMatch = trimmed.match(simplePattern);

    if (simpleMatch) {
      const commitHash = simpleMatch[1] as string;
      const description = simpleMatch[2] as string;

      return {
        description: description.trim(),
        commitHash,
      };
    }

    // Plain text entry
    return { description: trimmed };
  }

  /**
   * Return a numeric priority for a change-type header so we can compare them.
   * Higher number = more significant change type.
   */
  private changeTypePriority(changeType: string): number {
    const lower = changeType.toLowerCase();
    if (lower.includes("major")) return 3;
    if (lower.includes("minor")) return 2;
    if (lower.includes("patch")) return 1;
    return 0;
  }

  /** Returns true when both versions are valid and latest is newer. */
  private isNewerVersion(current: string, latest: string): boolean {
    return Boolean(valid(current) && valid(latest) && gt(latest, current));
  }
}

export { UpdaterService };
