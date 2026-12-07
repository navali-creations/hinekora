import { expect, type Page } from "@playwright/test";

import type {
  CropRegionSelection,
  CropRegionSelectionShape,
  SelectCropRegionOptions,
} from "../../main/modules/overlay-windows/OverlayWindows.dto";
import {
  type AppSettings,
  type AppSettingsUpdate,
  type CapturePreviewSource,
  createDefaultSettings,
  type Profile,
  type ProfileUpdateInput,
} from "../../types";
import {
  type E2EBridgeDomainFactory,
  type E2EBridgeDomainMethods,
  e2eBridgeDomainFactorySource,
} from "./bridge-fixture";
import {
  captureUnexpectedConsoleErrors,
  getUnexpectedConsoleErrors,
} from "./console-errors";
import {
  type E2EPoeProcessSnapshotFactory,
  e2ePoeProcessSnapshotFactoryScript,
} from "./poe-process-fixture";

interface AuraOverlayE2ECalls {
  captureRequestCount: number;
  captureFailures: { sourceId: string; error: string }[];
  preparedDisplayMediaSourceIds: string[];
  profileUpdates: ProfileUpdateInput[];
  selectCropRegionCalls: SelectCropRegionOptions[];
  settingsUpdates: AppSettingsUpdate[];
  unexpectedBridgeCalls: string[];
}

interface AuraOverlayE2EFixture {
  denySystemCaptureOnce: boolean;
  captureSources: CapturePreviewSource[];
  now: string;
  profile: Profile;
  selections: Record<CropRegionSelectionShape, CropRegionSelection>;
  settings: AppSettings;
}

interface AuraOverlayE2EOptions {
  denySystemCaptureOnce?: boolean;
  captureSources?: CapturePreviewSource[];
  noCaptureTarget?: boolean;
  overlapHelpWithArchedAura?: boolean;
  withArchedAura?: boolean;
}

type AuraOverlayE2EElectron = Window["electron"];

const auraOverlayE2ENow = "2026-06-27T00:00:00.000Z";

function createAuraOverlayE2EProfile(options: AuraOverlayE2EOptions): Profile {
  const cropRegions: Profile["cropRegions"] =
    options.withArchedAura === true
      ? [
          {
            arc: {
              controlX: 110,
              controlY: 20,
              endX: 200,
              endY: 160,
              startX: 20,
              startY: 160,
              thickness: 20,
            },
            height: 180,
            id: "crop-arc-1",
            label: "Arched aura 1",
            referenceHeight: 1080,
            referenceWidth: 1920,
            shape: "arc",
            width: 220,
            x: 100,
            y: 120,
          },
        ]
      : [];
  const overlayPlacements: Profile["overlayPlacements"] =
    options.withArchedAura === true
      ? [
          {
            cropRegionId: "crop-arc-1",
            id: "placement-arc-1",
            opacity: 1,
            referenceHeight: 1080,
            referenceWidth: 1920,
            scale: 1,
            x: options.overlapHelpWithArchedAura === true ? 460 : 850,
            y: options.overlapHelpWithArchedAura === true ? 250 : 450,
          },
        ]
      : [];

  return {
    captureTarget:
      options.noCaptureTarget === true
        ? null
        : {
            height: 1080,
            id: "1",
            kind: "display",
            label: "Screen 1 (Display Model)",
            width: 1920,
          },
    createdAt: auraOverlayE2ENow,
    cropRegions,
    game: null,
    id: "profile-1",
    name: "PoE 2",
    overlayPlacements,
    targetFps: 60,
    updatedAt: auraOverlayE2ENow,
  };
}

function createAuraOverlayE2EFixture(
  options: AuraOverlayE2EOptions = {},
): AuraOverlayE2EFixture {
  return {
    denySystemCaptureOnce: options.denySystemCaptureOnce === true,
    captureSources: options.captureSources ?? [
      {
        displayId: "1",
        height: 1080,
        id: "screen:1:0",
        kind: "screen",
        name: "Screen 1 (Display Model)",
        thumbnailDataUrl: null,
        width: 1920,
      },
    ],
    now: auraOverlayE2ENow,
    profile: createAuraOverlayE2EProfile(options),
    selections: {
      arc: {
        arc: {
          controlX: 110,
          controlY: 20,
          endX: 200,
          endY: 160,
          startX: 20,
          startY: 160,
          thickness: 20,
        },
        height: 180,
        shape: "arc",
        viewportHeight: 1080,
        viewportWidth: 1920,
        width: 220,
        x: 100,
        y: 120,
      },
      points: {
        height: 140,
        points: [
          { x: 24, y: 18 },
          { x: 72, y: 72 },
          { x: 24, y: 122 },
        ],
        shape: "points",
        viewportHeight: 1080,
        viewportWidth: 1920,
        width: 96,
        x: 320,
        y: 260,
      },
      rect: {
        height: 80,
        viewportHeight: 1080,
        viewportWidth: 1920,
        width: 120,
        x: 180,
        y: 140,
      },
    },
    settings: {
      ...createDefaultSettings(),
      activeGame: "poe2",
      activeLeague: "Runes of Aldur",
      installedGames: ["poe2"],
      poe2SelectedLeague: "Runes of Aldur",
      setupCompleted: true,
      setupStep: 3,
      setupVersion: 1,
      telemetryCrashReporting: false,
    },
  };
}

