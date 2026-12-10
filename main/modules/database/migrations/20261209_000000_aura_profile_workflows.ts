import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

import { z } from "zod";

import type { Migration } from "./Migration.interface";

// Persisted version-one graph snapshot. Keep historical migrations independent
// of the application's evolving settings schemas.
type Game = "poe1" | "poe2";
const gameIds = ["poe1", "poe2"] as const;
const id = z.string().min(1).max(128);
const nodeId = id.refine((value) => !value.startsWith("preview:"), {
  message: "Workflow node IDs cannot use the preview: prefix",
});
const AuraWorkflowCategorySchema = z.enum(["game", "source", "resolution"]);
const AuraWorkflowOperatorSchema = z.enum(["and", "or"]);
const AuraWorkflowSourceSchema = z.object({
  kind: z.enum(["display", "window", "portal"]),
  id: z.string().min(1).max(512),
  label: z.string().min(1).max(512),
  game: z.enum(gameIds).nullable(),
});
const AuraWorkflowConditionSchema = z.object({
  whenId: id.nullable(),
  game: z.enum(gameIds).nullable(),
  source: AuraWorkflowSourceSchema.nullable(),
  width: z.number().int().min(1).max(100_000).nullable(),
  height: z.number().int().min(1).max(100_000).nullable(),
});
const top = z.number().min(0).max(1_000_000).optional();
const AuraWorkflowOptionSchema = z.object({
  id: nodeId,
  type: AuraWorkflowCategorySchema,
  operator: AuraWorkflowOperatorSchema,
  conditions: z.array(AuraWorkflowConditionSchema).min(1).max(24),
  top,
});
const AuraWorkflowRuleSchema = z.object({
  id: nodeId,
  profileId: id.nullable(),
  enabled: z.boolean(),
  operator: AuraWorkflowOperatorSchema,
  optionIds: z.array(id).max(24),
  top,
});
const workflowVersionOneSchema = z.preprocess(
  (value) => {
    if (!value || typeof value !== "object" || Array.isArray(value))
      return value;
    const legacy = value as Record<string, unknown>;
    if (legacy.enabled !== false || !Array.isArray(legacy.rules)) return value;
    return {
      ...legacy,
      rules: legacy.rules.map((rule) =>
        rule && typeof rule === "object" ? { ...rule, enabled: false } : rule,
      ),
    };
  },
  z
    .object({
      fallbackProfileId: id.nullable(),
      whens: z
        .array(z.object({ id: nodeId, type: AuraWorkflowCategorySchema, top }))
        .max(24),
      options: z.array(AuraWorkflowOptionSchema).max(256),
      rules: z.array(AuraWorkflowRuleSchema).max(256),
    })
    .superRefine((workflow, ctx) => {
      const ids = [
        ...workflow.whens,
        ...workflow.options,
        ...workflow.rules,
      ].map((node) => node.id);
      if (new Set(ids).size !== ids.length)
        ctx.addIssue({
          code: "custom",
          message: "Workflow node IDs must be unique",
        });
      for (const option of workflow.options) {
        const links = option.conditions.flatMap((condition) =>
          condition.whenId ? [condition.whenId] : [],
        );
        if (
          new Set(links).size !== links.length ||
          links.some(
            (link) =>
              !workflow.whens.some(
                (when) => when.id === link && when.type === option.type,
              ),
          )
        ) {
          ctx.addIssue({
            code: "custom",
            message: "Connect options to matching condition categories",
          });
        }
      }
      for (const rule of workflow.rules) {
        if (
          new Set(rule.optionIds).size !== rule.optionIds.length ||
          rule.optionIds.some(
            (link) => !workflow.options.some((option) => option.id === link),
          )
        ) {
          ctx.addIssue({
            code: "custom",
            message: "Rules must link to existing options",
          });
        }
        if (
          rule.enabled &&
          (!rule.profileId ||
            !rule.optionIds.length ||
            rule.optionIds.some((link) => {
              const option = workflow.options.find((item) => item.id === link);
              return (
                !option ||
                option.conditions.some(
                  (condition) =>
                    !condition.whenId ||
                    (option.type === "game"
                      ? !condition.game
                      : option.type === "source"
                        ? !condition.source
                        : !condition.width || !condition.height),
                )
              );
            }))
        )
          ctx.addIssue({
            code: "custom",
            message: "Complete every enabled rule before saving",
          });
      }
    }),
);

