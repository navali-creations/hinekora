import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

import {
  type MediaRenderQueueOptions,
  mediaRenderQueue,
} from "~/main/modules/media-render/MediaRender.queue";
import {
  createSafePathLogFields,
  logInfo,
  logWarn,
} from "~/main/utils/app-log";
import { isAsarVirtualPath } from "~/main/utils/asar-path";
import { safeErrorMessage } from "~/main/utils/ipc-validation";
import {
  getNoobsExecutablePath,
  getNoobsPackageName,
} from "~/main/utils/noobs-runtime";
import { isWindowsOS } from "~/main/utils/platform";

import type { EditorExportResolution } from "./Editor.dto";
import {
  calculateEditorExportDuration,
  createEditorExportFilterScript,
  type EditorExportRenderSegment,
  type EditorExportSegment,
} from "./Editor.export";
import { EditorTemporaryFileCleanupError } from "./Editor.files";

const editorExportFfmpegInactivityTimeoutMs = 30 * 60 * 1_000;
const editorExportFfmpegMinimumAbsoluteTimeoutMs = 60 * 60 * 1_000;
const editorExportFfmpegAbsoluteTimeoutMultiplier = 10;
const editorExportFfprobeTimeoutMs = 15_000;
const maxEditorFfmpegStderrBytes = 64 * 1024;
const editorAudioProbeConcurrency = 4;
const editorLogScope = "editor";
const currentDir = __dirname;

interface EditorFfmpegRenderInput {
  muteAudio?: boolean;
  onProgress?: (progress: number) => void;
  outputPath: string;
  queueOptions?: MediaRenderQueueOptions;
  resolution: EditorExportResolution;
  segments: EditorExportSegment[];
  signal?: AbortSignal;
}

async function renderEditorExportWithFfmpeg(
  input: EditorFfmpegRenderInput,
): Promise<void> {
  const queueOptions = input.signal
    ? { ...input.queueOptions, signal: input.signal }
    : (input.queueOptions ?? {});

  return mediaRenderQueue.enqueue(
    () => renderEditorExportWithFfmpegQueued(input),
    queueOptions,
  );
}

async function renderEditorExportWithFfmpegQueued(
  input: EditorFfmpegRenderInput,
): Promise<void> {
  input.signal?.throwIfAborted();
  const ffmpegPath = resolveEditorFfmpegPath();
  logEditorBinaryResolution("ffmpeg", ffmpegPath);
  /* v8 ignore next -- Depends on packaged binary availability, not business logic. */
  if (!ffmpegPath) {
    throw new Error("Bundled ffmpeg is not available");
  }
  const ffprobePath = resolveEditorFfprobePath();
  logEditorBinaryResolution("ffprobe", ffprobePath);
  /* v8 ignore next -- Depends on packaged binary availability, not business logic. */
  if (!ffprobePath) {
    logWarn(editorLogScope, "Bundled ffprobe is not available", {
      binary: "ffprobe",
    });
  }

  const renderSegments = await createRenderSegments(
    input.segments,
    input.muteAudio ? null : ffprobePath,
    input.signal,
  );
  input.signal?.throwIfAborted();
  const filterScriptPath = await createExportFilterScript(
    input.resolution,
    renderSegments,
    input.outputPath,
    input.muteAudio,
  );
  logInfo(editorLogScope, "Editor ffmpeg render prepared", {
    audioClipSegmentCount: renderSegments.filter(
      (segment) => segment.kind === "clip" && segment.hasAudio,
    ).length,
    clipSegmentCount: renderSegments.filter(
      (segment) => segment.kind === "clip",
    ).length,
    gapSegmentCount: renderSegments.filter((segment) => segment.kind === "gap")
      .length,
    resolution: input.resolution,
    segmentCount: renderSegments.length,
    ...createSafePathLogFields(filterScriptPath, "filterScript"),
    ...createSafePathLogFields(input.outputPath, "export"),
  });

  const ffmpegDependencies: {
    onProgress?: (progress: number) => void;
    progressDurationSeconds: number;
    signal?: AbortSignal;
  } = {
    progressDurationSeconds: calculateEditorExportDuration(input.segments),
  };
  if (input.onProgress) {
    ffmpegDependencies.onProgress = input.onProgress;
  }
  if (input.signal) {
    ffmpegDependencies.signal = input.signal;
  }

  let renderFailure: { error: unknown } | null = null;
  try {
    logInfo(editorLogScope, "Editor ffmpeg render started", {
      inputCount: renderSegments.filter((segment) => segment.kind === "clip")
        .length,
      resolution: input.resolution,
      ...createSafePathLogFields(ffmpegPath, "ffmpeg"),
      ...createSafePathLogFields(input.outputPath, "export"),
    });
    await runEditorFfmpeg(
      ffmpegPath,
      [
        "-hide_banner",
        "-y",
        "-fflags",
        "+genpts",
        ...renderSegments.flatMap((segment) =>
          segment.kind === "clip"
            ? [
                "-ss",
                formatFfmpegSeconds(segment.inSeconds),
                "-t",
                formatFfmpegSeconds(segment.sourceDurationSeconds),
                "-i",
                segment.source.path,
              ]
            : [],
        ),
        isWindowsOS() ? "-filter_complex_script" : "-/filter_complex",
        filterScriptPath,
        "-map",
        "[outv]",
        "-map",
        "[outa]",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        input.resolution === "720p" ? "23" : "21",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        ...(isWindowsOS()
          ? []
          : [
              "-t",
              formatFfmpegSeconds(
                calculateEditorExportDuration(input.segments),
              ),
            ]),
        "-movflags",
        "+faststart",
        input.outputPath,
      ],
      ffmpegDependencies,
    );
    logInfo(editorLogScope, "Editor ffmpeg render completed", {
      resolution: input.resolution,
      ...createSafePathLogFields(input.outputPath, "export"),
    });
  } catch (error) {
    renderFailure = { error };
  }

  let filterCleanupFailure: unknown = null;
  try {
    await rm(filterScriptPath, { force: true });
  } catch (error) {
    filterCleanupFailure = error;
    logWarn(editorLogScope, "Temporary FFmpeg cleanup deferred", {
      error: safeErrorMessage(error),
      ...createSafePathLogFields(filterScriptPath, "filterScript"),
    });
  }
  if (renderFailure && filterCleanupFailure) {
    throw new EditorTemporaryFileCleanupError(
      "Temporary FFmpeg files could not be removed",
    );
  }
  if (renderFailure) {
    throw renderFailure.error;
  }
}

