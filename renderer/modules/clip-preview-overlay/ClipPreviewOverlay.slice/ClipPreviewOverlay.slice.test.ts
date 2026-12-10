import { expect, it } from "vitest";

import { createBoundStoreForTests } from "~/renderer/test/createBoundStoreForTests";

import { defaultReplayClipPlaybackRate } from "~/types";
import { createClipPreviewOverlaySlice } from "./ClipPreviewOverlay.slice";

it("clears export speed adjustment when playback returns to the default rate", () => {
  const store = createBoundStoreForTests((set, get, api) =>
    createClipPreviewOverlaySlice(set, get, api),
  );
  store.getState().clipPreviewOverlay.setApplyPlaybackRateToExport(true);
  store
    .getState()
    .clipPreviewOverlay.setPlaybackRate(defaultReplayClipPlaybackRate);
  expect(store.getState().clipPreviewOverlay.applyPlaybackRateToExport).toBe(
    false,
  );
});
