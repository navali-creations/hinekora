import { describe, expect, it } from "vitest";

import type { EditorProject, EditorWorkspace } from "~/main/modules/editor";

import {
  createDeferred,
  createEditorTestAsset,
  createEditorTestProject,
  createEditorTestTimelineClip,
  loadEditorProject,
  setupEditorSliceTest,
} from "./Editor.slice.test-utils";

const { createTestStore, getEditorApi } = setupEditorSliceTest();
const workspace = (project = createEditorTestProject()): EditorWorkspace => ({
  assets: project.assets,
  project,
  projects: [],
  hasMoreProjects: false,
});
describe("Editor workspace request ownership", () => {
  it.each(["create", "delete", "deleteAll"] as const)(
    "ignores stale %s results and failures after navigation",
    async (action) => {
      const store = createTestStore();
      const api = getEditorApi();
      const current = createEditorTestProject(undefined, { id: "current" });
      const deferred = createDeferred<EditorProject | EditorWorkspace>();
      const run = () =>
        action === "create"
          ? store
              .getState()
              .editor.createProject({ source: { id: "asset-1", kind: "clip" } })
          : action === "delete"
            ? store.getState().editor.deleteProject("old")
            : store.getState().editor.deleteAllProjects();
      const mock =
        action === "create"
          ? api.createProject
          : action === "delete"
            ? api.deleteProject
            : api.deleteAllProjects;
      mock.mockReturnValueOnce(deferred.promise);
      const request = run();
      api.getWorkspace.mockResolvedValue(workspace(current));
      await store.getState().editor.openProject(current.id);
      deferred.resolve(
        action === "create" ? createEditorTestProject() : workspace(),
      );
      await request;
      expect(store.getState().editor.project?.id).toBe("current");
      const failed = createDeferred<never>();
      mock.mockReturnValueOnce(failed.promise);
      const staleFailure = run();
      await store.getState().editor.openProject(current.id);
      failed.reject(new Error("old error"));
      await staleFailure;
      expect(store.getState().editor).toMatchObject({
        error: null,
        isLoading: false,
        project: { id: "current" },
      });
      mock.mockRejectedValueOnce("unknown failure");
      await run();
      expect(store.getState().editor).toMatchObject({
        error: "Editor failed",
        isLoading: false,
      });
    },
  );
  it("ignores a stale route hydration error and a stale project-open error", async () => {
    const store = createTestStore();
    const api = getEditorApi();
    const current = createEditorTestProject(undefined, { id: "current" });
    for (const action of [
      () => store.getState().editor.hydrate(),
      () => store.getState().editor.openProject("old"),
    ]) {
      const pending = createDeferred<EditorWorkspace>();
      api.getWorkspace
        .mockReturnValueOnce(pending.promise)
        .mockResolvedValueOnce(workspace(current));
      const stale = action();
      await store.getState().editor.openProject("current");
      pending.reject(new Error("stale"));
      expect(await stale).toBe(false);
      expect(store.getState().editor).toMatchObject({
        error: null,
        project: { id: "current" },
      });
    }
  });
  it("refreshes a fresh workspace without a loaded project", async () => {
    const store = createTestStore();
    const api = getEditorApi();
    api.getWorkspace.mockResolvedValueOnce(workspace());
    await store.getState().editor.refreshMedia();
    expect(store.getState().editor.project?.id).toBe("project-1");
  });
  it("keeps rename failures for another project or a newer title until that title is saved", async () => {
    const store = createTestStore();
    const api = getEditorApi();
    const project = createEditorTestProject();
    loadEditorProject(store, project);
    for (const changed of [
      { ...project, id: "another" },
      { ...project, title: "newer" },
    ]) {
      const pending = createDeferred<EditorProject>();
      api.saveProject.mockReturnValueOnce(pending.promise);
      const save = store
        .getState()
        .editor.saveProject(project, { applyResponse: false });
      loadEditorProject(store, changed, changed.assets, {
        error: "Project rename failed",
      });
      pending.resolve(project);
      await save;
      expect(store.getState().editor.error).toBe("Project rename failed");
    }
    await store.getState().editor.saveProject(store.getState().editor.project!);
    expect(store.getState().editor.error).toBeNull();
  });
  it("saves an explicit project when the editor has no loaded project", async () => {
    const store = createTestStore();
    const project = createEditorTestProject();
    await store.getState().editor.saveProject(project);
    expect(store.getState().editor.project?.id).toBe(project.id);
  });
  it("preserves a pending saved edit page while its query is loading", () => {
    const store = createTestStore();
    store.setState({
      savedEdits: { libraryPendingQuery: { pageIndex: 1 } },
    } as Parameters<typeof store.setState>[0]);
    store.getState().editor.setSavedEditPageIndex(2);
    expect(store.getState().editor.savedEditPageIndex).toBe(0);
  });
});
describe("Editor single-clip draft validation", () => {
  it("ignores missing assets and absent, duplicate, or unidentified clips", () => {
    const store = createTestStore();
    const asset = createEditorTestAsset();
    const base = createEditorTestProject(asset);
    const draft = {
      source: { id: asset.id, kind: asset.kind },
      inSeconds: 1,
      outSeconds: 4,
    };
    for (const project of [
      { ...base, assets: [] },
      { ...base, tracks: [] },
      {
        ...base,
        tracks: [
          {
            ...base.tracks[0]!,
            clips: [
              createEditorTestTimelineClip(asset),
              createEditorTestTimelineClip(asset, { id: "duplicate" }),
            ],
          },
        ],
      },
      {
        ...base,
        tracks: [
          {
            ...base.tracks[0]!,
            clips: [createEditorTestTimelineClip(asset, { id: "" })],
          },
        ],
      },
    ]) {
      loadEditorProject(store, project);
      const before = store.getState().editor.project;
      store.getState().editor.applySingleClipTrimDraft(draft);
      expect(store.getState().editor.project).toBe(before);
    }
  });
  it("updates titles independently of trim and leaves other assets untouched", () => {
    const store = createTestStore();
    const asset = createEditorTestAsset({ durationSeconds: null });
    const other = createEditorTestAsset({
      id: "other",
      assetKey: "clip:other",
    });
    const clip = createEditorTestTimelineClip(asset, {
      durationSeconds: 5,
      inSeconds: 0,
      outSeconds: 5,
    });
    const untouched = createEditorTestTimelineClip(other, {
      id: "other-clip",
      startSeconds: 8,
    });
    const project = createEditorTestProject(asset, {
      assets: [asset, other],
      tracks: [
        {
          id: "video-track",
          kind: "video",
          label: "Video",
          clips: [clip, untouched],
        },
      ],
    });
    loadEditorProject(store, project);
    const draft = {
      source: { id: asset.id, kind: asset.kind },
      inSeconds: 0,
      outSeconds: 5,
    };
    store
      .getState()
      .editor.applySingleClipTrimDraft({ ...draft, title: "Renamed" });
    expect(store.getState().editor.project?.title).toBe("Renamed");
    const before = store.getState().editor.project;
    store
      .getState()
      .editor.applySingleClipTrimDraft({ ...draft, title: "Renamed" });
    expect(store.getState().editor.project).toBe(before);
    store.getState().editor.applySingleClipTrimDraft({
      ...draft,
      inSeconds: 1,
      outSeconds: 4,
    });
    const clips = store.getState().editor.project!.tracks[0]!.clips;
    expect(clips.find((c) => c.id === clip.id)).toMatchObject({
      inSeconds: 1,
      outSeconds: 4,
    });
    expect(clips.find((c) => c.id === clip.id)).not.toHaveProperty(
      "sourceOutSeconds",
    );
    expect(clips.find((c) => c.id === untouched.id)).toEqual(untouched);
  });
});

it("ignores empty or unchanged renames and refreshes the recently clipped window", () => {
  const store = createTestStore();
  store.getState().editor.renameProject("Ignored");
  const project = createEditorTestProject();
  loadEditorProject(store, project);
  store.getState().editor.renameProject("  ");
  store.getState().editor.renameProject(project.title);
  expect(getEditorApi().saveProject).not.toHaveBeenCalled();
  const since = store.getState().editor.refreshMediaRecentlyClippedSince();
  expect(Number.isFinite(Date.parse(since))).toBe(true);
  expect(store.getState().editor.mediaRecentlyClippedSince).toBe(since);
  store.getState().editor.setMediaRailTab("recently-clipped");
  expect(store.getState().editor.mediaRailTab).toBe("recently-clipped");
  expect(store.getState().editor.mediaRecentlyClippedSince).toBeTruthy();
});
it("ignores a stale clip selection when changing speed", () => {
  const store = createTestStore();
  const project = createEditorTestProject();
  loadEditorProject(store, project, project.assets, {
    selectedClipId: "missing",
  });
  store.getState().editor.setSelectedTimelineClipPlaybackRate(2);
  expect(store.getState().editor.project).toBe(project);
});
