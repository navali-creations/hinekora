import type {
  BoundStoreStateCreator,
  StateTransferSlice,
} from "~/renderer/store/store.types";

export const createStateTransferSlice: BoundStoreStateCreator<
  StateTransferSlice
> = (set, get) => ({
  stateTransfer: {
    isBusy: false,
    cancelImport: async () => {
      if (get().stateTransfer.isBusy || !get().stateTransfer.preview) return;
      set((state) => {
        state.stateTransfer.isBusy = true;
      });
      try {
        await window.electron.stateTransfer.cancelImport();
        set((state) => {
          state.stateTransfer.preview = null;
          state.stateTransfer.lastMessage = "Import canceled";
        });
      } catch {
        set((state) => {
          state.stateTransfer.lastMessage =
            "Could not cancel the import. Try again.";
        });
      } finally {
        set((state) => {
          state.stateTransfer.isBusy = false;
        });
      }
    },
    preview: null,
    lastMessage: null,
    exportPortable: async () => {
      if (get().stateTransfer.isBusy) return;
      set((state) => {
        state.stateTransfer.isBusy = true;
      });
      try {
        const result = await window.electron.stateTransfer.exportPortable();
        set((state) => {
          state.stateTransfer.lastMessage = result.ok
            ? `Exported to ${result.path}`
            : (result.error ?? "Export canceled");
        });
      } catch {
        set((state) => {
          state.stateTransfer.lastMessage =
            "Could not export profiles. Try another location.";
        });
      } finally {
        set((state) => {
          state.stateTransfer.isBusy = false;
        });
      }
    },
    previewImport: async () => {
      if (get().stateTransfer.isBusy) return;
      set((state) => {
        state.stateTransfer.isBusy = true;
        state.stateTransfer.preview = null;
      });
      try {
        const result = await window.electron.stateTransfer.previewImport();
        const preview = result.ok ? result.preview : null;
        set((state) => {
          state.stateTransfer.preview = preview;
          state.stateTransfer.lastMessage = !result.ok
            ? "Could not read the backup. Choose a valid Hinekora profile backup."
            : preview
              ? "Import ready to apply"
              : "Import canceled";
        });
      } catch {
        set((state) => {
          state.stateTransfer.lastMessage =
            "Could not read the backup. Choose a valid Hinekora profile backup.";
        });
      } finally {
        set((state) => {
          state.stateTransfer.isBusy = false;
        });
      }
    },
    importPortable: async (mode) => {
      if (get().stateTransfer.isBusy) return;
      set((state) => {
        state.stateTransfer.isBusy = true;
      });
      try {
        const result = await window.electron.stateTransfer.importPortable(mode);
        if (result.ok) {
          await get().settings.hydrate();
          const replayLibraryRefresh = get().replayClips.libraryQuery
            ? get().replayClips.refreshLibrary()
            : Promise.resolve();
          await Promise.all([
            get().profiles.hydrate(),
            get().captureProfiles.hydrate(),
            get().recordingStorage.refreshUsage(),
            replayLibraryRefresh,
          ]);
        }
        set((state) => {
          if (result.ok) {
            state.stateTransfer.preview = null;
          }
          state.stateTransfer.lastMessage = result.ok
            ? "Import applied"
            : (result.error ?? "Import failed");
        });
      } catch (error) {
        set((state) => {
          state.stateTransfer.lastMessage =
            error instanceof Error ? error.message : "Import failed";
        });
      } finally {
        set((state) => {
          state.stateTransfer.isBusy = false;
        });
      }
    },
  },
});
