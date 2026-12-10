import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

import type {
  AuraWorkflowCondition,
  AuraWorkflowOption,
  AuraWorkflowSource,
  AuraWorkflows,
  CapturePreviewSource,
  CaptureTarget,
  GameId,
  Profile,
} from "~/types";
import { AuraWorkflowsSchema, hasRenderableAuraPlacements } from "~/types";

export interface AuraWorkflowContext {
  game: GameId;
  source: CapturePreviewSource | null;
}

export function convertLegacyAuraProfileGames(
  profiles: Profile[],
  workflow: AuraWorkflows,
  selectedProfileId: string | null,
  enabled = true,
): { profiles: Profile[]; workflow: AuraWorkflows } {
  const converted = structuredClone(workflow);
  const ids = new Set(
    [...converted.whens, ...converted.options, ...converted.rules].map(
      (node) => node.id,
    ),
  );
  const legacyId = (...key: string[]) => {
    let attempt = 0;
    let id: string;
    do {
      id = `legacy:${createHash("sha256")
        .update(JSON.stringify([key, attempt++]))
        .digest("hex")}`;
    } while (ids.has(id));
    ids.add(id);
    return id;
  };
  const ordered = [...profiles].sort(
    (a, b) =>
      Number(b.id === selectedProfileId) - Number(a.id === selectedProfileId) ||
      Number(hasRenderableAuraPlacements(b)) -
        Number(hasRenderableAuraPlacements(a)) ||
      b.updatedAt.localeCompare(a.updatedAt),
  );
  for (const profile of ordered) {
    if (!profile.game) continue;
    const alreadyConverted = converted.rules.some(
      (rule) =>
        rule.profileId === profile.id &&
        rule.optionIds.length === 1 &&
        converted.options.some(
          (option) =>
            option.id === rule.optionIds[0] &&
            option.type === "game" &&
            option.conditions.length === 1 &&
            option.conditions[0]?.game === profile.game,
        ),
    );
    if (alreadyConverted) continue;
    let when = converted.whens.find((node) => node.type === "game");
    if (!when) {
      when = { id: legacyId("when", "game"), type: "game" };
      converted.whens.push(when);
    }
    const id = legacyId("option", profile.id, profile.game);
    converted.options.push({
      id,
      type: "game",
      operator: "and",
      conditions: [
        {
          whenId: when.id,
          game: profile.game,
          source: null,
          width: null,
          height: null,
        },
      ],
    });
    converted.rules.push({
      id: legacyId("rule", profile.id, profile.game),
      profileId: profile.id,
      enabled,
      operator: "and",
      optionIds: [id],
    });
  }
  return {
    profiles: profiles.map((profile) => ({ ...profile, game: null })),
    workflow: AuraWorkflowsSchema.parse(converted),
  };
}

