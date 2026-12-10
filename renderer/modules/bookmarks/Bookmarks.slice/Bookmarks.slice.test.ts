import { describe, expect, it, vi } from "vitest";

import type { BoundStore } from "~/renderer/store/store.types";
import { createBoundStoreForTests } from "~/renderer/test/createBoundStoreForTests";
import { deferred } from "~/renderer/test/deferred";

import { allBookmarkCategoriesValue } from "../Bookmarks.utils";
import { createBookmarksSlice } from "./Bookmarks.slice";

function createTestStore() {
  return createBoundStoreForTests((set, get, api) => {
    const bookmarksSlice = createBookmarksSlice(set, get, api);

    return bookmarksSlice as unknown as BoundStore;
  });
}

describe("Bookmarks slice", () => {
  it("loads the bookmark library and ignores obsolete successful and failed requests", async () => {
    const page = {
      items: [],
      availableCategories: ["manual"],
      availableLeagues: ["Standard"],
      totalCount: 0,
      pageIndex: 0,
      pageSize: 20,
    };
    const listLibrary = vi.fn().mockResolvedValue(page);
    Object.defineProperty(window, "electron", {
      configurable: true,
      value: { bookmarks: { listLibrary } },
    });
    const store = createTestStore();
    const actions = store.getState().bookmarks;
    await actions.hydrate();
    expect(listLibrary).toHaveBeenLastCalledWith({});
    await actions.refresh({ game: "poe1" });
    await actions.refresh();
    expect(listLibrary).toHaveBeenLastCalledWith({ game: "poe1" });
    for (const reject of [false, true]) {
      const stale = deferred<typeof page>();
      listLibrary.mockReturnValueOnce(stale.promise);
      const pending = actions.refresh();
      await actions.refresh({ game: "poe2" });
      if (reject) stale.reject(new Error("obsolete"));
      else stale.resolve({ ...page, availableLeagues: ["obsolete"] });
      await pending;
      expect(store.getState().bookmarks).toMatchObject({
        error: null,
        availableLeagues: ["Standard"],
        isLoading: false,
      });
    }
    for (const failure of [new Error("offline"), "unknown"]) {
      listLibrary.mockRejectedValueOnce(failure);
      await actions.refresh();
      expect(store.getState().bookmarks.error).toBe(
        failure instanceof Error ? "offline" : "Bookmarks failed",
      );
    }
  });
  it("saves manual bookmark changes, retains failed rename drafts, and prevents closing while saving", async () => {
    const updateManual = vi.fn().mockResolvedValue(undefined);
    const deleteManual = vi.fn().mockResolvedValue(undefined);
    const listLibrary = vi.fn().mockResolvedValue({
      items: [],
      availableCategories: [],
      availableLeagues: [],
    });
    Object.defineProperty(window, "electron", {
      configurable: true,
      value: { bookmarks: { listLibrary, updateManual, deleteManual } },
    });
    const store = createTestStore();
    const actions = store.getState().bookmarks;
    actions.setSearchText("boss");
    expect(store.getState().bookmarks.searchText).toBe("boss");
    await actions.saveManualRename("unused");
    actions.openManualRenameDialog({ id: "manual", label: "Old" });
    await actions.saveManualRename("  ");
    expect(updateManual).not.toHaveBeenCalled();
    const saving = deferred<void>();
    updateManual.mockReturnValueOnce(saving.promise);
    const pending = actions.saveManualRename(" New ");
    actions.closeManualRenameDialog();
    expect(store.getState().bookmarks.manualRenameDraft?.id).toBe("manual");
    saving.resolve();
    await pending;
    expect(updateManual).toHaveBeenLastCalledWith({
      id: "manual",
      label: "New",
    });
    expect(store.getState().bookmarks.manualRenameDraft).toBeNull();
    for (const failure of [new Error("offline"), "unknown"]) {
      actions.openManualRenameDialog({ id: "manual", label: "Old" });
      updateManual.mockRejectedValueOnce(failure);
      await actions.saveManualRename("New");
      expect(store.getState().bookmarks.error).toBe(
        failure instanceof Error ? "offline" : "Bookmark rename failed",
      );
      expect(store.getState().bookmarks.manualRenameDraft?.id).toBe("manual");
    }
    actions.closeManualRenameDialog();
    expect(store.getState().bookmarks.manualRenameDraft).toBeNull();
    await actions.updateManual("manual", "Updated");
    expect(updateManual).toHaveBeenLastCalledWith({
      id: "manual",
      label: "Updated",
    });
    await actions.updateManual("manual", "Updated", "Note");
    expect(updateManual).toHaveBeenLastCalledWith({
      id: "manual",
      label: "Updated",
      note: "Note",
    });
    await actions.deleteManual("manual");
    expect(deleteManual).toHaveBeenCalledWith("manual");
  });
  it("tracks editor recording bookmark filters and selection state", () => {
    const store = createTestStore();

    expect(store.getState().bookmarks.editorRecording).toEqual({
      categoryFilter: allBookmarkCategoriesValue,
      errorMessage: null,
      hasInteracted: false,
      hoveredBookmarkId: null,
      isLoading: false,
      pageIndex: 0,
      searchText: "",
      selectedBookmarkId: null,
    });

    store.getState().bookmarks.setEditorRecordingPageIndex(2);
    store
      .getState()
      .bookmarks.setEditorRecordingPageIndex(
        (currentPageIndex) => currentPageIndex + 1,
      );
    expect(store.getState().bookmarks.editorRecording.pageIndex).toBe(3);
    store
      .getState()
      .bookmarks.setEditorRecordingHoveredBookmarkId("bookmark-hovered");
    store
      .getState()
      .bookmarks.setEditorRecordingSelectedBookmarkId("bookmark-selected");
    store.getState().bookmarks.setEditorRecordingPanelStatus({
      errorMessage: "Failed",
      isLoading: true,
    });
    store.getState().bookmarks.setEditorRecordingSearchText("atlas");
    store.getState().bookmarks.selectEditorRecordingCategory("map");

    expect(store.getState().bookmarks.editorRecording).toEqual({
      categoryFilter: "map",
      errorMessage: "Failed",
      hasInteracted: true,
      hoveredBookmarkId: "bookmark-hovered",
      isLoading: true,
      pageIndex: 0,
      searchText: "atlas",
      selectedBookmarkId: "bookmark-selected",
    });

    store.getState().bookmarks.selectEditorRecordingCategory("map");
    expect(store.getState().bookmarks.editorRecording).toEqual({
      categoryFilter: allBookmarkCategoriesValue,
      errorMessage: "Failed",
      hasInteracted: false,
      hoveredBookmarkId: "bookmark-hovered",
      isLoading: true,
      pageIndex: 0,
      searchText: "atlas",
      selectedBookmarkId: "bookmark-selected",
    });

    store.getState().bookmarks.setEditorRecordingPageIndex(-3);
    expect(store.getState().bookmarks.editorRecording.pageIndex).toBe(0);

    store.getState().bookmarks.resetEditorRecordingBookmarks();
    expect(store.getState().bookmarks.editorRecording).toEqual({
      categoryFilter: allBookmarkCategoriesValue,
      errorMessage: null,
      hasInteracted: false,
      hoveredBookmarkId: null,
      isLoading: false,
      pageIndex: 0,
      searchText: "",
      selectedBookmarkId: null,
    });
  });

  it("tracks recording detail filters and hover state", () => {
    const store = createTestStore();

    expect(store.getState().bookmarks.recordingDetail).toEqual({
      categoryFilter: allBookmarkCategoriesValue,
      errorMessage: null,
      hasInteracted: false,
      hoveredBookmarkId: null,
      isLoading: false,
      pageIndex: 0,
      searchText: "",
      selectedBookmarkId: null,
    });

    store.getState().bookmarks.setRecordingDetailPageIndex(3);
    store
      .getState()
      .bookmarks.setRecordingDetailPageIndex(
        (currentPageIndex) => currentPageIndex - 1,
      );
    expect(store.getState().bookmarks.recordingDetail.pageIndex).toBe(2);
    store
      .getState()
      .bookmarks.setRecordingDetailHoveredBookmarkId("bookmark-1");
    store
      .getState()
      .bookmarks.setRecordingDetailSelectedBookmarkId("bookmark-2");
    store.getState().bookmarks.setRecordingDetailPanelStatus({
      errorMessage: "Failed",
      isLoading: true,
    });
    store.getState().bookmarks.setRecordingDetailSearchText("beach");
    store.getState().bookmarks.selectRecordingDetailCategory("death");

    expect(store.getState().bookmarks.recordingDetail).toEqual({
      categoryFilter: "death",
      errorMessage: "Failed",
      hasInteracted: true,
      hoveredBookmarkId: "bookmark-1",
      isLoading: true,
      pageIndex: 0,
      searchText: "beach",
      selectedBookmarkId: "bookmark-2",
    });

    store.getState().bookmarks.selectRecordingDetailCategory("death");
    expect(store.getState().bookmarks.recordingDetail).toEqual({
      categoryFilter: allBookmarkCategoriesValue,
      errorMessage: "Failed",
      hasInteracted: false,
      hoveredBookmarkId: "bookmark-1",
      isLoading: true,
      pageIndex: 0,
      searchText: "beach",
      selectedBookmarkId: "bookmark-2",
    });

    store
      .getState()
      .bookmarks.selectRecordingDetailCategory(allBookmarkCategoriesValue);
    expect(store.getState().bookmarks.recordingDetail).toEqual({
      categoryFilter: allBookmarkCategoriesValue,
      errorMessage: "Failed",
      hasInteracted: true,
      hoveredBookmarkId: "bookmark-1",
      isLoading: true,
      pageIndex: 0,
      searchText: "beach",
      selectedBookmarkId: "bookmark-2",
    });

    store
      .getState()
      .bookmarks.selectRecordingDetailCategory(allBookmarkCategoriesValue);
    expect(store.getState().bookmarks.recordingDetail).toEqual({
      categoryFilter: allBookmarkCategoriesValue,
      errorMessage: "Failed",
      hasInteracted: false,
      hoveredBookmarkId: "bookmark-1",
      isLoading: true,
      pageIndex: 0,
      searchText: "beach",
      selectedBookmarkId: "bookmark-2",
    });

    store.getState().bookmarks.setRecordingDetailPageIndex(-2);
    expect(store.getState().bookmarks.recordingDetail.pageIndex).toBe(0);

    store.getState().bookmarks.resetRecordingDetail();
    expect(store.getState().bookmarks.recordingDetail).toEqual({
      categoryFilter: allBookmarkCategoriesValue,
      errorMessage: null,
      hasInteracted: false,
      hoveredBookmarkId: null,
      isLoading: false,
      pageIndex: 0,
      searchText: "",
      selectedBookmarkId: null,
    });
  });
});
