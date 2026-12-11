import type {
  DownloadProgress,
  UpdateInfo,
  UpdaterState,
  UpdateStatus,
} from "~/main/modules/updater/Updater.dto";
import type { BoundStoreStateCreator } from "~/renderer/store/store.types";

export interface UpdaterSlice {
  updater: {
    updateInfo: UpdateInfo | null;
    updateAvailable: boolean;
    isDismissed: boolean;
    status: UpdateStatus;
    downloadProgress: DownloadProgress;
    error: string | null;
    checkForUpdates: () => Promise<void>;
    downloadAndInstall: () => Promise<void>;
    dismiss: () => void;
    startListening: () => () => void;
  };
}

type UpdaterStateUpdate = Partial<
  Omit<
    UpdaterSlice["updater"],
    "checkForUpdates" | "downloadAndInstall" | "dismiss" | "startListening"
  >
>;

export const createUpdaterSlice: BoundStoreStateCreator<UpdaterSlice> = (
  set,
  get,
) => {
  const setUpdater = (update: UpdaterStateUpdate, action: string) => {
    set(
      ({ updater }) => {
        Object.assign(updater, update);
      },
      false,
      action,
    );
  };

  const handleStateChanged = (state: UpdaterState) => {
    const previous = get().updater;
    setUpdater(
      {
        ...state,
        updateAvailable: state.updateInfo?.updateAvailable ?? false,
        isDismissed:
          state.error !== null ||
          previous.updateInfo?.latestVersion !== state.updateInfo?.latestVersion
            ? false
            : previous.isDismissed,
      },
      "updaterSlice/onStateChanged",
    );
  };

  return {
    updater: {
      updateInfo: null,
      updateAvailable: false,
      isDismissed: false,
      status: "idle",
      downloadProgress: { percent: 0, transferredBytes: 0, totalBytes: 0 },
      error: null,
      checkForUpdates: async () => {
        try {
          await window.electron.updater.checkForUpdates();
        } catch {
          setUpdater(
            {
              status: "error",
              error: "Could not check for updates. Try again.",
              isDismissed: false,
            },
            "updaterSlice/checkError",
          );
        }
      },
      downloadAndInstall: async () => {
        const { status } = get().updater;
        if (status === "downloading") return;
        if (status === "ready") {
          setUpdater({ error: null }, "updaterSlice/installUpdate");
          try {
            const result = await window.electron.updater.installUpdate();
            if (!result.success) {
              setUpdater(
                { status: "error", error: result.error ?? "Install failed" },
                "updaterSlice/installError",
              );
            }
          } catch {
            setUpdater(
              { status: "error", error: "Install failed" },
              "updaterSlice/installError",
            );
          }
          return;
        }
        setUpdater({ error: null, status: "idle" }, "updaterSlice/retryCheck");
        await get().updater.checkForUpdates();
      },
      dismiss: () => {
        setUpdater({ isDismissed: true }, "updaterSlice/dismiss");
      },
      startListening: () =>
        window.electron.updater.onStateChanged(handleStateChanged),
    },
  };
};
