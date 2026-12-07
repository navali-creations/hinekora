import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import {
  createLinuxLauncher,
  createLinuxRuntimeEnvironment,
  linuxPreloadLibraries,
} from "./linux-runtime.mjs";

test("prepares isolated Linux library loading without losing existing environment values", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "hinekora runtime "));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  for (const name of linuxPreloadLibraries)
    writeFileSync(join(directory, name), "library");
  const original = {
    PATH: "/usr/bin",
    LD_LIBRARY_PATH: "/existing/libs",
    LD_PRELOAD: "existing.so",
    KEEP: "value",
  };
  const env = createLinuxRuntimeEnvironment(directory, original);
  assert.equal(env.PATH, `${directory}:/usr/bin`);
  assert.equal(env.LD_LIBRARY_PATH, `${directory}:/existing/libs`);
  assert.equal(
    env.LD_PRELOAD,
    "libavutil-noobs.so.61 libavcodec-noobs.so.63 libavformat-noobs.so.63 existing.so",
  );
  assert.equal(env.KEEP, "value");
  assert.equal(original.PATH, "/usr/bin");
  assert.equal(createLinuxRuntimeEnvironment(directory, {}).PATH, directory);
});

test("reports a missing Linux runtime before starting Electron", () => {
  assert.throws(
    () =>
      createLinuxRuntimeEnvironment(
        join(tmpdir(), "missing-hinekora-libraries"),
        {},
      ),
    /Missing Linux recording library/,
  );
});

test("the packaged launcher preserves arguments and selects the X11 backend", () => {
  const launcher = createLinuxLauncher();
  assert.ok(launcher.includes('readlink -f -- "$0"'));
  assert.ok(
    launcher.includes(
      'hinekora-bin" --ozone-platform=x11 --enable-features=WebRTCPipeWireCapturer "$@"',
    ),
  );
  assert.ok(
    launcher.includes(
      "app.asar.unpacked/node_modules/noobs-linux/dist/bin/linux",
    ),
  );
  assert.throws(
    () => createLinuxLauncher("app; echo invalid"),
    /Invalid executable name/,
  );
});
