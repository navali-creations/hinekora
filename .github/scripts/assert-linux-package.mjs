import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { accessSync, constants, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);
const name = readdirSync("out", { withFileTypes: true }).find(
  (entry) => entry.isDirectory() && entry.name.endsWith("-linux-x64"),
)?.name;
assert.ok(name, "Linux x64 application was not packaged");
const app = resolve("out", name);
const unpacked = join(
  app,
  "resources/app.asar.unpacked/node_modules/noobs-linux/dist",
);
const executable = join(app, "hinekora");
assert.ok(readFileSync(executable, "utf8").includes("--ozone-platform=x11"));
for (const path of [
  "hinekora-bin",
  "resources/poe-process-helper/hinekora-poe-process-helper",
]) {
  assert.equal(
    readFileSync(join(app, path)).subarray(0, 4).toString(),
    "\x7fELF",
    path,
  );
  accessSync(join(app, path), constants.X_OK);
}
const addon = require(join(unpacked, "noobs-linux-x64.node"));
assert.equal(typeof addon.StartBuffer, "function");
assert.equal(
  typeof addon.GetSourceCaptureState,
  "function",
  "Install the tested noobs fork with portal cancellation support",
);
for (const name of ["ffmpeg", "ffprobe", "obs-ffmpeg-mux"])
  accessSync(join(unpacked, "bin/linux", name), constants.X_OK);
for (const name of ["ffmpeg", "ffprobe"])
  execFileSync(join(unpacked, "bin/linux", name), ["-version"], {
    stdio: "pipe",
  });
accessSync(join(unpacked, "bin/linux/libobs-opengl.so"));
accessSync(join(unpacked, "obs-plugins/linux/linux-pipewire.so"));
console.log(
  `Verified Linux launcher, native addon, OBS runtime, media tools, and process helper in ${app}`,
);