function resolveEditorFfmpegPath(): string | null {
  return resolveNoobsBinaryPath("ffmpeg");
}

function resolveEditorFfprobePath(): string | null {
  return resolveNoobsBinaryPath("ffprobe");
}

function runEditorFfmpeg(
  ffmpegPath: string,
  args: string[],
  dependencies: {
    onProgress?: (progress: number) => void;
    progressDurationSeconds?: number;
    signal?: AbortSignal;
    spawnProcess?: typeof spawn;
    absoluteTimeoutMs?: number;
    timeoutMs?: number;
  } = {},
): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    if (dependencies.signal?.aborted) {
      reject(resolveAbortReason(dependencies.signal));
      return;
    }

    const spawnProcess = dependencies.spawnProcess ?? spawn;
    const child = spawnProcess(ffmpegPath, args, {
      windowsHide: true,
    });
    let stderrTail: Buffer = Buffer.alloc(0);
    const progressInput: {
      durationSeconds?: number;
      onProgress?: (progress: number) => void;
    } = {};
    if (dependencies.progressDurationSeconds !== undefined) {
      progressInput.durationSeconds = dependencies.progressDurationSeconds;
    }
    if (dependencies.onProgress) {
      progressInput.onProgress = dependencies.onProgress;
    }
    const reportProgress = createFfmpegProgressReporter(progressInput);
    let didTimeout = false;
    let didAbort = false;
    let isSettled = false;
    const inactivityTimeoutMs =
      dependencies.timeoutMs ?? editorExportFfmpegInactivityTimeoutMs;
    const absoluteTimeoutMs =
      dependencies.absoluteTimeoutMs ??
      Math.max(
        editorExportFfmpegMinimumAbsoluteTimeoutMs,
        (dependencies.progressDurationSeconds ?? 0) *
          1_000 *
          editorExportFfmpegAbsoluteTimeoutMultiplier,
      );
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const absoluteTimeoutId = setTimeout(() => {
      didTimeout = true;
      child.kill("SIGKILL");
    }, absoluteTimeoutMs);
    const resetInactivityTimeout = () => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      timeoutId = setTimeout(() => {
        didTimeout = true;
        child.kill("SIGKILL");
      }, inactivityTimeoutMs);
    };
    resetInactivityTimeout();

    const settle = (work: () => void) => {
      /* v8 ignore next -- Duplicate child-process events after settlement are defensive. */
      if (isSettled) {
        return;
      }

      isSettled = true;
      clearTimeout(timeoutId);
      clearTimeout(absoluteTimeoutId);
      dependencies.signal?.removeEventListener("abort", handleAbort);
      work();
    };

    const handleAbort = () => {
      didAbort = true;
      child.kill("SIGKILL");
    };
    dependencies.signal?.addEventListener("abort", handleAbort, { once: true });

    /* v8 ignore start -- Electron fork coverage does not attribute EventEmitter data callbacks reliably. */
    child.stderr.on("data", (chunk: Buffer) => {
      stderrTail = appendBoundedStderr(stderrTail, chunk);
      if (reportProgress(chunk)) {
        resetInactivityTimeout();
      }
    });
    /* v8 ignore stop */
    child.on("error", (error) => {
      settle(() =>
        reject(
          didAbort && dependencies.signal
            ? resolveAbortReason(dependencies.signal)
            : error,
        ),
      );
    });
    child.on("close", (code) => {
      if (didAbort && dependencies.signal) {
        settle(() => reject(resolveAbortReason(dependencies.signal!)));
        return;
      }
      if (didTimeout) {
        settle(() => reject(new Error("ffmpeg export timed out")));
        return;
      }

      if (code === 0) {
        dependencies.onProgress?.(1);
        settle(resolvePromise);
        return;
      }

      const stderr = stderrTail.toString("utf8").slice(-1_500).trim();
      settle(() =>
        reject(
          new Error(
            stderr
              ? `ffmpeg export failed: ${stderr}`
              : `ffmpeg export failed with code ${code ?? "unknown"}`,
          ),
        ),
      );
    });
  });
}