type Workflow = z.infer<typeof workflowVersionOneSchema>;
interface ProfileRow {
  id: string;
  name: string;
  game: string | null;
  data_json: string;
  created_at: string;
  updated_at: string;
}
const migrationTime = "2026-12-09T00:00:00.000Z";
const marker = "auraWorkflowsGameMigration";
function tableExists(db: DatabaseSync, name: string): boolean {
  return (
    db
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(name) !== undefined
  );
}
function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function parse(value?: string): unknown {
  try {
    return value ? JSON.parse(value) : null;
  } catch {
    return null;
  }
}
function setting(db: DatabaseSync, key: string): string | undefined {
  return (
    db.prepare("SELECT value_json FROM settings WHERE key = ?").get(key) as
      | { value_json: string }
      | undefined
  )?.value_json;
}
function write(db: DatabaseSync, key: string, value: unknown): void {
  db.prepare(
    "INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
  ).run(key, JSON.stringify(value), migrationTime);
}
function profileGame(row: ProfileRow): Game | null {
  if (row.game === "poe1" || row.game === "poe2") return row.game;
  const data = parse(row.data_json);
  return object(data) && (data.game === "poe1" || data.game === "poe2")
    ? data.game
    : null;
}
function hasAuras(row: ProfileRow): boolean {
  const data = parse(row.data_json);
  return (
    object(data) &&
    Array.isArray(data.cropRegions) &&
    Array.isArray(data.overlayPlacements) &&
    data.overlayPlacements.some(
      (placement) =>
        object(placement) &&
        (data.cropRegions as unknown[]).some(
          (crop) => object(crop) && crop.id === placement.cropRegionId,
        ),
    )
  );
}
function createProfile(db: DatabaseSync, game: Game): ProfileRow {
  const id = randomUUID(),
    name = game === "poe1" ? "PoE 1" : "PoE 2";
  const data = {
    id,
    name,
    game: null,
    targetFps: 30,
    captureTarget: null,
    cropRegions: [],
    overlayPlacements: [],
    createdAt: migrationTime,
    updatedAt: migrationTime,
  };
  const row: ProfileRow = {
    id,
    name,
    game: null,
    data_json: JSON.stringify(data),
    created_at: migrationTime,
    updated_at: migrationTime,
  };
  db.prepare(
    "INSERT INTO profiles (id, name, game, data_json, created_at, updated_at) VALUES (?, ?, NULL, ?, ?, ?)",
  ).run(id, name, row.data_json, migrationTime, migrationTime);
  return row;
}
function addGameRule(
  workflow: Workflow,
  profileId: string,
  game: Game,
  enabled: boolean,
): void {
  if (
    workflow.rules.some(
      (rule) =>
        rule.profileId === profileId &&
        rule.optionIds.length === 1 &&
        workflow.options.some(
          (option) =>
            option.id === rule.optionIds[0] &&
            option.type === "game" &&
            option.conditions.length === 1 &&
            option.conditions[0]?.game === game,
        ),
    )
  )
    return;
  let when = workflow.whens.find((node) => node.type === "game");
  if (!when) {
    when = { id: randomUUID(), type: "game" };
    workflow.whens.push(when);
  }
  const optionId = randomUUID();
  workflow.options.push({
    id: optionId,
    type: "game",
    operator: "and",
    conditions: [
      { whenId: when.id, game, source: null, width: null, height: null },
    ],
  });
  workflow.rules.push({
    id: randomUUID(),
    profileId,
    enabled,
    operator: "and",
    optionIds: [optionId],
  });
}

export const migration_20261209_000000_aura_profile_workflows: Migration = {
  id: "20261209_000000_aura_profile_workflows",
  description: "Move aura profile game associations into enabled workflows",
  up(db) {
    if (
      !tableExists(db, "profiles") ||
      !tableExists(db, "settings") ||
      setting(db, marker)
    )
      return;
    const raw = setting(db, "auraWorkflows"),
      parsed = parse(raw);
    if (!raw && !db.prepare("SELECT 1 FROM profiles LIMIT 1").get()) return;
    const result = workflowVersionOneSchema.safeParse(parsed);
    const existing = result.success;
    const enabled = !object(parsed) || parsed.enabled !== false;
    if (raw && !existing) write(db, "auraWorkflowsBeforeGameMigration", raw);
    const workflow: Workflow = result.success
      ? result.data
      : {
          fallbackProfileId: null,
          whens: [],
          options: [],
          rules: [],
        };
    const selected = parse(setting(db, "selectedProfileId"));
    const profiles = db
      .prepare("SELECT * FROM profiles ORDER BY updated_at DESC, id ASC")
      .all() as unknown as ProfileRow[];
    const ordered = [...profiles].sort(
      (a, b) =>
        Number(b.id === selected) - Number(a.id === selected) ||
        Number(hasAuras(b)) - Number(hasAuras(a)),
    );
    const global = ordered.find((profile) => profileGame(profile) === null);
    const converted: { id: string; game: Game }[] = [];
    for (const game of ["poe1", "poe2"] as const) {
      const associated = ordered.filter(
        (profile) => profileGame(profile) === game,
      );
      for (const profile of associated) {
        addGameRule(workflow, profile.id, game, enabled);
        converted.push({ id: profile.id, game });
      }
      // Respect any saved workflow, including an intentionally disabled/empty one.
      if (!existing && !associated.length)
        addGameRule(
          workflow,
          (global ?? createProfile(db, game)).id,
          game,
          enabled,
        );
    }
    const validated = workflowVersionOneSchema.safeParse(workflow);
    if (!validated.success)
      throw new Error("Legacy aura profile rules could not be migrated safely");
    write(db, "auraWorkflows", validated.data);
    for (const profile of profiles) {
      const data = parse(profile.data_json);
      if (profileGame(profile) !== null && object(data))
        db.prepare(
          "UPDATE profiles SET game = NULL, data_json = ? WHERE id = ?",
        ).run(JSON.stringify({ ...data, game: null }), profile.id);
    }
    write(db, marker, { version: 1, associations: converted });
  },
  // Preserve user-edited rules and profile data on downgrade; old versions
  // safely ignore the new settings keys.
  down() {},
};
