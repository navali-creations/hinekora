import { create } from "zustand";
import { immer } from "zustand/middleware/immer";

import { useBoundStore } from "~/renderer/store";

import {
  type AuraWorkflowCategory,
  type AuraWorkflows,
  AuraWorkflowsSchema,
  type CapturePreviewSource,
  createDefaultAuraWorkflows,
} from "~/types";
import {
  createWorkflowCondition,
  disconnectWorkflowCondition,
  workflowRuleTops,
} from "../AuraWorkflows.utils/AuraWorkflows.utils";

interface WorkflowStore {
  draft: AuraWorkflows;
  saved: AuraWorkflows;
  selectedId: string | null;
  pending: { kind: "when" | "option"; id: string } | null;
  sources: CapturePreviewSource[];
  loaded: boolean;
  saving: boolean;
  dirty: boolean;
  error: string | null;
  sourceError: string | null;
  notice: string;
  viewVersion: number;
  load(): Promise<void>;
  refreshSources(): Promise<void>;
  edit(change: (draft: AuraWorkflows) => void): void;
  addWhen(type: AuraWorkflowCategory): void;
  changeCategory(id: string, type: AuraWorkflowCategory): void;
  addOption(type: AuraWorkflowCategory): void;
  addRule(profileId: string): void;
  move(id: string, top: number): void;
  remove(kind: "when" | "option" | "rule", id: string): void;
  connect(kind: "when" | "option" | "option-in" | "rule", id: string): void;
  select(id: string | null): void;
  save(): Promise<void>;
  discard(): void;
}

