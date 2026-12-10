import fs from "node:fs/promises";

import { clipboard, dialog } from "electron";

import { CapturePreviewService } from "~/main/modules/capture-preview";
import { CaptureProfilesService } from "~/main/modules/capture-profiles";
import { WindowName } from "~/main/modules/main-window/MainWindow.types";
import { ProfilesService } from "~/main/modules/profiles";
import { SettingsStoreService } from "~/main/modules/settings-store";
import { assertString } from "~/main/utils/ipc-validation";
import { registerGuardedIpcHandler } from "~/main/utils/ipc-window-roles";

import {
  type AuraWorkflows,
  AuraWorkflowsSchema,
  workflowTransferMaxBytes,
} from "~/types";
import { AuraWorkflowsTransferChannel as Channel } from "./AuraWorkflowsTransfer.channels";
import {
  buildWorkflowAiCatalog,
  buildWorkflowAiPrompt,
  exportWorkflowDocument,
  importWorkflowDocument,
  stringifyWorkflowJson,
  WorkflowJsonLimitError,
} from "./AuraWorkflowsTransfer.compute";
import type {
  WorkflowAiCatalog,
  WorkflowImportResult,
  WorkflowTransferResult,
} from "./AuraWorkflowsTransfer.dto";

export interface WorkflowTransferDependencies {
  catalog(): Promise<WorkflowAiCatalog>;
  copy(text: string): void;
  save(text: string): Promise<boolean>;
}

export class AuraWorkflowsTransferService {
  private static instance: AuraWorkflowsTransferService | null = null;

  static getInstance(): AuraWorkflowsTransferService {
    AuraWorkflowsTransferService.instance ??= new AuraWorkflowsTransferService({
      catalog: async () => {
        const profiles = ProfilesService.getInstance().list();
        const captures = CaptureProfilesService.getInstance().list();
        const workflow = SettingsStoreService.getInstance().get().auraWorkflows;
        // Saved sources remain usable while a screen is disconnected.
        const sources = await CapturePreviewService.getInstance()
          .listSources({ forceRefresh: true })
          .catch(() => []);
        return buildWorkflowAiCatalog(profiles, sources, [
          ...profiles.map((profile) => profile.captureTarget),
          ...captures.map((capture) => capture.captureTarget),
          ...workflow.options.flatMap((option) =>
            option.conditions.map((condition) => condition.source),
          ),
        ]);
      },
      copy: (text) => clipboard.writeText(text),
      save: async (text) => {
        const result = await dialog.showSaveDialog({
          title: "Export workflow JSON",
          defaultPath: "hinekora-profile-workflows.json",
          filters: [{ name: "JSON", extensions: ["json"] }],
        });
        if (result.canceled || !result.filePath) return false;
        await fs.writeFile(result.filePath, text, "utf8");
        return true;
      },
    });
    return AuraWorkflowsTransferService.instance;
  }

  constructor(private readonly dependencies: WorkflowTransferDependencies) {
    registerGuardedIpcHandler(
      Channel.CopyAiPrompt,
      [WindowName.Main],
      (_event, input: unknown) => this.copyAiPrompt(input),
    );
    registerGuardedIpcHandler(
      Channel.ExportJson,
      [WindowName.Main],
      (_event, input: unknown) => this.exportJson(input),
    );
    registerGuardedIpcHandler(
      Channel.ImportJson,
      [WindowName.Main],
      (_event, text: unknown) => this.importJson(text),
    );
  }

  private workflow(input: unknown): AuraWorkflows | null {
    if (input === null) return null;
    const result = AuraWorkflowsSchema.safeParse(input);
    if (!result.success) throw new Error("Invalid workflow draft.");
    return result.data;
  }

  async copyAiPrompt(input: unknown): Promise<WorkflowTransferResult> {
    let workflow: AuraWorkflows | null;
    try {
      workflow = this.workflow(input);
    } catch {
      return { ok: false, error: "Invalid workflow draft." };
    }
    try {
      this.dependencies.copy(
        buildWorkflowAiPrompt(await this.dependencies.catalog(), workflow),
      );
      return { ok: true };
    } catch (error) {
      if (error instanceof WorkflowJsonLimitError)
        return {
          ok: false,
          error:
            "AI context exceeds 2 MB. Simplify the rules or export profiles for a full backup.",
        };
      return {
        ok: false,
        error: "Could not copy AI context. Try again after rescanning sources.",
      };
    }
  }

  async exportJson(input: unknown): Promise<WorkflowTransferResult> {
    let text: string;
    try {
      const workflow = this.workflow(input);
      if (!workflow) throw new Error();
      text = stringifyWorkflowJson(exportWorkflowDocument(workflow));
    } catch (error) {
      if (error instanceof WorkflowJsonLimitError)
        return { ok: false, error: error.message };
      return {
        ok: false,
        error:
          "Could not prepare JSON. Complete every rule before exporting the workflow.",
      };
    }
    try {
      const saved = await this.dependencies.save(text);
      return saved ? { ok: true } : { ok: false, error: null };
    } catch {
      return {
        ok: false,
        error:
          "Could not save the JSON file. Choose another location and try again.",
      };
    }
  }

  async importJson(input: unknown): Promise<WorkflowImportResult> {
    try {
      assertString(input, "Workflow JSON", Channel.ImportJson, {
        min: 1,
        max: workflowTransferMaxBytes,
      });
    } catch {
      return {
        ok: false,
        error: "Choose or paste workflow JSON smaller than 2 MB.",
      };
    }
    let catalog: WorkflowAiCatalog;
    try {
      catalog = await this.dependencies.catalog();
    } catch {
      return {
        ok: false,
        error: "Could not load profiles and capture sources. Try again.",
      };
    }
    try {
      return {
        ok: true,
        workflow: importWorkflowDocument(input as string, catalog),
      };
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "Could not read workflow JSON.",
      };
    }
  }
}
