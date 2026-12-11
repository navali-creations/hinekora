export interface UpdateInfo {
  updateAvailable: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseUrl: string;
  releaseName: string;
  releaseNotes: string;
  publishedAt: string;
  manualDownload: boolean;
}

export interface DownloadProgress {
  percent: number;
  transferredBytes: number;
  totalBytes: number;
}

export type UpdateStatus = "idle" | "downloading" | "ready" | "error";

export interface UpdaterState {
  updateInfo: UpdateInfo | null;
  status: UpdateStatus;
  error: string | null;
  downloadProgress: DownloadProgress;
}
