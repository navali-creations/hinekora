import { resolveAuraProfile } from "./Profiles.utils";

function createProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    captureTarget: null,
    createdAt: "2026-07-01T00:00:00.000Z",
    cropRegions: [],
    game: null,
    id: "profile-1",
    name: "PoE 1",
    overlayPlacements: [],
    targetFps: 60,
    updatedAt: "2026-07-01T00:00:00.000Z",
    ...overrides,
  };
}

function createRenderableProfile(overrides: Partial<Profile> = {}): Profile {
  return createProfile({
    cropRegions: [
      {
        id: "crop-1",
        label: "Life",
        x: 0,
        y: 0,
        width: 100,
        height: 40,
      },
    ],
    overlayPlacements: [
      {
        id: "placement-1",
        cropRegionId: "crop-1",
        x: 20,
        y: 20,
        scale: 1,
        opacity: 1,
      },
    ],
    ...overrides,
  });
}

describe("resolveAuraProfile", () => {
  it("keeps the explicit selection regardless of its former game association", () => {
    const poe1 = createProfile({ id: "poe1", game: "poe1" }),
      poe2 = createProfile({ id: "poe2", game: "poe2" });
    expect(resolveAuraProfile([poe1, poe2], "poe2")).toBe(poe2);
    expect(resolveAuraProfile([poe1, poe2], "poe1")).toBe(poe1);
  });
  it("uses a renderable profile only when the selection is missing", () => {
    const empty = createProfile(),
      configured = createRenderableProfile({ id: "configured" });
    expect(resolveAuraProfile([empty, configured], "missing")).toBe(configured);
    expect(resolveAuraProfile([empty, configured], empty.id)).toBe(empty);
  });
  it("returns the first profile or null without a renderable fallback", () => {
    const first = createProfile();
    expect(resolveAuraProfile([first], null)).toBe(first);
    expect(resolveAuraProfile([], null)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";

import type { Profile } from "~/types";
