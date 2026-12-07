// Run only in an isolated Xvfb session. This records generated pixels; it does
// not create a PipeWire source or request access to a user's desktop/audio.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import * as fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const require = createRequire(import.meta.url);
const noobs = require("noobs-linux");

if (process.platform !== "linux")
  throw new Error(
    "This smoke test requires Linux and an isolated Xvfb session.",
  );

async function main() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "noobs-smoke-"));
  const runtime = path.join(root, "dist");
  fs.cpSync(
    path.join(path.dirname(require.resolve("noobs-linux")), "dist"),
    runtime,
    { recursive: true },
  );
  // Both absent plugins and missing GPU drivers must remain optional.
  for (const plugin of ["obs-qsv11.so", "obs-nvenc.so"]) {
    fs.unlinkSync(path.join(runtime, "obs-plugins/linux", plugin));
  }
  const previousCwd = process.cwd();
  const previousRuntimeDir = process.env.XDG_RUNTIME_DIR;
  process.env.XDG_RUNTIME_DIR = root;
  const pipewire = spawn("pipewire", [], { stdio: "ignore" });
  let pipewireError;
  pipewire.on("error", (error) => {
    pipewireError = error;
  });
  let initialized = false;
  const signals = [];
  try {
    for (
      let attempt = 0;
      attempt < 100 &&
      !fs.existsSync(path.join(root, "pipewire-0")) &&
      !pipewireError;
      attempt++
    )
      await delay(50);
    if (pipewireError) throw pipewireError;
    assert.ok(
      fs.existsSync(path.join(root, "pipewire-0")),
      "isolated PipeWire server did not start",
    );
    process.chdir(root);
    noobs.Init(runtime, root, (signal) => signals.push(signal));
    initialized = true;
    noobs.SetBuffering(true, 5, 32);
    noobs.ResetVideoContext(30, 320, 180);
    noobs.SetRecordingCfg(root, "mp4");
    noobs.SetVideoEncoder("obs_x264", {
      preset: "ultrafast",
      rate_control: "CRF",
      crf: 28,
    });
    const source = noobs.CreateSource("Generated pixels", "color_source_v3", {
      width: 320,
      height: 180,
      color: 0xff336699,
    });
    noobs.AddSourceToScene(source);
    noobs.StartBuffer();
    await delay(1200);
    noobs.StartRecording(1);
    await delay(1200);
    noobs.StopRecording();
    for (
      let attempt = 0;
      attempt < 100 && !signals.some((signal) => signal.id === "stop");
      attempt++
    )
      await delay(50);
    assert.ok(
      signals.some((signal) => signal.id === "stop"),
      "recording did not stop",
    );
    const recording = noobs.GetLastRecording();
    assert.ok(
      recording && fs.statSync(recording).size > 0,
      "recording was not saved",
    );
    const probe = JSON.parse(
      execFileSync(
        path.join(runtime, "bin/linux/ffprobe"),
        ["-v", "error", "-show_streams", "-of", "json", recording],
        { encoding: "utf8" },
      ),
    );
    assert.ok(
      probe.streams.some(
        (stream) =>
          stream.codec_name === "h264" &&
          stream.width === 320 &&
          stream.height === 180,
      ),
    );
    console.log(
      "OBS initialized with optional GPU plugins absent, saved a buffered H.264 recording, and ffprobe validated it.",
    );
  } finally {
    if (initialized) noobs.Shutdown();
    pipewire.kill();
    if (previousRuntimeDir === undefined) delete process.env.XDG_RUNTIME_DIR;
    else process.env.XDG_RUNTIME_DIR = previousRuntimeDir;
    process.chdir(previousCwd);
    fs.rmSync(root, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
