import type { AuraWorkflows, CaptureTarget, GameId } from "~/types";

export interface WorkflowAiCatalog {
  profiles: { id: string; name: string }[];
  games: { id: GameId; name: string }[];
  sources: { key: string; target: CaptureTarget; available: boolean }[];
}
export type WorkflowTransferResult =
  | { ok: true }
  | { ok: false; error: string | null };
export type WorkflowImportResult =
  | { ok: true; workflow: AuraWorkflows }
  | { ok: false; error: string };
