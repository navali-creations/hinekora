import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { createLinuxRuntimeEnvironment } from "./linux-runtime.mjs";

const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const help = `Usage: pnpm build:linux

Build experimental Linux x64 .deb, .rpm, and portable .tar.gz packages locally.
Requires Linux, the build dependencies documented in README.md, and the tested
noobs fork installed as noobs-linux. Outputs are written to out/make.
This command does not publish or upload anything.`;

function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && (args[0] === "--help" || args[0] === "-h")) {
    console.log(help);
    return;
  }
  if (args.length) throw new Error(help);
  if (process.platform !== "linux" || process.arch !== "x64")
    throw new Error(
      "build:linux must run on Linux x64. Run it in a Linux checkout; it does not cross-compile from Windows or macOS.",
    );

  const runtime = join(root, "node_modules/noobs-linux/dist");
  if (!existsSync(join(runtime, "noobs-linux-x64.node")))
    throw new Error(
      "The Linux recording runtime is missing. Install the tested noobs fork tarball as noobs-linux first; see README.md, Experimental Linux support.",
    );
  createLinuxRuntimeEnvironment(join(runtime, "bin/linux"));

  const run = (command, args) =>
    execFileSync(command, args, { cwd: root, stdio: "inherit" });
  console.log("Building experimental Linux packages locally...");
  run(process.execPath, [
    require.resolve("@electron-forge/cli/dist/electron-forge.js"),
    "make",
  ]);
  run(process.execPath, [".github/scripts/assert-linux-package.mjs"]);

  const output = join(root, "out");
  const app = readdirSync(output, { withFileTypes: true }).find(
    (entry) => entry.isDirectory() && entry.name.endsWith("-linux-x64"),
  );
  if (!app) throw new Error("The packaged Linux application is missing");
  const { version } = JSON.parse(
    readFileSync(join(root, "package.json"), "utf8"),
  );
  const archive = join(
    output,
    "make",
    `hinekora-${version}-linux-x64-experimental.tar.gz`,
  );
  run("tar", ["-C", output, "-czf", archive, app.name]);
  console.log(`Linux packages are ready in ${join(output, "make")}`);
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
