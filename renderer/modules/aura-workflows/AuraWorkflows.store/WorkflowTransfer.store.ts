import { create } from "zustand";

import { AuraWorkflowsSchema, workflowTransferMaxBytes } from "~/types";
import { useAuraWorkflows } from "./AuraWorkflows.store";

interface WorkflowTransferStore {
  busy: boolean;
  importOpen: boolean;
  text: string;
  error: string | null;
  copyAiPrompt(): Promise<void>;
  exportJson(): Promise<void>;
  openImport(): void;
  closeImport(): void;
  setText(text: string): void;
  readFile(file: File): Promise<void>;
  importJson(): Promise<void>;
}

const currentDraft = () => {
  const result = AuraWorkflowsSchema.safeParse(
    useAuraWorkflows.getState().draft,
  );
  return result.success ? result.data : null;
};

export const useWorkflowTransfer = create<WorkflowTransferStore>(
  (set, get) => ({
    busy: false,
    importOpen: false,
    text: "",
    error: null,
    copyAiPrompt: async () => {
      if (get().busy || useAuraWorkflows.getState().saving) return;
      set({ busy: true });
      try {
        const result = await window.electron.profileWorkflows.copyAiPrompt(
          currentDraft(),
        );
        useAuraWorkflows.setState(
          result.ok
            ? {
                error: null,
                notice:
                  "AI prompt copied. Paste it into your assistant and describe when to switch profiles.",
              }
            : { error: result.error },
        );
      } catch {
        useAuraWorkflows.setState({ error: "Could not copy the AI prompt." });
      } finally {
        set({ busy: false });
      }
    },
    exportJson: async () => {
      if (get().busy || useAuraWorkflows.getState().saving) return;
      set({ busy: true });
      try {
        const result = await window.electron.profileWorkflows.exportJson(
          currentDraft(),
        );
        if (result.ok)
          useAuraWorkflows.setState({
            error: null,
            notice: "Workflow JSON exported.",
          });
        else if (result.error)
          useAuraWorkflows.setState({ error: result.error });
      } catch {
        useAuraWorkflows.setState({ error: "Could not export workflow JSON." });
      } finally {
        set({ busy: false });
      }
    },
    openImport: () => {
      if (!get().busy) set({ importOpen: true, text: "", error: null });
    },
    closeImport: () => {
      if (!get().busy) set({ importOpen: false, text: "", error: null });
    },
    setText: (text) => set({ text, error: null }),
    readFile: async (file) => {
      if (get().busy) return;
      if (file.size > workflowTransferMaxBytes) {
        set({ error: "Choose a JSON file smaller than 2 MB." });
        return;
      }
      set({ busy: true, error: null });
      try {
        set({ text: await file.text() });
      } catch {
        set({ error: "Could not read the JSON file." });
      } finally {
        set({ busy: false });
      }
    },
    importJson: async () => {
      if (get().busy || useAuraWorkflows.getState().saving) return;
      set({ busy: true, error: null });
      try {
        const result = await window.electron.profileWorkflows.importJson(
          get().text,
        );
        if (!result.ok) {
          set({ error: result.error });
          return;
        }
        useAuraWorkflows.setState((state) => ({
          draft: result.workflow,
          dirty: true,
          pending: null,
          selectedId: null,
          error: null,
          viewVersion: state.viewVersion + 1,
          notice: `Imported ${result.workflow.rules.length} rules. Review the previews and Save rules to apply.`,
        }));
        set({ importOpen: false, text: "" });
      } catch {
        set({
          error:
            "Could not import workflow JSON. Your current rules are preserved.",
        });
      } finally {
        set({ busy: false });
      }
    },
  }),
);
