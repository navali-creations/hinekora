import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { createLinuxRuntimeEnvironment } from "./linux-runtime.mjs";

const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const env =
  process.platform === "linux"
    ? createLinuxRuntimeEnvironment(
        resolve(root, "node_modules/noobs-linux/dist/bin/linux"),
      )
    : process.env;
const args = process.argv.slice(2);
if (process.platform === "linux") {
  if (!args.includes("--")) args.push("--");
  args.push("--ozone-platform=x11");
  args.push("--enable-features=WebRTCPipeWireCapturer");
}
const child = spawn(
  process.execPath,
  [
    require.resolve("@electron-forge/cli/dist/electron-forge.js"),
    "start",
    ...args,
  ],
  {
    cwd: root,
    env,
    stdio: "inherit",
    windowsHide: true,
  },
);
child.on("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
child.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"])
  process.on(signal, () => {
    if (!child.killed) child.kill(signal);
  });
