import type { Profile } from "./schemas";

function hasRenderableAuraPlacements(profile: Profile): boolean {
  const cropRegionIds = new Set(profile.cropRegions.map((crop) => crop.id));

  return profile.overlayPlacements.some((placement) =>
    cropRegionIds.has(placement.cropRegionId),
  );
}

function resolveAuraProfile(
  profiles: Profile[],
  selectedProfileId: string | null | undefined,
): Profile | null {
  return (
    (selectedProfileId
      ? profiles.find((profile) => profile.id === selectedProfileId)
      : null) ??
    profiles.find(hasRenderableAuraPlacements) ??
    profiles[0] ??
    null
  );
}

export { hasRenderableAuraPlacements, resolveAuraProfile };
