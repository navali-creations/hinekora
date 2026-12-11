import { z } from "zod";

import {
  AuraWorkflowsSchema,
  createDefaultAuraWorkflows,
} from "./aura-workflows";
import { gameIds, getCurrentLeague } from "./game-leagues";
import {
  keybindActionConfigs,
  OptionalKeybindAcceleratorSchema,
} from "./keybinds";
import {
  defaultRewindSaveSeconds,
  maxRewindSaveSeconds,
  minRewindSaveSeconds,
} from "./recording";

export const GameIdSchema = z.enum(gameIds);
export type GameId = z.infer<typeof GameIdSchema>;

export const ReplayClipKindSchema = z.enum(["death", "manual"]);
export type ReplayClipKind = z.infer<typeof ReplayClipKindSchema>;

const editorMediaAssetCategories = [
  "recording",
  "death-clip",
  "manual-replay",
] as const;
export const EditorMediaAssetCategorySchema = z.enum(
  editorMediaAssetCategories,
);
export type EditorMediaAssetCategory = z.infer<
  typeof EditorMediaAssetCategorySchema
>;
export const EditorMediaFilterSchema = z.enum([
  ...editorMediaAssetCategories,
  "saved-edits",
]);
export type EditorMediaFilter = z.infer<typeof EditorMediaFilterSchema>;

export const AppSetupStepSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
]);
export type AppSetupStep = z.infer<typeof AppSetupStepSchema>;

export const CaptureTargetSchema = z.object({
  kind: z.enum(["display", "window", "portal"]),
  id: z.string().min(1).max(512),
  label: z.string().min(1).max(512),
  game: GameIdSchema.nullable().optional(),
  width: z.number().int().min(1).max(100_000).nullable().optional(),
  height: z.number().int().min(1).max(100_000).nullable().optional(),
});
export type CaptureTarget = z.infer<typeof CaptureTargetSchema>;

export const CapturePreviewSourceSchema = z.object({
  id: z.string().min(1).max(512),
  name: z.string().min(1).max(512),
  kind: z.enum(["screen", "window", "portal"]),
  game: GameIdSchema.nullable().optional(),
  available: z.boolean().optional(),
  displayId: z.string().max(128).nullable(),
  width: z.number().int().min(1).max(100_000).nullable().default(null),
  height: z.number().int().min(1).max(100_000).nullable().default(null),
  thumbnailDataUrl: z.string().max(500_000).nullable(),
});
export type CapturePreviewSource = z.infer<typeof CapturePreviewSourceSchema>;

const CoordinateReferenceSchema = {
  referenceWidth: z.number().int().min(1).max(100_000).optional(),
  referenceHeight: z.number().int().min(1).max(100_000).optional(),
};

export const CropRegionArcSchema = z.object({
  startX: z.number().int().min(0).max(100_000),
  startY: z.number().int().min(0).max(100_000),
  endX: z.number().int().min(0).max(100_000),
  endY: z.number().int().min(0).max(100_000),
  controlX: z.number().int().min(0).max(100_000),
  controlY: z.number().int().min(0).max(100_000),
  thickness: z.number().int().min(1).max(100_000),
});
export type CropRegionArc = z.infer<typeof CropRegionArcSchema>;

export const CropRegionPointSchema = z.object({
  x: z.number().int().min(0).max(100_000),
  y: z.number().int().min(0).max(100_000),
});
export type CropRegionPoint = z.infer<typeof CropRegionPointSchema>;

export const AuraPointPlacementSettings = {
  defaultGap: 20,
  defaultSampleSize: 20,
  maxGap: 1_000,
  maxPoints: 6,
  maxSampleSize: 1_000,
  minGap: 0,
  minSampleSize: 20,
} as const;

export const AuraPlacementScaleSettings = {
  maxScale: 8,
  minPersistedScale: 0.1,
  minScale: 1,
} as const;

export const AuraPlacementEffectSettings = {
  defaultCornerRadius: 4,
  defaultOutlineColor: "#000000",
  defaultOutlineThickness: 1,
  defaultShadowColor: "#000000",
  defaultShadowSpread: 4,
  maxCornerRadius: 10,
  maxOutlineThickness: 20,
  maxShadowSpread: 32,
  minCornerRadius: 1,
  minOutlineThickness: 1,
  minShadowSpread: 1,
} as const;

export const AuraPlacementContentZoomSettings = {
  defaultPercent: 100,
  maxPercent: 200,
  minPercent: 10,
} as const;