function appendBoundedStderr(current: Buffer, chunk: Buffer): Buffer {
  if (chunk.length >= maxEditorFfmpegStderrBytes) {
    return chunk.subarray(chunk.length - maxEditorFfmpegStderrBytes);
  }
  const overflowBytes =
    current.length + chunk.length - maxEditorFfmpegStderrBytes;
  return Buffer.concat([
    overflowBytes > 0 ? current.subarray(overflowBytes) : current,
    chunk,
  ]);
}

function createFfmpegProgressReporter(input: {
  durationSeconds?: number;
  onProgress?: (progress: number) => void;
}): (chunk: Buffer) => boolean {
  let progressBuffer = "";
  let lastProgressSeconds = -1;
  const durationSeconds = input.durationSeconds;
  if (!durationSeconds || durationSeconds <= 0) {
    return () => false;
  }

  return (chunk: Buffer) => {
    progressBuffer = `${progressBuffer}${chunk.toString("utf8")}`.slice(-2_000);
    const progressSeconds = parseFfmpegProgressSeconds(progressBuffer);
    if (progressSeconds === null || progressSeconds <= lastProgressSeconds) {
      return false;
    }
    lastProgressSeconds = progressSeconds;

    const progress = Math.min(
      Math.max(progressSeconds / durationSeconds, 0),
      0.98,
    );
    input.onProgress?.(progress);

    return true;
  };
}