export const useAuraWorkflows = create<WorkflowStore>()(
  immer((set, get) => ({
    draft: createDefaultAuraWorkflows(),
    saved: createDefaultAuraWorkflows(),
    selectedId: null,
    pending: null,
    sources: [],
    loaded: false,
    saving: false,
    dirty: false,
    error: null,
    sourceError: null,
    notice: "Connect the dots to build a rule.",
    viewVersion: 0,
    load: async () => {
      if (get().saving) {
        await get().refreshSources();
        return;
      }
      try {
        const settings = await window.electron.settings.get();
        if (get().saving) return;
        const workflow = settings.auraWorkflows ?? createDefaultAuraWorkflows();
        if (
          get().dirty &&
          JSON.stringify(workflow) === JSON.stringify(get().saved)
        ) {
          await get().refreshSources();
          return;
        }
        set((state) => {
          state.draft = structuredClone(workflow);
          state.saved = structuredClone(workflow);
          state.loaded = true;
          state.dirty = false;
          state.selectedId = null;
          state.error = null;
        });
        await get().refreshSources();
      } catch {
        set({ error: "Could not load workflow settings." });
      }
    },
    refreshSources: async () => {
      try {
        const sources = await window.electron.capturePreview.listSources(true);
        set({ sources, sourceError: null });
      } catch {
        set({
          sourceError:
            "Could not refresh capture sources. Saved source choices are preserved.",
        });
      }
    },
    edit: (change) => {
      if (get().saving) return;
      set((state) => {
        change(state.draft);
        state.dirty = true;
        state.error = null;
        state.notice = "Unsaved changes";
      });
    },
    addWhen: (type) => {
      if (get().saving || get().draft.whens.length >= 24) return;
      const id = crypto.randomUUID();
      get().edit((draft) => {
        draft.whens.push({ id, type });
      });
      set({
        pending: { kind: "when", id },
        notice: "Add an Is option or select its left connection point.",
      });
    },
    changeCategory: (id, type) => {
      get().edit((draft) => {
        const when = draft.whens.find((item) => item.id === id);
        if (!when) return;
        when.type = type;
        for (const option of draft.options)
          if (option.type !== type) disconnectWorkflowCondition(option, id);
      });
      set({ pending: null });
    },
    addOption: (type) => {
      const { draft, pending } = get();
      const when =
        draft.whens.find(
          (item) => item.id === pending?.id && item.type === type,
        ) ?? draft.whens.find((item) => item.type === type);
      if (!when || draft.options.length >= 256) return;
      const id = crypto.randomUUID();
      get().edit((value) => {
        value.options.push({
          id,
          type,
          operator: "and",
          conditions: [createWorkflowCondition(when.id)],
        });
      });
      set({
        pending: { kind: "option", id },
        selectedId: id,
        notice: "Choose a value, then connect to a profile.",
      });
    },
    addRule: (profileId) => {
      if (
        get().saving ||
        get().draft.rules.length >= 256 ||
        !useBoundStore
          .getState()
          .profiles.items.some((profile) => profile.id === profileId)
      )
        return;
      const { pending } = get();
      const id = crypto.randomUUID();
      get().edit((draft) => {
        draft.rules.unshift({
          id,
          profileId,
          enabled: true,
          operator: "and",
          optionIds: pending?.kind === "option" ? [pending.id] : [],
        });
        draft.rules.forEach((rule, index) => {
          rule.top = 160 + index * 360;
        });
      });
      set({
        pending: null,
        selectedId: id,
        notice: "New rules run first. Drag profile cards to change priority.",
      });
    },
    move: (id, top) => {
      get().edit((draft) => {
        const tops = workflowRuleTops(draft);
        if (tops.has(id))
          for (const rule of draft.rules) rule.top = tops.get(rule.id)!;
        const node = [...draft.whens, ...draft.options, ...draft.rules].find(
          (item) => item.id === id,
        );
        if (!node) return;
        node.top = Math.min(1_000_000, Math.max(0, top));
        if (!draft.rules.some((rule) => rule.id === id)) return;
        const order = new Map(
          draft.rules.map((rule, index) => [
            rule.id,
            rule.top ?? 160 + index * 360,
          ]),
        );
        const before = draft.rules.map((rule) => rule.id);
        draft.rules.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
        if (before.some((id, index) => draft.rules[index]!.id !== id))
          draft.rules.forEach((rule, index) => {
            rule.top = 160 + index * 360;
          });
        else {
          const bounded = workflowRuleTops(draft);
          for (const rule of draft.rules) rule.top = bounded.get(rule.id)!;
        }
      });
    },
    remove: (kind, id) => {
      get().edit((draft) => {
        if (kind === "when") {
          draft.whens = draft.whens.filter((item) => item.id !== id);
          for (const option of draft.options)
            disconnectWorkflowCondition(option, id);
        } else if (kind === "option") {
          draft.options = draft.options.filter((item) => item.id !== id);
          for (const rule of draft.rules)
            rule.optionIds = rule.optionIds.filter((link) => link !== id);
        } else draft.rules = draft.rules.filter((rule) => rule.id !== id);
      });
      set({ pending: null, selectedId: null });
    },
    connect: (kind, id) => {
      const { pending, draft } = get();
      if (kind === "when" || kind === "option") {
        set({
          pending:
            pending?.kind === kind && pending.id === id ? null : { kind, id },
          notice:
            kind === "when"
              ? "Select an Is card’s left dot. Repeat a connection to remove it."
              : "Select a profile card’s left dot. Repeat a connection to remove it.",
        });
        return;
      }
      if (kind === "option-in" && pending?.kind === "when") {
        const when = draft.whens.find((item) => item.id === pending.id);
        const option = draft.options.find((item) => item.id === id);
        if (!when || !option || when.type !== option.type) {
          set({ error: "Connect matching condition categories." });
          return;
        }
        get().edit((value) => {
          const target = value.options.find((item) => item.id === id)!;
          if (
            target.conditions.some((condition) => condition.whenId === when.id)
          )
            disconnectWorkflowCondition(target, when.id);
          else {
            const unlinked = target.conditions.find(
              (condition) => !condition.whenId,
            );
            if (unlinked) unlinked.whenId = when.id;
            else if (target.conditions.length < 24)
              target.conditions.push(createWorkflowCondition(when.id));
          }
        });
        set({ pending: null });
        return;
      }
      if (kind === "rule" && pending?.kind === "option") {
        const rule = draft.rules.find((item) => item.id === id);
        if (
          rule &&
          !rule.optionIds.includes(pending.id) &&
          rule.optionIds.length >= 24
        ) {
          set({
            error:
              "A rule can have up to 24 Is groups. Disconnect one before adding another.",
          });
          return;
        }
        get().edit((value) => {
          const rule = value.rules.find((item) => item.id === id);
          if (!rule) return;
          rule.optionIds = rule.optionIds.includes(pending.id)
            ? rule.optionIds.filter((link) => link !== pending.id)
            : [...rule.optionIds, pending.id];
        });
        set({ pending: null });
        return;
      }
      set({
        notice: "Select a connection point in the preceding column first.",
      });
    },
    select: (id) => set({ selectedId: id }),
    save: async () => {
      const result = AuraWorkflowsSchema.safeParse(get().draft);
      if (!result.success) {
        set({
          error:
            result.error.issues[0]?.message ?? "Complete the enabled rules.",
        });
        return;
      }
      const profiles = useBoundStore.getState().profiles.items;
      if (
        result.data.rules.some(
          (rule) =>
            rule.enabled &&
            !profiles.some((profile) => profile.id === rule.profileId),
        )
      ) {
        set({ error: "Select an existing profile for every enabled rule." });
        return;
      }
      set({ saving: true, error: null });
      try {
        await useBoundStore
          .getState()
          .settings.update({ auraWorkflows: result.data });
        set({
          saved: structuredClone(result.data),
          draft: result.data,
          dirty: false,
          notice: "Rules saved.",
          saving: false,
        });
      } catch {
        set({
          saving: false,
          error: "Could not save rules. Your changes are still here.",
        });
      }
    },
    discard: () => {
      const saved = structuredClone(get().saved);
      set((state) => {
        state.draft = saved;
        state.dirty = false;
        state.pending = null;
        state.selectedId = null;
        state.error = null;
        state.notice = "Changes discarded.";
      });
    },
  })),
);
