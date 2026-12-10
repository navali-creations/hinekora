import type { AuraWorkflows } from "../aura-workflows";
import {
  type CapturePreviewSource,
  createDefaultCaptureProfile,
  createDefaultProfile,
  createDefaultSettings,
} from "../schemas";

export function createAuraWorkflowsTestFixture() {
  const tv = {
    ...createDefaultProfile({ name: "TV layout" }),
    id: "tv-profile",
  };
  const desktop = {
    ...createDefaultProfile({ name: "Desktop layout" }),
    id: "desktop-profile",
  };
  const source: CapturePreviewSource = {
    id: "screen:8:0",
    displayId: "8",
    kind: "screen",
    name: "TV",
    width: 7680,
    height: 4320,
    thumbnailDataUrl: null,
  };
  const target = { kind: "display" as const, id: "8", label: "TV", game: null };
  const condition = {
    whenId: "when-game",
    game: "poe2" as const,
    source: null,
    width: null,
    height: null,
  };
  const workflow: AuraWorkflows = {
    fallbackProfileId: desktop.id,
    whens: [
      { id: "when-game", type: "game" },
      { id: "when-resolution", type: "resolution" },
      { id: "when-source", type: "source" },
    ],
    options: [
      {
        id: "option-game",
        type: "game",
        operator: "and",
        conditions: [condition],
      },
      {
        id: "option-resolution",
        type: "resolution",
        operator: "and",
        conditions: [
          {
            ...condition,
            whenId: "when-resolution",
            game: null,
            width: 7680,
            height: 4320,
          },
        ],
      },
      {
        id: "option-source",
        type: "source",
        operator: "and",
        conditions: [
          { ...condition, whenId: "when-source", game: null, source: target },
        ],
      },
    ],
    rules: [
      {
        id: "tv-rule",
        enabled: true,
        profileId: tv.id,
        operator: "and",
        optionIds: ["option-game", "option-resolution", "option-source"],
      },
    ],
  };
  const capture = {
    ...createDefaultCaptureProfile({ name: "Capture", game: "poe2" }),
    id: "capture",
    captureTarget: target,
  };
  const settings = {
    ...createDefaultSettings(),
    activeGame: "poe2" as const,
    auraWorkflows: workflow,
    selectedProfileId: desktop.id,
    selectedCaptureProfileId: capture.id,
  };
  return { workflow, profiles: [tv, desktop], source, capture, settings };
}
