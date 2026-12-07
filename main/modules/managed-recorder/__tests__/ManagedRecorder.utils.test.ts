import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

import { managedRecordingStorageEstimateDurations } from "../ManagedRecorder.dto";
import {
  collectRecordingFilePaths,
  createFittedSceneItemPosition,
  createManagedRecordingStorageEstimate,
  findNewestRecordingFile,
  formatRecordingResolution,
  formatRecordingTimestamp,
  parseRecordingResolution,
  parseScreenCaptureSourceIndex,
  resolveManagedCaptureSourceType,
  resolveManagedRecordingResolution,
  resolveManagedVideoEncoder,
  resolveManagedVideoEncoderSettings,
  resolveReplaySaveWaitMs,
  selectAudioDevices,
  selectDisplayMonitor,
  selectWgcCaptureMethod,
  selectWindow,
} from "../ManagedRecorder.utils";

describe("ManagedRecorder utils", () => {
  it("formats a local filesystem-safe recording timestamp", () => {
    const date = new Date(2026, 5, 8, 9, 4, 7);

    expect(formatRecordingTimestamp(date)).toBe("2026-06-08_09-04-07");
  });

  it("finds the newest non-empty recording file under a session directory", () => {
    const directory = mkdtempSync(join(tmpdir(), "hinekora-recording-"));

    try {
      writeFileSync(join(directory, "empty.mkv"), "");
      writeFileSync(join(directory, "clip-a.mkv"), "a");
      writeFileSync(join(directory, "clip-b.mp4"), "bb");
      utimesSync(join(directory, "clip-a.mkv"), new Date(1000), new Date(1000));
      utimesSync(join(directory, "clip-b.mp4"), new Date(2000), new Date(2000));

      expect(findNewestRecordingFile(directory)).toMatch(/clip-b\.mp4$/);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("handles recursive recording discovery filters", () => {
    const directory = mkdtempSync(join(tmpdir(), "hinekora-recording-"));

    try {
      const nested = join(directory, "nested");
      mkdirSync(nested);
      const ignoredPath = join(directory, "ignored.mp4");
      const oldPath = join(nested, "old.mkv");
      const newestPath = join(nested, "newest.mov");
      writeFileSync(ignoredPath, "ignored");
      writeFileSync(oldPath, "old");
      writeFileSync(newestPath, "newest");
      writeFileSync(join(nested, "notes.txt"), "not a recording");
      utimesSync(ignoredPath, new Date("2026-03-01"), new Date("2026-03-01"));
      utimesSync(oldPath, new Date("2026-01-01"), new Date("2026-01-01"));
      utimesSync(newestPath, new Date("2026-02-01"), new Date("2026-02-01"));

      expect([oldPath, newestPath]).toContain(
        findNewestRecordingFile(directory, 0, new Set([ignoredPath])),
      );
      expect(
        findNewestRecordingFile(directory, Date.now() + 10_000),
      ).toBeNull();
      expect(collectRecordingFilePaths(directory)).toEqual(
        new Set([ignoredPath, oldPath, newestPath]),
      );
      expect(collectRecordingFilePaths(join(directory, "missing"))).toEqual(
        new Set(),
      );
      expect(findNewestRecordingFile(ignoredPath)).toBeNull();
      expect(collectRecordingFilePaths(ignoredPath)).toEqual(new Set());
      expect(findNewestRecordingFile("")).toBeNull();
      expect(collectRecordingFilePaths("")).toEqual(new Set());
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("ignores recording candidates whose file metadata cannot be read", async () => {
    vi.resetModules();
    vi.doMock("node:fs", async (importOriginal) => {
      const actual = await importOriginal<typeof import("node:fs")>();

      return {
        ...actual,
        readdirSync: () => [
          {
            isDirectory: () => false,
            name: "2026-06-12_10-30-00.mp4",
          },
        ],
        statSync: () => {
          throw new Error("stat failed");
        },
      };
    });

    try {
      const { findNewestRecordingFile: findWithFailingStat } = await import(
        "../ManagedRecorder.utils"
      );

      expect(findWithFailingStat("recordings")).toBeNull();
    } finally {
      vi.doUnmock("node:fs");
      vi.resetModules();
    }
  });

  it("uses OBS window capture for Path of Exile windows", () => {
    expect(
      resolveManagedCaptureSourceType(
        {
          kind: "window",
          id: "window:1234:0",
          label: "Path of Exile 2",
        },
        "win32",
      ),
    ).toBe("window_capture");
  });

  it("uses the PipeWire portal for Linux windows and displays", () => {
    for (const kind of ["window", "display", "portal"] as const) {
      expect(
        resolveManagedCaptureSourceType(
          { kind, id: "portal:desktop", label: "Capture" },
          "linux",
        ),
      ).toBe("pipewire-screen-capture-source");
    }
  });

  it("matches normalized PoE1 capture targets to the real OBS window title", () => {
    expect(
      selectWindow(
        [
          {
            name: "window",
            items: [
              {
                name: "[PathOfExileSteam.exe]: Path of Exile 2",
                value: "Path of Exile 2:POEWindowClass:PathOfExileSteam.exe",
              },
              {
                name: "[PathOfExileSteam.exe]: Path of Exile",
                value: "Path of Exile:POEWindowClass:PathOfExileSteam.exe",
              },
            ],
          },
        ],
        {
          kind: "window",
          id: "window:1234:0",
          label: "Path of Exile 1",
        },
      ),
    ).toMatchObject({
      value: "Path of Exile:POEWindowClass:PathOfExileSteam.exe",
    });
  });

  it("parses Electron screen capture source indexes", () => {
    expect(parseScreenCaptureSourceIndex("screen:0:0")).toBe(0);
    expect(parseScreenCaptureSourceIndex("screen:2:1")).toBe(2);
    expect(parseScreenCaptureSourceIndex("window:123:0")).toBeNull();
  });

  it("parses and formats explicit recording resolutions", () => {
    expect(parseRecordingResolution("2560x1440")).toEqual({
      width: 2560,
      height: 1440,
    });
    expect(parseRecordingResolution("native")).toBeNull();
    expect(formatRecordingResolution({ width: 3440, height: 1440 })).toBe(
      "3440x1440",
    );
    expect(parseRecordingResolution("1920")).toBeNull();
    expect(parseRecordingResolution("0x1080")).toBeNull();
  });

  it("prefers the native display resolution over the cached source size", () => {
    expect(
      resolveManagedRecordingResolution(
        "native",
        { width: 1920, height: 1080 },
        { width: 1280, height: 720 },
        { width: 800, height: 600 },
      ),
    ).toEqual({ width: 1920, height: 1080 });
  });

  it("uses the cached source size only when native display size is unavailable", () => {
    expect(
      resolveManagedRecordingResolution(
        "native",
        null,
        { width: 2560, height: 1440 },
        { width: 1920, height: 1080 },
      ),
    ).toEqual({ width: 2560, height: 1440 });
  });

  it("falls back to the default resolution when no requested size can be resolved", () => {
    expect(
      resolveManagedRecordingResolution("native", null, null, {
        width: 800,
        height: 600,
      }),
    ).toEqual({ width: 800, height: 600 });
  });

  it("keeps explicit recording resolution above native display size", () => {
    expect(
      resolveManagedRecordingResolution(
        "1280x720",
        { width: 1920, height: 1080 },
        { width: 2560, height: 1440 },
        { width: 800, height: 600 },
      ),
    ).toEqual({ width: 1280, height: 720 });
  });

  it("uses a bounded wait for replay conversion finalization", () => {
    expect(
      resolveReplaySaveWaitMs({
        requestedSeconds: 10,
        outputResolution: { width: 1920, height: 1080 },
        fps: 30,
      }),
    ).toBe(30_000);
    expect(
      resolveReplaySaveWaitMs({
        requestedSeconds: 10,
        outputResolution: null,
        fps: 30,
      }),
    ).toBe(30_000);
  });

  it("scales replay conversion wait for large high-fps captures", () => {
    expect(
      resolveReplaySaveWaitMs({
        requestedSeconds: 60,
        outputResolution: { width: 3840, height: 2160 },
        fps: 60,
      }),
    ).toBe(90_000);
  });

  it("uses CRF quality control for the software x264 encoder", () => {
    expect(resolveManagedVideoEncoder("obs_x264", [])).toBe("obs_x264");
    expect(resolveManagedVideoEncoderSettings("obs_x264", "high")).toEqual({
      keyint_sec: 1,
      rate_control: "CRF",
      crf: 26,
    });
  });

  it("prefers texture-based NVIDIA H.264 for hardware H.264 recording", () => {
    expect(
      resolveManagedVideoEncoder("hardware_h264", [
        "obs_x264",
        "obs_nvenc_h264_soft",
        "obs_nvenc_h264_tex",
      ]),
    ).toBe("obs_nvenc_h264_tex");
  });

  it("resolves hardware codec choices to AMD AMF encoders", () => {
    expect(
      resolveManagedVideoEncoder("hardware_h265", [
        "obs_x264",
        "h265_texture_amf",
      ]),
    ).toBe("h265_texture_amf");
    expect(
      resolveManagedVideoEncoder("hardware_av1", [
        "obs_x264",
        "av1_texture_amf",
      ]),
    ).toBe("av1_texture_amf");
  });

  it("falls back to hardware H.264 then software x264", () => {
    expect(
      resolveManagedVideoEncoder("hardware_av1", ["obs_x264", "obs_qsv11_v2"]),
    ).toBe("obs_qsv11_v2");
    expect(resolveManagedVideoEncoder("hardware_h264", ["obs_x264"])).toBe(
      "obs_x264",
    );
  });

  it.each([
    ["hardware_h264", "ffmpeg_vaapi_tex", "ffmpeg_vaapi"],
    ["hardware_h265", "hevc_ffmpeg_vaapi_tex", "hevc_ffmpeg_vaapi"],
    ["hardware_av1", "av1_ffmpeg_vaapi_tex", "av1_ffmpeg_vaapi"],
  ] as const)(
    "uses Linux VAAPI for %s without changing Windows selection",
    (choice, texture, copy) => {
      expect(
        resolveManagedVideoEncoder(
          choice,
          [copy, texture, "obs_x264"],
          "linux",
        ),
      ).toBe(texture);
      expect(
        resolveManagedVideoEncoder(choice, [copy, "obs_x264"], "linux"),
      ).toBe(copy);
      expect(
        resolveManagedVideoEncoder(
          choice,
          [copy, texture, "obs_x264"],
          "win32",
        ),
      ).toBe("obs_x264");
    },
  );

  it("preserves existing encoder preferences and Linux fallback behavior", () => {
    expect(
      resolveManagedVideoEncoder(
        "hardware_h264",
        ["ffmpeg_vaapi_tex", "obs_nvenc_h264_tex"],
        "linux",
      ),
    ).toBe("obs_nvenc_h264_tex");
    expect(
      resolveManagedVideoEncoder(
        "hardware_h265",
        ["ffmpeg_vaapi_tex", "obs_x264"],
        "linux",
      ),
    ).toBe("ffmpeg_vaapi_tex");
    expect(
      resolveManagedVideoEncoder("hardware_av1", ["obs_x264"], "linux"),
    ).toBe("obs_x264");
    expect(
      resolveManagedVideoEncoder(
        "obs_x264",
        ["ffmpeg_vaapi_tex", "obs_x264"],
        "linux",
      ),
    ).toBe("obs_x264");
  });

  it.each([
    ["ffmpeg_vaapi_tex", 26],
    ["ffmpeg_vaapi", 26],
    ["hevc_ffmpeg_vaapi_tex", 26],
    ["hevc_ffmpeg_vaapi", 26],
    ["av1_ffmpeg_vaapi_tex", 24],
    ["av1_ffmpeg_vaapi", 24],
  ] as const)("passes VAAPI's QP setting to %s", (encoder, qp) => {
    expect(resolveManagedVideoEncoderSettings(encoder, "high")).toEqual({
      keyint_sec: 1,
      rate_control: "CQP",
      qp,
    });
  });

  it("estimates storage for the selected planning configuration", () => {
    const configuration = {
      encoder: "hardware_h265" as const,
      fps: 60 as const,
      key: "planner",
      quality: "moderate" as const,
    };
    const estimate = createManagedRecordingStorageEstimate(configuration);

    expect(estimate).toMatchObject({
      fps: 60,
      key: "planner",
      quality: "moderate",
      requestedEncoder: "hardware_h265",
    });
    expect(estimate.rows).toHaveLength(5);
    expect(
      estimate.rows[0]?.estimates.map((item) => item.durationMinutes),
    ).toEqual(
      managedRecordingStorageEstimateDurations.map(
        (duration) => duration.minutes,
      ),
    );
    expect(estimate.rows[0]?.estimates[0]?.estimatedBytes).toBeGreaterThan(0);
  });

  it("limits template estimates to the requested resolution and duration", () => {
    const estimate = createManagedRecordingStorageEstimate({
      durationMinutes: 60,
      encoder: "hardware_h264",
      fps: 60,
      key: "template",
      quality: "moderate",
      resolution: "1920x1080",
    });

    expect(estimate.rows).toEqual([
      expect.objectContaining({
        estimates: [
          {
            durationMinutes: 60,
            estimatedBytes: 5_486_400_000,
          },
        ],
        resolution: "1920x1080",
      }),
    ]);
  });

  it("keeps the planning model anchored and monotonic", () => {
    const createEstimate = (
      encoder: "hardware_av1" | "hardware_h264" | "hardware_h265",
      fps: 30 | 60,
      quality: "low" | "moderate" | "ultra",
    ) =>
      createManagedRecordingStorageEstimate({
        encoder,
        fps,
        key: "calibration",
        quality,
      });
    const findOneHour1080pEstimate = (
      estimate: ReturnType<typeof createEstimate>,
    ) =>
      estimate.rows
        .find((row) => row.resolution === "1920x1080")
        ?.estimates.find((duration) => duration.durationMinutes === 60)
        ?.estimatedBytes ?? 0;
    const h264 = createEstimate("hardware_h264", 60, "moderate");
    const h265 = createEstimate("hardware_h265", 60, "moderate");
    const av1 = createEstimate("hardware_av1", 60, "moderate");

    expect(
      h264.rows
        .find((row) => row.resolution === "1920x1080")
        ?.estimates.find((duration) => duration.durationMinutes === 60),
    ).toEqual({
      durationMinutes: 60,
      estimatedBytes: 5_486_400_000,
    });
    expect(findOneHour1080pEstimate(av1)).toBeLessThan(
      findOneHour1080pEstimate(h265),
    );
    expect(findOneHour1080pEstimate(h265)).toBeLessThan(
      findOneHour1080pEstimate(h264),
    );
    expect(
      findOneHour1080pEstimate(createEstimate("hardware_h264", 30, "moderate")),
    ).toBeLessThan(findOneHour1080pEstimate(h264));
    expect(
      findOneHour1080pEstimate(createEstimate("hardware_h264", 60, "low")),
    ).toBeLessThan(
      findOneHour1080pEstimate(createEstimate("hardware_h264", 60, "ultra")),
    );
  });

  it("keeps legacy auto on the hardware H.264 path", () => {
    expect(
      resolveManagedVideoEncoder("auto", ["obs_x264", "h264_texture_amf"]),
    ).toBe("h264_texture_amf");
  });

  it("uses throughput-first CQP settings for NVIDIA hardware encoders", () => {
    expect(
      resolveManagedVideoEncoderSettings("obs_nvenc_h264_tex", "moderate"),
    ).toEqual({
      keyint_sec: 1,
      rate_control: "CQP",
      cqp: 30,
      adaptive_quantization: false,
      lookahead: false,
      multipass: "disabled",
      preset: "p1",
    });
  });

  it("does not apply NVIDIA performance controls to other hardware encoders", () => {
    expect(
      resolveManagedVideoEncoderSettings("h264_texture_amf", "moderate"),
    ).toEqual({
      keyint_sec: 1,
      rate_control: "CQP",
      cqp: 30,
    });
  });

  it("uses lower CQP values for AV1 encoders", () => {
    expect(
      resolveManagedVideoEncoderSettings("obs_nvenc_av1_tex", "high"),
    ).toEqual({
      keyint_sec: 1,
      rate_control: "CQP",
      cqp: 24,
      adaptive_quantization: false,
      lookahead: false,
      multipass: "disabled",
      preset: "p1",
    });
    expect(
      resolveManagedVideoEncoderSettings("obs_nvenc_av1_tex", "ultra"),
    ).toEqual({
      keyint_sec: 1,
      rate_control: "CQP",
      cqp: 20,
      adaptive_quantization: false,
      lookahead: false,
      multipass: "disabled",
      preset: "p1",
    });
    expect(
      resolveManagedVideoEncoderSettings("obs_nvenc_av1_tex", "moderate"),
    ).toEqual({
      keyint_sec: 1,
      rate_control: "CQP",
      cqp: 28,
      adaptive_quantization: false,
      lookahead: false,
      multipass: "disabled",
      preset: "p1",
    });
    expect(
      resolveManagedVideoEncoderSettings("obs_nvenc_av1_tex", "low"),
    ).toEqual({
      keyint_sec: 1,
      rate_control: "CQP",
      cqp: 32,
      adaptive_quantization: false,
      lookahead: false,
      multipass: "disabled",
      preset: "p1",
    });
    expect(
      resolveManagedVideoEncoderSettings("obs_nvenc_h264_tex", "ultra"),
    ).toEqual({
      keyint_sec: 1,
      rate_control: "CQP",
      cqp: 22,
      adaptive_quantization: false,
      lookahead: false,
      multipass: "disabled",
      preset: "p1",
    });
    expect(
      resolveManagedVideoEncoderSettings("obs_nvenc_h264_tex", "low"),
    ).toEqual({
      keyint_sec: 1,
      rate_control: "CQP",
      cqp: 34,
      adaptive_quantization: false,
      lookahead: false,
      multipass: "disabled",
      preset: "p1",
    });
  });

  it("fits a 2K source into a 1080p canvas without cropping", () => {
    expect(
      createFittedSceneItemPosition(
        { width: 2560, height: 1440 },
        { width: 1920, height: 1080 },
      ),
    ).toEqual({
      x: 0,
      y: 0,
      scaleX: 0.75,
      scaleY: 0.75,
      cropLeft: 0,
      cropRight: 0,
      cropTop: 0,
      cropBottom: 0,
    });
  });

  it("selects WGC when OBS exposes a Windows 10 capture method", () => {
    expect(
      selectWgcCaptureMethod([
        {
          name: "method",
          items: [
            { name: "Automatic", value: 0 },
            { name: "DXGI Desktop Duplication", value: 1 },
            { name: "Windows 10 (1903 and up)", value: 2 },
          ],
        },
      ]),
    ).toBe(2);
  });

  it("falls back to Automatic when WGC is unavailable, preserving a zero value", () => {
    expect(
      selectWgcCaptureMethod([
        {
          name: "method",
          items: [
            { name: "Windows 10 (1903 and up)", value: 2, disabled: true },
            { name: "DXGI Desktop Duplication", value: 1 },
            { name: "Automatic", value: 0 },
          ],
        },
      ]),
    ).toBe(0);
  });

  it("returns null when neither WGC nor Automatic is available", () => {
    expect(
      selectWgcCaptureMethod([
        {
          name: "method",
          items: [{ name: "DXGI Desktop Duplication", value: 1 }],
        },
      ]),
    ).toBeNull();
  });

  it("selects enabled OBS audio device property items", () => {
    expect(
      selectAudioDevices([
        {
          name: "device_id",
          items: [
            { name: "Default", value: "default" },
            { name: "Microphone", value: "{mic-guid}" },
            { name: "   ", value: "{unnamed-guid}" },
            { disabled: true, name: "Offline", value: "{offline-guid}" },
            { name: "Empty", value: "" },
          ],
        },
      ]),
    ).toEqual([
      { id: "default", label: "Default" },
      { id: "{mic-guid}", label: "Microphone" },
      { id: "{unnamed-guid}", label: "{unnamed-guid}" },
    ]);
    expect(selectAudioDevices([])).toEqual([]);
  });

  it("matches OBS window items by the preview source label", () => {
    expect(
      selectWindow(
        [
          {
            name: "window",
            items: [
              {
                name: "[PathOfExileSteam.exe]: Path of Exile 2",
                value: "Path of Exile 2:POEWindowClass:PathOfExileSteam.exe",
              },
            ],
          },
        ],
        {
          kind: "window",
          id: "window:1234:0",
          label: "Path of Exile 2",
        },
      )?.value,
    ).toBe("Path of Exile 2:POEWindowClass:PathOfExileSteam.exe");
    expect(
      selectWindow([], {
        kind: "window",
        id: "window:missing:0",
        label: "Missing",
      }),
    ).toBeNull();
    expect(
      selectWindow(
        [
          {
            name: "window",
            items: [
              {
                name: "[notepad.exe]: Notes",
                value: "Notes:Notepad:notepad.exe",
              },
            ],
          },
        ],
        {
          kind: "window",
          id: "window:poe:0",
          label: "Path of Exile 2",
        },
      ),
    ).toBeNull();
  });

  it("selects the primary display when a screen target cannot be matched", () => {
    expect(
      selectDisplayMonitor(
        [
          {
            name: "monitor_id",
            items: [
              {
                name: "[Select a display to capture]",
                value: "DUMMY",
                disabled: true,
              },
              { name: "Side Monitor", value: "side-display" },
              {
                name: "Main Display (Primary Monitor)",
                value: "primary-display",
              },
            ],
          },
        ],
        {
          kind: "display",
          id: "screen:unknown:0",
          label: "Entire Screen",
        },
      )?.value,
    ).toBe("primary-display");
  });
});
