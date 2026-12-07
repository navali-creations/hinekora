import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { resolve } from "node:path";

import { createLinuxRuntimeEnvironment } from "./linux-runtime.mjs";

const require = createRequire(import.meta.url);
const [mode, script, ...args] = process.argv.slice(2);
if (
  process.platform !== "linux" ||
  !["--node", "--browser"].includes(mode) ||
  !script
)
  throw new Error(
    "Usage on Linux: node scripts/run-linux-electron.mjs --node|--browser <smoke-test>",
  );
const env = createLinuxRuntimeEnvironment(
  resolve("node_modules/noobs-linux/dist/bin/linux"),
);
if (mode === "--node") env.ELECTRON_RUN_AS_NODE = "1";
else delete env.ELECTRON_RUN_AS_NODE;
const flags =
  mode === "--node"
    ? []
    : [
        "--no-sandbox",
        "--ozone-platform=x11",
        "--enable-features=WebRTCPipeWireCapturer",
      ];
const result = spawnSync(require("electron"), [...flags, script, ...args], {
  env,
  stdio: "inherit",
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
