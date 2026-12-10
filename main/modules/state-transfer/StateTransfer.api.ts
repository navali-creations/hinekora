import { ipcRenderer } from "electron";

import type { StateImportMode } from "~/types";
import { StateTransferChannel } from "./StateTransfer.channels";
import type {
  StateImportPreviewResult,
  StateImportResult,
  StateTransferResult,
} from "./StateTransfer.dto";

const StateTransferAPI = {
  exportPortable: (): Promise<StateTransferResult> =>
    ipcRenderer.invoke(StateTransferChannel.ExportPortable),
  previewImport: (): Promise<StateImportPreviewResult> =>
    ipcRenderer.invoke(StateTransferChannel.PreviewImport),
  importPortable: (mode: StateImportMode): Promise<StateImportResult> =>
    ipcRenderer.invoke(StateTransferChannel.ImportPortable, mode),
  cancelImport: (): Promise<void> =>
    ipcRenderer.invoke(StateTransferChannel.CancelImport),
};

export { StateTransferAPI };
