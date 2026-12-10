import { ipcRenderer } from "electron";

import type { AuraWorkflows } from "~/types";
import { AuraWorkflowsTransferChannel as Channel } from "./AuraWorkflowsTransfer.channels";
import type {
  WorkflowImportResult,
  WorkflowTransferResult,
} from "./AuraWorkflowsTransfer.dto";

export const AuraWorkflowsTransferAPI = {
  copyAiPrompt: (
    workflow: AuraWorkflows | null,
  ): Promise<WorkflowTransferResult> =>
    ipcRenderer.invoke(Channel.CopyAiPrompt, workflow),
  exportJson: (
    workflow: AuraWorkflows | null,
  ): Promise<WorkflowTransferResult> =>
    ipcRenderer.invoke(Channel.ExportJson, workflow),
  importJson: (text: string): Promise<WorkflowImportResult> =>
    ipcRenderer.invoke(Channel.ImportJson, text),
};