export const AuraPlacementEffectColorSchema = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i)
  .transform((value) => value.toLowerCase());

export const AuraPlacementClipShapeSchema = z.enum([
  "circle",
  "shield",
  "octagon",
]);
export type AuraPlacementClipShape = z.infer<
  typeof AuraPlacementClipShapeSchema
>;

const minimumPersistedPointSampleSize = 1;
export const AuraLabelSettings = { maxLength: 80 } as const;

export const CropRegionSchema = z
  .object({
    id: z.string().min(1).max(128),
    label: z.string().min(1).max(AuraLabelSettings.maxLength),
    x: z.number().int().min(0).max(100_000),
    y: z.number().int().min(0).max(100_000),
    width: z.number().int().min(1).max(100_000),
    height: z.number().int().min(1).max(100_000),
    shape: z.enum(["rect", "arc", "points"]).optional(),
    arc: CropRegionArcSchema.optional(),
    points: z
      .array(CropRegionPointSchema)
      .min(1)
      .max(AuraPointPlacementSettings.maxPoints)
      .optional(),
    ...CoordinateReferenceSchema,
  })
  .superRefine((region, context) => {
    if (region.shape === "arc" && !region.arc) {
      context.addIssue({
        code: "custom",
        message: "Arched crop regions require arc metadata.",
        path: ["arc"],
      });
    }

    if (region.shape === "arc" && region.arc) {
      for (const check of [
        {
          max: region.width,
          path: ["arc", "startX"],
          value: region.arc.startX,
        },
        {
          max: region.height,
          path: ["arc", "startY"],
          value: region.arc.startY,
        },
        { max: region.width, path: ["arc", "endX"], value: region.arc.endX },
        { max: region.height, path: ["arc", "endY"], value: region.arc.endY },
        {
          max: region.width,
          path: ["arc", "controlX"],
          value: region.arc.controlX,
        },
        {
          max: region.height,
          path: ["arc", "controlY"],
          value: region.arc.controlY,
        },
      ]) {
        if (check.value > check.max) {
          context.addIssue({
            code: "custom",
            message: "Arc coordinates must stay within crop bounds.",
            path: check.path,
          });
        }
      }
    }

    if (region.shape === "points" && !region.points) {
      context.addIssue({
        code: "custom",
        message: "Pointer crop regions require point metadata.",
        path: ["points"],
      });
    }

    if (region.shape === "points" && region.points) {
      for (const [index, point] of region.points.entries()) {
        if (point.x > region.width) {
          context.addIssue({
            code: "custom",
            message: "Pointer coordinates must stay within crop bounds.",
            path: ["points", index, "x"],
          });
        }
        if (point.y > region.height) {
          context.addIssue({
            code: "custom",
            message: "Pointer coordinates must stay within crop bounds.",
            path: ["points", index, "y"],
          });
        }
      }
    }
  });
export type CropRegion = z.infer<typeof CropRegionSchema>;

export const OverlayPlacementSchema = z.object({
  id: z.string().min(1).max(128),
  cropRegionId: z.string().min(1).max(128),
  x: z.number().int().min(-100_000).max(100_000),
  y: z.number().int().min(-100_000).max(100_000),
  width: z.number().int().min(1).max(100_000).optional(),
  height: z.number().int().min(1).max(100_000).optional(),
  scale: z
    .number()
    .min(AuraPlacementScaleSettings.minPersistedScale)
    .max(AuraPlacementScaleSettings.maxScale)
    .transform((value) => Math.max(value, AuraPlacementScaleSettings.minScale)),
  opacity: z.number().min(0).max(1),
  cornerRadius: z
    .number()
    .int()
    .min(AuraPlacementEffectSettings.minCornerRadius)
    .max(AuraPlacementEffectSettings.maxCornerRadius)
    .optional(),
  clipShape: AuraPlacementClipShapeSchema.optional(),
  contentZoomPercent: z
    .number()
    .int()
    .min(AuraPlacementContentZoomSettings.minPercent)
    .max(AuraPlacementContentZoomSettings.maxPercent)
    .optional(),
  iconOffsetX: z.number().int().min(-100_000).max(100_000).optional(),
  iconOffsetY: z.number().int().min(-100_000).max(100_000).optional(),
  hideResizeControls: z.boolean().optional(),
  outlineColor: AuraPlacementEffectColorSchema.optional(),
  outlineThickness: z
    .number()
    .int()
    .min(AuraPlacementEffectSettings.minOutlineThickness)
    .max(AuraPlacementEffectSettings.maxOutlineThickness)
    .optional(),
  shadowColor: AuraPlacementEffectColorSchema.optional(),
  shadowSpread: z
    .number()
    .int()
    .min(AuraPlacementEffectSettings.minShadowSpread)
    .max(AuraPlacementEffectSettings.maxShadowSpread)
    .optional(),
  arcVisibleThickness: z.number().int().min(1).max(100_000).optional(),
  arcStraightened: z.boolean().optional(),
  pointGap: z
    .number()
    .int()
    .min(AuraPointPlacementSettings.minGap)
    .max(AuraPointPlacementSettings.maxGap)
    .optional(),
  pointSampleSize: z
    .number()
    .int()
    .min(minimumPersistedPointSampleSize)
    .max(AuraPointPlacementSettings.maxSampleSize)
    .transform((value) =>
      Math.max(value, AuraPointPlacementSettings.minSampleSize),
    )
    .optional(),
  mirrored: z.boolean().optional(),
  rotationDegrees: z
    .union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)])
    .optional(),
  ...CoordinateReferenceSchema,
});
export type OverlayPlacement = z.infer<typeof OverlayPlacementSchema>;

