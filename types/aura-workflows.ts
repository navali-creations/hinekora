import { z } from "zod";

import { gameIds } from "./game-leagues";

const id = z.string().min(1).max(128);
const nodeId = id.refine((value) => !value.startsWith("preview:"), {
  message: "Workflow node IDs cannot use the preview: prefix",
});
export const AuraWorkflowCategorySchema = z.enum([
  "game",
  "source",
  "resolution",
]);
export const AuraWorkflowOperatorSchema = z.enum(["and", "or"]);
export const AuraWorkflowSourceSchema = z.object({
  kind: z.enum(["display", "window", "portal"]),
  id: z.string().min(1).max(512),
  label: z.string().min(1).max(512),
  game: z.enum(gameIds).nullable(),
});
export const AuraWorkflowConditionSchema = z.object({
  whenId: id.nullable(),
  game: z.enum(gameIds).nullable(),
  source: AuraWorkflowSourceSchema.nullable(),
  width: z.number().int().min(1).max(100_000).nullable(),
  height: z.number().int().min(1).max(100_000).nullable(),
});
const top = z.number().min(0).max(1_000_000).optional();
export const AuraWorkflowOptionSchema = z.object({
  id: nodeId,
  type: AuraWorkflowCategorySchema,
  operator: AuraWorkflowOperatorSchema,
  conditions: z.array(AuraWorkflowConditionSchema).min(1).max(24),
  top,
});
export const AuraWorkflowRuleSchema = z.object({
  id: nodeId,
  profileId: id.nullable(),
  enabled: z.boolean(),
  operator: AuraWorkflowOperatorSchema,
  optionIds: z.array(id).max(24),
  top,
});
export const AuraWorkflowsSchema = z.preprocess(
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

export type AuraWorkflowCategory = z.infer<typeof AuraWorkflowCategorySchema>;
export type AuraWorkflowOperator = z.infer<typeof AuraWorkflowOperatorSchema>;
export type AuraWorkflowSource = z.infer<typeof AuraWorkflowSourceSchema>;
export type AuraWorkflowCondition = z.infer<typeof AuraWorkflowConditionSchema>;
export type AuraWorkflowOption = z.infer<typeof AuraWorkflowOptionSchema>;
export type AuraWorkflows = z.infer<typeof AuraWorkflowsSchema>;

export function createDefaultAuraWorkflows(): AuraWorkflows {
  return {
    fallbackProfileId: null,
    whens: [],
    options: [],
    rules: [],
  };
}
