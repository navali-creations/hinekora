import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";

import {
  getNoobsExecutablePath,
  getNoobsPackageName,
} from "~/main/utils/noobs-runtime";

const execFileAsync = promisify(execFile);
function bundledExecutable(name: string): string {
  return getNoobsExecutablePath(
    resolve("node_modules", getNoobsPackageName(), "dist"),
    name,
  );
}

interface FfmpegTestMediaMetadata {
  durationSeconds: number;
  sizeBytes: number;
  streams: Array<{
    codecName: string;
    codecType: string;
    height?: number;
    width?: number;
  }>;
}

async function createFfmpegTestSource(input: {
  durationSeconds: number;
  outputPath: string;
  size?: string;
  withAudio: boolean;
}) {
  const args = [
    "-hide_banner",
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    `testsrc=size=${input.size ?? "320x180"}:rate=30:duration=${input.durationSeconds}`,
  ];
  if (input.withAudio) {
    args.push(
      "-f",
      "lavfi",
      "-i",
      `sine=frequency=1000:sample_rate=48000:duration=${input.durationSeconds}`,
      "-shortest",
    );
  }
  args.push("-c:v", "libx264", "-pix_fmt", "yuv420p");
  if (input.withAudio) {
    args.push("-c:a", "aac");
  }
  args.push(input.outputPath);

  await execFileAsync(bundledExecutable("ffmpeg"), args);
}

async function decodeFfmpegTestMedia(input: {
  outputPath: string;
  withAudio: boolean;
}) {
  const maps = ["-map", "0:v:0"];
  if (input.withAudio) {
    maps.push("-map", "0:a:0");
  }

  const { stderr } = await execFileAsync(bundledExecutable("ffmpeg"), [
    "-v",
    "error",
    "-xerror",
    "-err_detect",
    "explode",
    "-i",
    input.outputPath,
    ...maps,
    "-f",
    "null",
    "-",
  ]);
  if (stderr.trim()) {
    throw new Error(`FFmpeg reported decode errors: ${stderr.trim()}`);
  }
}

async function probeFfmpegTestMedia(
  outputPath: string,
): Promise<FfmpegTestMediaMetadata> {
  const { stdout } = await execFileAsync(bundledExecutable("ffprobe"), [
    "-v",
    "error",
    "-show_entries",
    "format=duration,size:stream=codec_name,codec_type,width,height",
    "-of",
    "json",
    outputPath,
  ]);
  const metadata = JSON.parse(stdout) as {
    format: { duration: string; size: string };
    streams: Array<{
      codec_name: string;
      codec_type: string;
      height?: number;
      width?: number;
    }>;
  };

  return {
    durationSeconds: Number(metadata.format.duration),
    sizeBytes: Number(metadata.format.size),
    streams: metadata.streams.map((stream) => ({
      codecName: stream.codec_name,
      codecType: stream.codec_type,
      ...(stream.height === undefined ? {} : { height: stream.height }),
      ...(stream.width === undefined ? {} : { width: stream.width }),
    })),
  };
}

async function measureFfmpegTestAudioVolume(
  outputPath: string,
): Promise<number> {
  const { stderr } = await execFileAsync(bundledExecutable("ffmpeg"), [
    "-hide_banner",
    "-i",
    outputPath,
    "-vn",
    "-af",
    "volumedetect",
    "-f",
    "null",
    "-",
  ]);
  const meanVolume = /mean_volume:\s*(-?[\d.]+|-inf) dB/.exec(stderr)?.[1];
  if (meanVolume === undefined)
    throw new Error("Audio volume could not be measured");
  return meanVolume === "-inf" ? Number.NEGATIVE_INFINITY : Number(meanVolume);
}

export {
  createFfmpegTestSource,
  decodeFfmpegTestMedia,
  measureFfmpegTestAudioVolume,
  probeFfmpegTestMedia,
};