/** Preserve local rules and priority; append imported nodes without ID collisions. */
export function mergeAuraWorkflows(
  current: AuraWorkflows,
  imported: AuraWorkflows,
): AuraWorkflows {
  const merged = structuredClone(current);
  const ids = new Set(
    [...merged.whens, ...merged.options, ...merged.rules].map(
      (node) => node.id,
    ),
  );
  const remapped = new Map<string, string>();
  const append = <T extends { id: string; top?: number | undefined }>(
    nodes: T[],
    node: T,
  ) => {
    const content = ({ id: _id, top: _top, ...value }: T) => value;
    let id = node.id;
    let attempt = 0;
    while (ids.has(id)) {
      const same = nodes.find((existing) => existing.id === id);
      if (same && isDeepStrictEqual(content(same), content(node))) {
        remapped.set(node.id, id);
        return;
      }
      const identity = JSON.stringify(
        { originalId: node.id, value: content(node), attempt: ++attempt },
        (_key, value) =>
          value && typeof value === "object" && !Array.isArray(value)
            ? Object.fromEntries(
                Object.keys(value)
                  .sort()
                  .map((key) => [key, value[key]]),
              )
            : value,
      );
      id = `import:${createHash("sha256").update(identity).digest("hex")}`;
    }
    remapped.set(node.id, id);
    ids.add(id);
    nodes.push({ ...node, id });
  };
  for (const when of imported.whens) append(merged.whens, when);
  for (const option of imported.options)
    append(merged.options, {
      ...option,
      conditions: option.conditions.map((condition) => ({
        ...condition,
        whenId: condition.whenId ? remapped.get(condition.whenId)! : null,
      })),
    });
  for (const rule of imported.rules)
    append(merged.rules, {
      ...rule,
      optionIds: rule.optionIds.map((id) => remapped.get(id)!),
      top: Math.min(
        1_000_000,
        Math.max(
          160,
          ...merged.rules.map(
            (item, index) => (item.top ?? 160 + index * 360) + 360,
          ),
        ),
      ),
    });
  const result = AuraWorkflowsSchema.safeParse(merged);
  if (!result.success)
    throw new Error(
      "The combined rules exceed the editor limits. Export your current rules before replacing them.",
    );
  return result.data;
}

export function workflowSourceMatches(
  source: CapturePreviewSource,
  target: AuraWorkflowSource | CaptureTarget,
): boolean {
  if (source.available === false) return false;
  if (target.kind === "display")
    return (
      source.kind === "screen" &&
      (source.displayId === target.id || source.id === target.id)
    );
  if (target.kind === "portal") return source.kind === "portal";
  return (
    source.kind === "window" &&
    (target.game ? source.game === target.game : source.id === target.id)
  );
}

function conditionMatches(
  condition: AuraWorkflowCondition,
  option: AuraWorkflowOption,
  context: AuraWorkflowContext,
): boolean {
  if (!condition.whenId) return false;
  if (option.type === "game") return condition.game === context.game;
  if (!context.source || context.source.available === false) return false;
  if (option.type === "source")
    return (
      !!condition.source &&
      workflowSourceMatches(context.source, condition.source)
    );
  // Window source listings currently report the containing display's size, not
  // the window capture size. Do not treat that estimate as a resolution match.
  return (
    context.source.kind === "screen" &&
    !!condition.width &&
    !!condition.height &&
    context.source.width === condition.width &&
    context.source.height === condition.height
  );
}

export function resolveAuraWorkflowProfile(
  workflow: AuraWorkflows,
  context: AuraWorkflowContext,
  profiles: Profile[],
): string | null {
  if (!workflow.rules.some((rule) => rule.enabled)) return null;
  const available = (id: string | null) =>
    !!id && profiles.some((profile) => profile.id === id);
  for (const rule of workflow.rules) {
    if (!rule.enabled || !available(rule.profileId) || !rule.optionIds.length)
      continue;
    const groups = rule.optionIds.map((id) =>
      workflow.options.find((option) => option.id === id),
    );
    // Missing links and incomplete groups always fail closed, including OR.
    if (
      groups.some(
        (group) =>
          !group?.conditions.length ||
          group.conditions.some(
            (condition) =>
              (group.type === "game"
                ? !condition.game
                : group.type === "source"
                  ? !condition.source
                  : !condition.width || !condition.height) ||
              !workflow.whens.some(
                (when) =>
                  when.id === condition.whenId && when.type === group.type,
              ),
          ),
      )
    )
      continue;
    const matches = groups.map((group) => {
      if (!group) return false;
      const results = group.conditions.map((condition) =>
        conditionMatches(condition, group, context),
      );
      return group.operator === "and"
        ? results.every(Boolean)
        : results.some(Boolean);
    });
    if (
      rule.operator === "and" ? matches.every(Boolean) : matches.some(Boolean)
    )
      return rule.profileId;
  }
  return available(workflow.fallbackProfileId)
    ? workflow.fallbackProfileId
    : null;
}