async function setupAuraOverlayE2E(
  page: Page,
  options: AuraOverlayE2EOptions = {},
) {
  await page.setViewportSize({ height: 760, width: 1280 });
  captureUnexpectedConsoleErrors(page);
  await page.addInitScript(
    (input: {
      bridgeFactorySource: string;
      fixture: AuraOverlayE2EFixture;
      poeProcessSnapshotFactoryScript: string;
    }) => {
      const { fixture } = input;
      const unsubscribe = () => undefined;
      const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
      const createBridgeDomainFactory = Function(
        `"use strict"; return (${input.bridgeFactorySource});`,
      )() as E2EBridgeDomainFactory;
      const createPoeProcessSnapshotFactory = Function(
        input.poeProcessSnapshotFactoryScript,
      )() as () => E2EPoeProcessSnapshotFactory;
      const poeProcessSnapshotFactory = createPoeProcessSnapshotFactory();
      let profile = clone(fixture.profile);
      const settings = clone(fixture.settings);
      const calls: AuraOverlayE2ECalls = {
        captureRequestCount: 0,
        captureFailures: [],
        preparedDisplayMediaSourceIds: [],
        profileUpdates: [],
        selectCropRegionCalls: [],
        settingsUpdates: [],
        unexpectedBridgeCalls: [],
      };
      const listeners: {
        auraAdd?: (request: {
          requestId: string;
          shape?: "rect" | "arc" | "points";
        }) => void;
        auraLock?: (locked: boolean) => void;
        profilesChanged?: (profiles: Profile[]) => void;
        settingsChanged?: (settings: AppSettings) => void;
      } = {};
      const createBridgeDomain = <TBridge extends object>(
        domain: string,
        methods: E2EBridgeDomainMethods<TBridge>,
      ): TBridge =>
        createBridgeDomainFactory(
          domain,
          methods,
          calls.unexpectedBridgeCalls,
          "aura overlay",
        );

      const isSystemCapture = fixture.captureSources.some(
        (source) => source.kind === "portal",
      );
      const sourceCanvas = document.createElement("canvas");
      sourceCanvas.width = 1920;
      sourceCanvas.height = 1080;
      let colour = 40;
      const paint = () => {
        const context = sourceCanvas.getContext("2d");
        if (context) {
          context.fillStyle = `rgb(${(colour++ % 200) + 40}, 70, 90)`;
          context.fillRect(0, 0, sourceCanvas.width, sourceCanvas.height);
        }
      };
      if (isSystemCapture) {
        paint();
        window.setInterval(paint, 33);
      }
      Object.defineProperty(navigator, "mediaDevices", {
        configurable: true,
        value: {
          getDisplayMedia: async () => {
            calls.captureRequestCount += 1;
            if (
              isSystemCapture &&
              fixture.denySystemCaptureOnce &&
              calls.captureRequestCount === 1
            )
              throw new DOMException("Capture cancelled", "NotAllowedError");
            if (isSystemCapture) return sourceCanvas.captureStream(30);
            return new MediaStream();
          },
        },
      });
      if (!isSystemCapture) {
        HTMLMediaElement.prototype.play = async function play() {
          return undefined;
        };
      }

      (
        window as unknown as {
          __HINEKORA_AURA_OVERLAY_E2E__: AuraOverlayE2ECalls;
          electron: unknown;
        }
      ).__HINEKORA_AURA_OVERLAY_E2E__ = calls;

      const electron = {
        capturePreview: createBridgeDomain<
          AuraOverlayE2EElectron["capturePreview"]
        >("capturePreview", {
          getSourceThumbnail: async () => null,
          listSources: async () => clone(fixture.captureSources),
          onRefreshRequested: () => unsubscribe,
          prepareDisplayMediaSource: async (sourceId) => {
            calls.preparedDisplayMediaSourceIds.push(sourceId);
            return true;
          },
          reportFailure: (sourceId, error) => {
            calls.captureFailures.push({ sourceId, error });
          },
        }),
        overlayWindows: createBridgeDomain<
          AuraOverlayE2EElectron["overlayWindows"]
        >("overlayWindows", {
          isAuraLocked: async () => false,
          onAuraAddRequested: (callback) => {
            listeners.auraAdd = callback;

            return unsubscribe;
          },
          onAuraLockChanged: (callback) => {
            listeners.auraLock = callback;

            return unsubscribe;
          },
          selectCropRegion: async (options) => {
            calls.selectCropRegionCalls.push(clone(options ?? {}));

            return clone(fixture.selections[options?.shape ?? "rect"]);
          },
          setAuraLocked: async (locked) => {
            listeners.auraLock?.(locked);
          },
        }),
        poeProcess: createBridgeDomain<AuraOverlayE2EElectron["poeProcess"]>(
          "poeProcess",
          {
            getSnapshot: async () => {
              const states =
                poeProcessSnapshotFactory.createStoppedPoeProcessStates();
              states[settings.activeGame] = {
                game: settings.activeGame,
                isRunning: true,
                pid: settings.activeGame === "poe2" ? 4242 : 4241,
                processName:
                  settings.activeGame === "poe2"
                    ? "PathOfExileSteam.exe"
                    : "PathOfExile.exe",
                windowTitle:
                  settings.activeGame === "poe2"
                    ? "Path of Exile 2"
                    : "Path of Exile",
              };

              return poeProcessSnapshotFactory.createPoeProcessSnapshot(
                states,
                settings.activeGame,
              );
            },
            onError: () => unsubscribe,
            onStart: () => unsubscribe,
            onSnapshot: () => unsubscribe,
            onStop: () => unsubscribe,
          },
        ),
        profiles: createBridgeDomain<AuraOverlayE2EElectron["profiles"]>(
          "profiles",
          {
            list: async () => [clone(profile)],
            onChanged: (callback) => {
              listeners.profilesChanged = callback;

              return unsubscribe;
            },
            select: undefined,
            update: async (input) => {
              calls.profileUpdates.push(clone(input));
              profile = {
                ...profile,
                captureTarget: input.captureTarget ?? profile.captureTarget,
                cropRegions: input.cropRegions ?? profile.cropRegions,
                name: input.name ?? profile.name,
                overlayPlacements:
                  input.overlayPlacements ?? profile.overlayPlacements,
                targetFps: input.targetFps ?? profile.targetFps,
                updatedAt: fixture.now,
              };
              listeners.profilesChanged?.([clone(profile)]);

              return clone(profile);
            },
          },
        ),
        settings: createBridgeDomain<AuraOverlayE2EElectron["settings"]>(
          "settings",
          {
            get: async () => clone(settings),
            onChanged: (callback) => {
              listeners.settingsChanged = callback;

              return unsubscribe;
            },
            update: async (input) => {
              calls.settingsUpdates.push(clone(input));
              Object.assign(settings, input);
              listeners.settingsChanged?.(clone(settings));

              return clone(settings);
            },
          },
        ),
      } as unknown as AuraOverlayE2EElectron;

      (
        window as unknown as {
          electron: AuraOverlayE2EElectron;
        }
      ).electron = electron;
    },
    {
      bridgeFactorySource: e2eBridgeDomainFactorySource,
      fixture: createAuraOverlayE2EFixture(options),
      poeProcessSnapshotFactoryScript: e2ePoeProcessSnapshotFactoryScript,
    },
  );

  await page.goto("/#/aura-overlay?profileId=profile-1");
  await expect(
    page.getByRole("application", { name: "Aura overlay" }),
  ).toBeVisible();
  await expect(page.getByText("Currently editing auras")).toBeVisible();
}

async function getAuraOverlayE2ECalls(
  page: Page,
): Promise<AuraOverlayE2ECalls> {
  return page.evaluate(() => {
    const e2eWindow = window as unknown as {
      __HINEKORA_AURA_OVERLAY_E2E__: AuraOverlayE2ECalls;
    };

    return e2eWindow.__HINEKORA_AURA_OVERLAY_E2E__;
  });
}

async function expectNoUnexpectedAuraOverlayBridgeCalls(page: Page) {
  const unexpectedBridgeCalls = await page.evaluate(() => {
    const e2eWindow = window as unknown as {
      __HINEKORA_AURA_OVERLAY_E2E__?: AuraOverlayE2ECalls;
    };

    return e2eWindow.__HINEKORA_AURA_OVERLAY_E2E__?.unexpectedBridgeCalls ?? [];
  });

  expect(unexpectedBridgeCalls).toEqual([]);
  expect(getUnexpectedConsoleErrors(page)).toEqual([]);
}

export {
  expectNoUnexpectedAuraOverlayBridgeCalls,
  getAuraOverlayE2ECalls,
  setupAuraOverlayE2E,
};