function parseFfmpegProgressSeconds(output: string): number | null {
  const matches = Array.from(
    output.matchAll(/time=(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/g),
  );
  const match = matches.at(-1);
  if (!match) {
    return null;
  }

  const [, hours, minutes, seconds] = match;
  const parsedHours = Number(hours);
  const parsedMinutes = Number(minutes);
  const parsedSeconds = Number(seconds);
  return parsedHours * 3_600 + parsedMinutes * 60 + parsedSeconds;
}

async function createExportFilterScript(
  resolution: EditorExportResolution,
  segments: EditorExportRenderSegment[],
  outputPath: string,
  muteAudio = false,
): Promise<string> {
  const scriptPath = join(
    dirname(outputPath),
    `.hinekora-export-filter-${randomUUID()}.txt`,
  );

  await writeFile(
    scriptPath,
    createEditorExportFilterScript({
      muteAudio,
      resolution,
      segments,
    }),
    "utf8",
  );

  return scriptPath;
}

async function createRenderSegments(
  segments: EditorExportSegment[],
  ffprobePath: string | null,
  signal?: AbortSignal,
): Promise<EditorExportRenderSegment[]> {
  let inputIndex = 0;
  const audioStreamsByPath = ffprobePath
    ? await resolveAudioStreamsByPath({
        ffprobePath,
        paths: collectClipSourcePaths(segments),
        ...(signal ? { signal } : {}),
      })
    : new Map<string, boolean>();
  const renderSegments: EditorExportRenderSegment[] = [];

  for (const segment of segments) {
    if (segment.kind === "gap") {
      renderSegments.push(segment);
      continue;
    }

    const hasAudio = audioStreamsByPath.get(segment.source.path) ?? false;

    renderSegments.push({
      ...segment,
      hasAudio,
      inputIndex,
    });
    inputIndex += 1;
  }

  return renderSegments;
}

function collectClipSourcePaths(segments: EditorExportSegment[]): string[] {
  return Array.from(
    new Set(
      segments.flatMap((segment) =>
        segment.kind === "clip" ? [segment.source.path] : [],
      ),
    ),
  );
}

async function resolveAudioStreamsByPath(input: {
  concurrency?: number;
  ffprobePath: string;
  paths: string[];
  probe?: typeof probeEditorAudioStream;
  signal?: AbortSignal;
}): Promise<Map<string, boolean>> {
  const uniquePaths = Array.from(new Set(input.paths));
  if (uniquePaths.length === 0) {
    return new Map();
  }

  const probe = input.probe ?? probeEditorAudioStream;
  const results = new Map<string, boolean>();
  const workerCount = Math.min(
    Math.max(1, Math.floor(input.concurrency ?? editorAudioProbeConcurrency)),
    uniquePaths.length,
  );
  logInfo(editorLogScope, "Audio stream probe batch started", {
    sourceCount: uniquePaths.length,
    workerCount,
    ...createSafePathLogFields(input.ffprobePath, "ffprobe"),
  });
  let nextIndex = 0;

  const probeNextPath = async () => {
    while (nextIndex < uniquePaths.length) {
      input.signal?.throwIfAborted();
      const path = uniquePaths[nextIndex]!;
      nextIndex += 1;
      results.set(
        path,
        await probe({
          ffprobePath: input.ffprobePath,
          path,
          ...(input.signal ? { signal: input.signal } : {}),
        }),
      );
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => probeNextPath()));

  logInfo(editorLogScope, "Audio stream probe batch completed", {
    audioSourceCount: Array.from(results.values()).filter(Boolean).length,
    sourceCount: uniquePaths.length,
  });

  return new Map(uniquePaths.map((path) => [path, results.get(path)!]));
}

function probeEditorAudioStream(input: {
  ffprobePath: string;
  path: string;
  spawnProcess?: typeof spawn;
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<boolean> {
  return new Promise((resolvePromise) => {
    if (input.signal?.aborted) {
      resolvePromise(false);
      return;
    }

    const spawnProcess = input.spawnProcess ?? spawn;
    const child = spawnProcess(
      input.ffprobePath,
      [
        "-v",
        "error",
        "-select_streams",
        "a:0",
        "-show_entries",
        "stream=index",
        "-of",
        "csv=p=0",
        input.path,
      ],
      { windowsHide: true },
    );
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let isSettled = false;
    const timeoutId = setTimeout(() => {
      child.kill("SIGKILL");
      logWarn(editorLogScope, "Audio stream probe timed out", {
        ...createSafePathLogFields(input.ffprobePath, "ffprobe"),
        ...createSafePathLogFields(input.path, "source"),
      });
      settle(false);
    }, input.timeoutMs ?? editorExportFfprobeTimeoutMs);

    const settle = (hasAudio: boolean) => {
      /* v8 ignore next -- Duplicate child-process events after settlement are defensive. */
      if (isSettled) {
        return;
      }

      isSettled = true;
      clearTimeout(timeoutId);
      input.signal?.removeEventListener("abort", handleAbort);
      resolvePromise(hasAudio);
    };
    const handleAbort = () => {
      child.kill("SIGKILL");
      settle(false);
    };
    input.signal?.addEventListener("abort", handleAbort, { once: true });

    /* v8 ignore start -- Electron fork coverage does not attribute EventEmitter data callbacks reliably. */
    child.stdout.on("data", (chunk: Buffer) => {
      stdoutChunks.push(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderrChunks.push(chunk);
    });
    /* v8 ignore stop */
    child.on("error", (error) => {
      /* v8 ignore next -- Duplicate events after timeout/error are defensive child-process handling. */
      if (isSettled) {
        return;
      }

      logWarn(editorLogScope, "Audio stream probe failed", {
        error: safeErrorMessage(error),
        ...createSafePathLogFields(input.ffprobePath, "ffprobe"),
        ...createSafePathLogFields(input.path, "source"),
      });
      settle(false);
    });
    child.on("close", (code) => {
      /* v8 ignore next -- Duplicate close after timeout/error is defensive child-process handling. */
      if (isSettled) {
        return;
      }

      if (code === 0) {
        const hasAudio =
          Buffer.concat(stdoutChunks).toString("utf8").trim().length > 0;
        logInfo(editorLogScope, "Audio stream probe completed", {
          hasAudio,
          ...createSafePathLogFields(input.path, "source"),
        });
        settle(hasAudio);
        return;
      }

      logWarn(editorLogScope, "Audio stream probe failed", {
        exitCode: code ?? "unknown",
        error: Buffer.concat(stderrChunks).toString("utf8").slice(-500).trim(),
        ...createSafePathLogFields(input.ffprobePath, "ffprobe"),
        ...createSafePathLogFields(input.path, "source"),
      });
      settle(false);
    });
  });
}

function resolveAbortReason(signal: AbortSignal): Error {
  return signal.reason instanceof Error
    ? signal.reason
    : new DOMException("Editor export cancelled", "AbortError");
}

function resolveNoobsBinaryPath(
  binaryName: "ffmpeg" | "ffprobe",
): string | null {
  const executableName = isWindowsOS() ? `${binaryName}.exe` : binaryName;
  const configured = process.env.HINEKORA_FFMPEG_PATH?.trim();
  const configuredPath = configured ? resolve(configured) : null;
  const configuredBinary = configuredPath
    ? binaryName === "ffmpeg"
      ? configuredPath
      : resolve(dirname(configuredPath), executableName)
    : null;
  if (
    configuredBinary &&
    !isAsarVirtualPath(configuredBinary) &&
    existsSync(configuredBinary)
  ) {
    return configuredBinary;
  }
  if (process.platform !== "win32" && process.platform !== "linux") return null;

  /* v8 ignore start -- Bundled lookup branches depend on OS packaging paths. */
  const packageName = getNoobsPackageName();
  const resourcesPath =
    typeof process.resourcesPath === "string" ? process.resourcesPath : null;
  const packagedCandidates = [
    resourcesPath
      ? getNoobsExecutablePath(
          resolve(
            resourcesPath,
            "app.asar.unpacked",
            "node_modules",
            packageName,
            "dist",
          ),
          binaryName,
        )
      : null,
    resourcesPath
      ? getNoobsExecutablePath(
          resolve(resourcesPath, "node_modules", packageName, "dist"),
          binaryName,
        )
      : null,
  ];
  const candidates = [
    ...packagedCandidates,
    getNoobsExecutablePath(
      resolve(currentDir, "../../node_modules", packageName, "dist"),
      binaryName,
    ),
    getNoobsExecutablePath(
      resolve(process.cwd(), "node_modules", packageName, "dist"),
      binaryName,
    ),
  ].filter(
    (candidate): candidate is string =>
      candidate !== null && !isAsarVirtualPath(candidate),
  );

  return candidates.find((candidate) => existsSync(candidate)) ?? null;
  /* v8 ignore stop */
}

function formatFfmpegSeconds(seconds: number): string {
  /* v8 ignore next -- ffmpeg render segments are validated before formatting. */
  if (!Number.isFinite(seconds)) {
    return "0.000";
  }

  return Math.max(0, seconds).toFixed(3);
}

function logEditorBinaryResolution(
  binary: "ffmpeg" | "ffprobe",
  path: string | null,
): void {
  logInfo(editorLogScope, "Editor media binary lookup completed", {
    binary,
    found: path !== null,
    ...createSafePathLogFields(path, binary),
  });
}

export {
  createFfmpegProgressReporter,
  parseFfmpegProgressSeconds,
  probeEditorAudioStream,
  renderEditorExportWithFfmpeg,
  resolveAudioStreamsByPath,
  resolveEditorFfmpegPath,
  runEditorFfmpeg,
};
