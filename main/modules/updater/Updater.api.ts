import { ipcRenderer } from "electron";

import { UpdaterChannel } from "./Updater.channels";
import type { UpdaterState } from "./Updater.dto";

export interface LatestReleaseInfo {
  version: string;
  name: string;
  body: string;
  publishedAt: string;
  url: string;
  changeType: string;
  entries: ChangelogEntry[];
}

export interface ChangelogEntry {
  description: string;
  content?: string;
  commitHash?: string;
  commitUrl?: string;
  contributor?: string;
  contributorUrl?: string;
  subItems?: string[];
}

export interface ChangelogRelease {
  version: string;
  changeType: string;
  entries: ChangelogEntry[];
}

export interface ChangelogResult {
  success: boolean;
  releases: ChangelogRelease[];
  error?: string;
}

const UpdaterAPI = {
  checkForUpdates: (): Promise<void> =>
    ipcRenderer.invoke(UpdaterChannel.CheckForUpdates),
  installUpdate: (): Promise<{ success: boolean; error?: string }> =>
    ipcRenderer.invoke(UpdaterChannel.InstallUpdate),
  getRecentReleases: (): Promise<LatestReleaseInfo[]> =>
    ipcRenderer.invoke(UpdaterChannel.GetRecentReleases),
  getChangelog: (): Promise<ChangelogResult> =>
    ipcRenderer.invoke(UpdaterChannel.GetChangelog),
  onStateChanged: (callback: (state: UpdaterState) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, state: UpdaterState) =>
      callback(state);
    ipcRenderer.on(UpdaterChannel.OnStateChanged, handler);
    return () => {
      ipcRenderer.removeListener(UpdaterChannel.OnStateChanged, handler);
    };
  },
};

export { UpdaterAPI };