interface CoordinateReferenceInput {
  width: number;
  height: number;
}

export function createCoordinateReferenceDimensions(
  viewport: CoordinateReferenceInput,
): Pick<CropRegion, "referenceWidth" | "referenceHeight"> {
  return {
    referenceWidth: Math.round(viewport.width),
    referenceHeight: Math.round(viewport.height),
  };
}

export const AuraProfileNameSettings = { maxLength: 80 } as const;
export const ProfileNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(AuraProfileNameSettings.maxLength);

export const ProfileSchema = z.object({
  id: z.string().min(1).max(128),
  name: ProfileNameSchema,
  game: GameIdSchema.nullable(),
  targetFps: z.number().int().min(1).max(240),
  captureTarget: CaptureTargetSchema.nullable(),
  cropRegions: z.array(CropRegionSchema).max(256),
  overlayPlacements: z.array(OverlayPlacementSchema).max(256),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type Profile = z.infer<typeof ProfileSchema>;

export const ProfileCreateInputSchema = z.object({
  name: ProfileNameSchema,
});
export type ProfileCreateInput = z.input<typeof ProfileCreateInputSchema>;

export const ProfileDuplicateInputSchema = z.object({
  sourceId: z.string().min(1).max(128),
  name: ProfileNameSchema,
});
export type ProfileDuplicateInput = z.infer<typeof ProfileDuplicateInputSchema>;

export const ProfileUpdateInputSchema = z.object({
  id: z.string().min(1).max(128),
  name: ProfileNameSchema.optional(),
  targetFps: z.number().int().min(1).max(240).optional(),
  captureTarget: CaptureTargetSchema.nullable().optional(),
  cropRegions: z.array(CropRegionSchema).max(256).optional(),
  overlayPlacements: z.array(OverlayPlacementSchema).max(256).optional(),
});
export type ProfileUpdateInput = z.infer<typeof ProfileUpdateInputSchema>;

export const RecordingQualitySchema = z.enum([
  "low",
  "moderate",
  "high",
  "ultra",
]);
export type RecordingQuality = z.infer<typeof RecordingQualitySchema>;

export const recordingOutputResolutionDimensions = {
  "1280x720": { height: 720, width: 1280 },
  "1920x1080": { height: 1080, width: 1920 },
  "2560x1440": { height: 1440, width: 2560 },
  "3440x1440": { height: 1440, width: 3440 },
  "3840x2160": { height: 2160, width: 3840 },
} as const;
export type ExplicitRecordingOutputResolution =
  keyof typeof recordingOutputResolutionDimensions;
const explicitRecordingOutputResolutionValues = Object.keys(
  recordingOutputResolutionDimensions,
) as [
  ExplicitRecordingOutputResolution,
  ...ExplicitRecordingOutputResolution[],
];
export const ExplicitRecordingOutputResolutionSchema = z.enum(
  explicitRecordingOutputResolutionValues,
);
const recordingOutputResolutionValues = [
  "native",
  ...explicitRecordingOutputResolutionValues,
] as const;
const legacyRecordingOutputResolutionValues: Record<
  string,
  ExplicitRecordingOutputResolution
> = {
  "4k": "3840x2160",
  "720p": "1280x720",
  "1080p": "1920x1080",
  "1440p": "2560x1440",
};

export const RecordingOutputResolutionSchema = z.preprocess(
  (value) =>
    typeof value === "string"
      ? (legacyRecordingOutputResolutionValues[value.toLowerCase()] ?? value)
      : value,
  z.enum(recordingOutputResolutionValues),
);
export type RecordingOutputResolution = z.infer<
  typeof RecordingOutputResolutionSchema
>;

export function normalizePersistedRecordingOutputResolution(
  value: unknown,
): RecordingOutputResolution {
  const result = RecordingOutputResolutionSchema.safeParse(value);

  return result.success ? result.data : "native";
}

export const RecordingEncoderChoiceSchema = z.enum([
  "hardware_h264",
  "hardware_h265",
  "hardware_av1",
  "obs_x264",
]);
export type RecordingEncoderChoice = z.infer<
  typeof RecordingEncoderChoiceSchema
>;
export const recordingEncoderStorageFactors: Record<
  RecordingEncoderChoice,
  number
> = {
  hardware_av1: 0.55,
  hardware_h264: 1,
  hardware_h265: 0.7,
  obs_x264: 1,
};

const LegacyRecordingEncoderSchema = z.enum([
  "auto",
  "obs_nvenc_h264_tex",
  "obs_nvenc_h264_soft",
  "obs_nvenc_h264_cuda",
  "obs_nvenc_hevc_tex",
  "obs_nvenc_hevc_soft",
  "obs_nvenc_hevc_cuda",
  "obs_nvenc_av1_tex",
  "obs_nvenc_av1_soft",
  "obs_nvenc_av1_cuda",
  "h264_texture_amf",
  "h264_fallback_amf",
  "h265_texture_amf",
  "h265_fallback_amf",
  "av1_texture_amf",
  "av1_fallback_amf",
  "obs_qsv11",
  "obs_qsv11_v2",
  "obs_qsv11_soft",
  "obs_qsv11_soft_v2",
  "obs_qsv11_hevc",
  "obs_qsv11_hevc_soft",
  "obs_qsv11_av1",
  "obs_qsv11_av1_soft",
]);

export const RecordingEncoderSchema = z.union([
  RecordingEncoderChoiceSchema,
  LegacyRecordingEncoderSchema,
]);
export type RecordingEncoder = z.infer<typeof RecordingEncoderSchema>;

export const RecordingEncoderOptions: {
  value: RecordingEncoderChoice;
  label: string;
}[] = [
  { value: "hardware_h264", label: "Hardware H.264 (Recommended)" },
  { value: "hardware_h265", label: "Hardware H.265" },
  { value: "hardware_av1", label: "Hardware AV1" },
  { value: "obs_x264", label: "OBS H.264 (Software)" },
];

export function normalizeRecordingEncoderChoice(
  encoder: RecordingEncoder | null | undefined,
): RecordingEncoderChoice {
  if (!encoder || encoder === "auto") {
    return "hardware_h264";
  }

  if (
    encoder === "hardware_h264" ||
    encoder === "hardware_h265" ||
    encoder === "hardware_av1" ||
    encoder === "obs_x264"
  ) {
    return encoder;
  }

  const normalizedEncoder = encoder.toLowerCase();
  if (normalizedEncoder.includes("av1")) {
    return "hardware_av1";
  }

  if (
    normalizedEncoder.includes("hevc") ||
    normalizedEncoder.includes("h265")
  ) {
    return "hardware_h265";
  }

  return "hardware_h264";
}

export const AppCloseBehaviorSchema = z.enum(["exit", "minimize-to-tray"]);
export type AppCloseBehavior = z.infer<typeof AppCloseBehaviorSchema>;

export const RecordingAutoStartModeSchema = z.enum([
  "off",
  "recording",
  "rewind",
]);
export type RecordingAutoStartMode = z.infer<
  typeof RecordingAutoStartModeSchema
>;

export const ReplayClipPreviewResolutionSchema = z.enum(["720p", "1080p"]);
export type ReplayClipPreviewResolution = z.infer<
  typeof ReplayClipPreviewResolutionSchema
>;

export const defaultCaptureProfileNames: Record<GameId, string> = {
  poe1: "Default PoE Capture",
  poe2: "Default PoE 2 Capture",
};
export const defaultCaptureProfileIds: Record<GameId, string> = {
  poe1: "default-capture-poe1",
  poe2: "default-capture-poe2",
};
export const CaptureProfileSelectionMemorySchema = z
  .object({
    poe1: z.string().min(1).max(128).nullable().optional(),
    poe2: z.string().min(1).max(128).nullable().optional(),
  })
  .default({});
export type CaptureProfileSelectionMemory = z.infer<
  typeof CaptureProfileSelectionMemorySchema
>;

const captureProfileSettingsShape = {
  recordingOutputResolution: RecordingOutputResolutionSchema,
  recordingFps: z.number().int().min(1).max(240),
  recordingEncoder: RecordingEncoderSchema,
  recordingClipQuality: RecordingQualitySchema,
  recordingRunQuality: RecordingQualitySchema,
  recordingAudioInputDeviceId: z.string().min(1).max(512).nullable(),
  recordingAudioOutputDeviceId: z.string().min(1).max(512).nullable(),
  recordingHideOverlaysFromRecording: z.boolean(),
  recordingHideOverlaysFromRewind: z.boolean(),
  recordingTrackBookmarksInRewind: z.boolean(),
  recordingAutoStartMode: RecordingAutoStartModeSchema,
  deathClipsEnabled: z.boolean(),
  manualReplayShowPreview: z.boolean(),
  deathClipSeconds: z
    .number()
    .int()
    .min(minRewindSaveSeconds)
    .max(maxRewindSaveSeconds),
  manualReplaySeconds: z
    .number()
    .int()
    .min(minRewindSaveSeconds)
    .max(maxRewindSaveSeconds),
} as const;
const captureProfileSettingsDefaultShape = {
  recordingOutputResolution:
    captureProfileSettingsShape.recordingOutputResolution.default("native"),
  recordingFps: captureProfileSettingsShape.recordingFps.default(30),
  recordingEncoder:
    captureProfileSettingsShape.recordingEncoder.default("hardware_h264"),
  recordingClipQuality:
    captureProfileSettingsShape.recordingClipQuality.default("high"),
  recordingRunQuality:
    captureProfileSettingsShape.recordingRunQuality.default("moderate"),
  recordingAudioInputDeviceId:
    captureProfileSettingsShape.recordingAudioInputDeviceId.default(null),
  recordingAudioOutputDeviceId:
    captureProfileSettingsShape.recordingAudioOutputDeviceId.default(null),
  recordingHideOverlaysFromRecording:
    captureProfileSettingsShape.recordingHideOverlaysFromRecording.default(
      true,
    ),
  recordingHideOverlaysFromRewind:
    captureProfileSettingsShape.recordingHideOverlaysFromRewind.default(true),
  recordingTrackBookmarksInRewind:
    captureProfileSettingsShape.recordingTrackBookmarksInRewind.default(true),
  recordingAutoStartMode:
    captureProfileSettingsShape.recordingAutoStartMode.default("off"),
  deathClipsEnabled:
    captureProfileSettingsShape.deathClipsEnabled.default(true),
  manualReplayShowPreview:
    captureProfileSettingsShape.manualReplayShowPreview.default(true),
  deathClipSeconds: captureProfileSettingsShape.deathClipSeconds.default(
    defaultRewindSaveSeconds,
  ),
  manualReplaySeconds: captureProfileSettingsShape.manualReplaySeconds.default(
    defaultRewindSaveSeconds,
  ),
} as const;

export const CaptureProfileSettingsSchema = z.object(
  captureProfileSettingsDefaultShape,
);
export const CaptureProfileSettingsUpdateSchema = z
  .object(captureProfileSettingsShape)
  .partial();
export type CaptureProfileSettings = z.infer<
  typeof CaptureProfileSettingsSchema
>;
export type CaptureProfileSettingsUpdate = z.infer<
  typeof CaptureProfileSettingsUpdateSchema
>;
export const captureProfileSettingKeys = Object.keys(
  captureProfileSettingsShape,
) as Array<keyof CaptureProfileSettings>;

export const CaptureProfileSchema = z
  .object({
    id: z.string().min(1).max(128),
    name: z.string().min(1).max(80),
    game: GameIdSchema,
    isDefault: z.boolean().default(false),
    captureTarget: CaptureTargetSchema.nullable(),
  })
  .merge(CaptureProfileSettingsSchema)
  .extend({
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
  });
export type CaptureProfile = z.infer<typeof CaptureProfileSchema>;

export const CaptureProfileCreateInputSchema = z
  .object({
    captureTarget: CaptureTargetSchema.nullable().optional(),
    name: z.string().min(1).max(80),
    game: GameIdSchema.default("poe1"),
  })
  .merge(CaptureProfileSettingsUpdateSchema);
export type CaptureProfileCreateInput = z.infer<
  typeof CaptureProfileCreateInputSchema
>;

export const CaptureProfileUpdateInputSchema = z
  .object({
    id: z.string().min(1).max(128),
    name: z.string().min(1).max(80).optional(),
    game: GameIdSchema.optional(),
    captureTarget: CaptureTargetSchema.nullable().optional(),
  })
  .merge(CaptureProfileSettingsUpdateSchema);
export type CaptureProfileUpdateInput = z.infer<
  typeof CaptureProfileUpdateInputSchema
>;

export const MainWindowBoundsSchema = z.object({
  x: z.number().int().min(-100_000).max(100_000),
  y: z.number().int().min(-100_000).max(100_000),
  width: z.number().int().min(1200).max(100_000),
  height: z.number().int().min(800).max(100_000),
});
export type MainWindowBounds = z.infer<typeof MainWindowBoundsSchema>;

export const RecorderOverlayBoundsSchema = z.object({
  x: z.number().int().min(-100_000).max(100_000),
  y: z.number().int().min(-100_000).max(100_000),
  width: z.number().int().min(216).max(100_000),
  height: z.number().int().min(42).max(100_000),
});
export type RecorderOverlayBounds = z.infer<typeof RecorderOverlayBoundsSchema>;

export const defaultRecordingMaxStorageGb = 50;
export const defaultEditorExportMaxStorageGb = 50;

export const AppUpdateChannelSchema = z.enum(["stable", "beta"]);
export type AppUpdateChannel = z.infer<typeof AppUpdateChannelSchema>;

export const AppSettingsSchema = z.object({
  setupCompleted: z.boolean().default(false),
  setupStep: AppSetupStepSchema.default(0),
  setupVersion: z.number().int().min(1).max(1000).default(1),
  appCloseBehavior: AppCloseBehaviorSchema.default("exit"),
  appLaunchOnStartup: z.boolean().default(false),
  appStartMinimized: z.boolean().default(false),
  appUpdateChannel: AppUpdateChannelSchema.default("stable"),
  mainWindowBounds: MainWindowBoundsSchema.nullable().default(null),
  recorderOverlayBounds: RecorderOverlayBoundsSchema.nullable().default(null),
  overlayDevToolsEnabled: z.boolean().default(false),
  recorderOverlayShowOnStartup: z.boolean().default(true),
  recorderOverlayStartMinimized: z.boolean().default(false),
  recorderOverlayIgnoreGameFocus: z.boolean().default(false),
  auraOverlayIgnoreGameFocus: z.boolean().default(false),
  overlayWindowsIncludeInCaptures: z.boolean().default(false),
  auraOverlayShowEditingFrame: z.boolean().default(true),
  auraOverlayShowEditingGrid: z.boolean().default(false),
  auraOverlayShowCenterGuides: z.boolean().default(false),
  auraOverlayEnableSnapping: z.boolean().default(false),
  auraOverlayHideLabels: z.boolean().default(false),
  auraOverlayHidePropertiesPanel: z.boolean().default(false),
  clipPreviewOverlayIgnoreGameFocus: z.boolean().default(false),
  gridLinesOverlayIgnoreGameFocus: z.boolean().default(false),
  installedGames: z.array(GameIdSchema).min(1).max(2).default(["poe1"]),
  recordingStoragePath: z.string().max(2_048).nullable().default(null),
  editorExportStoragePath: z.string().max(2_048).nullable().default(null),
  editorExportMaxStorageGb: z
    .number()
    .int()
    .min(0)
    .max(100_000)
    .default(defaultEditorExportMaxStorageGb),
  keybindManualBookmark: OptionalKeybindAcceleratorSchema.default(
    keybindActionConfigs.manualBookmark.defaultAccelerator,
  ),
  keybindManualReplay: OptionalKeybindAcceleratorSchema.default(
    keybindActionConfigs.manualReplay.defaultAccelerator,
  ),
  replayClipPreviewResolution:
    ReplayClipPreviewResolutionSchema.default("720p"),
  ...CaptureProfileSettingsSchema.shape,
  selectedCaptureProfileId: z.string().min(1).max(128).nullable().default(null),
  selectedCaptureProfileIdsByGame: CaptureProfileSelectionMemorySchema,
  selectedProfileId: z.string().min(1).max(128).nullable().default(null),
  auraWorkflows: AuraWorkflowsSchema.default(createDefaultAuraWorkflows),
  recordingMaxStorageGb: z
    .number()
    .int()
    .min(0)
    .max(100_000)
    .default(defaultRecordingMaxStorageGb),
  poe1ClientTxtPath: z.string().max(2_048).nullable().default(null),
  poe2ClientTxtPath: z.string().max(2_048).nullable().default(null),
  poe1CharacterName: z.string().max(80).default(""),
  poe2CharacterName: z.string().max(80).default(""),
  captureModeInfoAlertDismissed: z.boolean().default(false),
  clipPreviewInfoAlertDismissed: z.boolean().default(false),
  groupPlayDeathAlertDismissed: z.boolean().default(false),
  recorderSettingsInfoAlertDismissed: z.boolean().default(false),
  captureTemplatesBannerDismissed: z.boolean().default(false),
  activeGame: GameIdSchema.default("poe1"),
  activeLeague: z.string().min(1).max(80).default(getCurrentLeague("poe1")),
  poe1SelectedLeague: z
    .string()
    .min(1)
    .max(80)
    .default(getCurrentLeague("poe1")),
  poe2SelectedLeague: z
    .string()
    .min(1)
    .max(80)
    .default(getCurrentLeague("poe2")),
  poe1MediaLibraryLeague: z.string().min(1).max(80).nullable().default(null),
  poe2MediaLibraryLeague: z.string().min(1).max(80).nullable().default(null),
  clipsLibraryView: ReplayClipKindSchema.default("death"),
  editorMediaFilter: EditorMediaFilterSchema.default("death-clip"),
  editorAutoPruneProjects: z.boolean().default(true),
  editorLogEnabled: z.boolean().default(false),
  telemetryCrashReporting: z.boolean().default(true),
  lastSeenAppVersion: z.string().min(1).max(64).nullable().default(null),
  onboardingDismissedBeacons: z
    .array(z.string().min(1).max(128))
    .max(128)
    .default([]),
});
export type AppSettings = z.infer<typeof AppSettingsSchema>;
export type AppSettingsUpdate = Partial<AppSettings>;
const AppSettingsUpdateShape = Object.fromEntries(
  Object.entries(AppSettingsSchema.shape).map(([key, schema]) => [
    key,
    removeSchemaDefaults(schema).optional(),
  ]),
) as z.ZodRawShape;
export const AppSettingsUpdateSchema = z
  .object(AppSettingsUpdateShape)
  .strict()
  .superRefine((settings, context) => {
    for (const [key, value] of Object.entries(settings)) {
      if (value === undefined) {
        context.addIssue({
          code: "custom",
          message: "Setting values cannot be undefined",
          path: [key],
        });
      }
    }
  }) as z.ZodType<AppSettingsUpdate>;

function removeSchemaDefaults(schema: z.ZodType): z.ZodType {
  let unwrapped = schema;
  while (unwrapped instanceof z.ZodDefault) {
    unwrapped = unwrapped.removeDefault() as z.ZodType;
  }

  return unwrapped;
}
export type AppSettingsKey = keyof AppSettings;
export const appSettingsKeys = Object.freeze(
  Object.keys(AppSettingsSchema.shape),
) as readonly AppSettingsKey[];

const ManagedRunRecordingSessionSchema = z.object({
  framesPerSecond: z.number().int().min(1).max(240),
  path: z.string().max(2_048).nullable(),
  sourceGame: GameIdSchema,
  sourceLeague: z.string().min(1).max(80),
  startedAt: z.string().datetime(),
  stoppedAt: z.string().datetime().nullable(),
  state: z.enum(["recording", "processing"]),
});
export type ManagedRunRecordingSession = z.infer<
  typeof ManagedRunRecordingSessionSchema
>;

export const ManagedRecorderStatusSchema = z.object({
  available: z.boolean(),
  gameRunning: z.boolean(),
  activeGame: GameIdSchema.nullable().optional(),
  initialized: z.boolean(),
  bufferActive: z.boolean(),
  recording: z.boolean(),
  isStartingRecording: z.boolean().default(false),
  isStoppingRecording: z.boolean().default(false),
  runRecordingActive: z.boolean().default(false),
  runtime: z.literal("packaged_obs"),
  runtimePath: z.string().max(2_048).nullable(),
  outputDirectory: z.string().max(2_048).nullable(),
  outputResolution: z.string().min(1).max(32),
  fps: z.number().int().min(1).max(240),
  encoder: z.string().min(1).max(128),
  lastRecordingPath: z.string().max(2_048).nullable(),
  activeSessionDirectory: z.string().max(2_048).nullable(),
  recordingStartedAt: z.string().datetime().nullable(),
  runRecordingSession: ManagedRunRecordingSessionSchema.nullable(),
  error: z.string().max(2_048).nullable(),
});
export type ManagedRecorderStatus = z.infer<typeof ManagedRecorderStatusSchema>;

export const DeathClipStatusSchema = z.enum([
  "idle",
  "death_detected",
  "saving_replay",
  "processing",
  "ready",
  "failed",
]);
export type DeathClipStatus = z.infer<typeof DeathClipStatusSchema>;

export const ReplayClipSchema = z.object({
  id: z.string().min(1).max(128),
  kind: ReplayClipKindSchema.default("death"),
  status: DeathClipStatusSchema,
  sourceGame: GameIdSchema,
  sourceLeague: z.string().min(1).max(80).default("Standard"),
  deathTimestamp: z.string().datetime(),
  triggerLineHash: z.string().min(1).max(128),
  originalObsPath: z.string().max(2_048).nullable(),
  processedClipPath: z.string().max(2_048).nullable(),
  targetDurationSeconds: z.number().int().min(1).max(120),
  durationSeconds: z.number().min(0).nullable().default(null),
  framesPerSecond: z.number().int().min(1).max(240).nullable().default(null),
  sizeBytes: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
  error: z.string().max(2_048).nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type ReplayClip = z.infer<typeof ReplayClipSchema>;

export const ClientLogStatusSchema = z.object({
  activeGame: GameIdSchema,
  activeGameFocused: z.boolean().nullable().default(null),
  path: z.string().max(2_048).nullable(),
  watching: z.boolean(),
  lastError: z.string().nullable(),
});
export type ClientLogStatus = z.infer<typeof ClientLogStatusSchema>;

const StateBundleSettingsSchema = z.preprocess((value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return value;
  }

  const settings = value as Record<string, unknown>;
  if (
    Object.hasOwn(settings, "overlayWindowsIncludeInCaptures") ||
    typeof settings.auraOverlayIncludeInCaptures !== "boolean"
  ) {
    return settings;
  }

  return {
    ...settings,
    overlayWindowsIncludeInCaptures: settings.auraOverlayIncludeInCaptures,
  };
}, AppSettingsSchema);

export const StateBundleSchema = z.object({
  format: z.literal("hinekora-state"),
  formatVersion: z.literal(1),
  exportedAt: z.string().datetime(),
  appVersion: z.string().min(1).max(64),
  sections: z.object({
    profiles: z.array(ProfileSchema),
    captureProfiles: z.array(CaptureProfileSchema).default([]),
    settings: StateBundleSettingsSchema,
    replayClips: z.array(ReplayClipSchema),
  }),
});
export type StateBundle = z.infer<typeof StateBundleSchema>;

export const StateImportModeSchema = z.enum(["merge", "replace"]);
export type StateImportMode = z.infer<typeof StateImportModeSchema>;

export const StateImportPreviewSchema = z.object({
  profileCount: z.number().int().min(0),
  captureProfileCount: z.number().int().min(0),
  replayClipCount: z.number().int().min(0),
  settingsIncluded: z.boolean(),
});
export type StateImportPreview = z.infer<typeof StateImportPreviewSchema>;

export function createDefaultProfile(
  input: Pick<Profile, "name"> & Partial<Pick<Profile, "game">>,
): Profile {
  const now = new Date().toISOString();

  return {
    id: crypto.randomUUID(),
    name: input.name,
    game: input.game ?? null,
    targetFps: 30,
    captureTarget: null,
    cropRegions: [],
    overlayPlacements: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function createDefaultCaptureProfile(
  input: CaptureProfileCreateInput,
  options: { id?: string; isDefault?: boolean } = {},
): CaptureProfile {
  const now = new Date().toISOString();

  return CaptureProfileSchema.parse({
    ...input,
    id: options.id ?? crypto.randomUUID(),
    name: input.name,
    game: input.game,
    isDefault: options.isDefault ?? false,
    captureTarget: input.captureTarget ?? null,
    createdAt: now,
    updatedAt: now,
  });
}

export function createDefaultSettings(): AppSettings {
  return AppSettingsSchema.parse({});
}
