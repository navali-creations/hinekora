import { describe, expect, it, vi } from "vitest";

import {
  allBookmarkCategoriesValue,
  defaultRewindTimelineMarkerFilterValue,
} from "~/renderer/modules/bookmarks/Bookmarks.utils";
import type { BoundStore } from "~/renderer/store/store.types";
import { createBoundStoreForTests } from "~/renderer/test/createBoundStoreForTests";
import { deferred } from "~/renderer/test/deferred";

import { createRewindsSlice } from "./Rewinds.slice";

function createTestStore() {
  return createBoundStoreForTests((set, get, api) => {
    const rewindsSlice = createRewindsSlice(set, get, api);

    return rewindsSlice as unknown as BoundStore;
  });
}

describe("Rewinds slice", () => {
  it("loads sessions using explicit or remembered queries and preserves the latest request", async () => {
    const page = {
      items: [],
      availableLeagues: ["Standard"],
      totalCount: 0,
      pageIndex: 0,
      pageSize: 20,
    };
    const listActivitySessions = vi.fn().mockResolvedValue(page);
    Object.defineProperty(window, "electron", {
      configurable: true,
      value: { bookmarks: { listActivitySessions } },
    });
    const store = createTestStore();
    const actions = store.getState().rewinds;
    await actions.hydrate();
    expect(listActivitySessions).toHaveBeenLastCalledWith({});
    await actions.refresh({ game: "poe1" });
    await actions.refresh();
    expect(listActivitySessions).toHaveBeenLastCalledWith({ game: "poe1" });
    for (const reject of [false, true]) {
      const stale = deferred<typeof page>();
      listActivitySessions.mockReturnValueOnce(stale.promise);
      const pending = actions.refresh();
      await actions.refresh({ game: "poe2" });
      if (reject) stale.reject(new Error("obsolete"));
      else stale.resolve({ ...page, availableLeagues: ["obsolete"] });
      await pending;
      expect(store.getState().rewinds).toMatchObject({
        error: null,
        availableLeagues: ["Standard"],
        isLoading: false,
      });
    }
    for (const failure of [new Error("offline"), "unknown"]) {
      listActivitySessions.mockRejectedValueOnce(failure);
      await actions.refresh();
      expect(store.getState().rewinds.error).toBe(
        failure instanceof Error ? "offline" : "Rewinds failed",
      );
    }
  });
  it("tracks rewind detail filters and hover state", () => {
    const store = createTestStore();

    expect(store.getState().rewinds.detail).toEqual({
      bookmarkCategoryFilter: allBookmarkCategoriesValue,
      bookmarkErrorMessage: null,
      bookmarkIsLoading: false,
      bookmarkPageIndex: 0,
      bookmarkSearchText: "",
      hoveredBookmarkId: null,
      timelineMarkerCategoryFilter: defaultRewindTimelineMarkerFilterValue,
    });

    store.getState().rewinds.setDetailBookmarkPageIndex(4);
    store.getState().rewinds.setDetailHoveredBookmarkId("bookmark-2");
    store.getState().rewinds.setDetailBookmarkPanelStatus({
      errorMessage: "Failed",
      isLoading: true,
    });
    store.getState().rewinds.setDetailBookmarkSearchText("atlas");
    store.getState().rewinds.selectDetailBookmarkCategory("map");

    expect(store.getState().rewinds.detail).toEqual({
      bookmarkCategoryFilter: "map",
      bookmarkErrorMessage: "Failed",
      bookmarkIsLoading: true,
      bookmarkPageIndex: 0,
      bookmarkSearchText: "atlas",
      hoveredBookmarkId: "bookmark-2",
      timelineMarkerCategoryFilter: "map",
    });

    store.getState().rewinds.setDetailTimelineMarkerCategory("death");
    expect(store.getState().rewinds.detail.timelineMarkerCategoryFilter).toBe(
      "death",
    );

    store.getState().rewinds.setDetailBookmarkPageIndex(-3);
    expect(store.getState().rewinds.detail.bookmarkPageIndex).toBe(0);

    store.getState().rewinds.resetDetail();
    expect(store.getState().rewinds.detail).toEqual({
      bookmarkCategoryFilter: allBookmarkCategoriesValue,
      bookmarkErrorMessage: null,
      bookmarkIsLoading: false,
      bookmarkPageIndex: 0,
      bookmarkSearchText: "",
      hoveredBookmarkId: null,
      timelineMarkerCategoryFilter: defaultRewindTimelineMarkerFilterValue,
    });
  });
});
