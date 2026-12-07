import { existsSync } from "node:fs";
import { join } from "node:path";

export const linuxPreloadLibraries = [
  "libavutil-noobs.so.61",
  "libavcodec-noobs.so.63",
  "libavformat-noobs.so.63",
];

export function createLinuxRuntimeEnvironment(binPath, baseEnv = process.env) {
  for (const name of linuxPreloadLibraries) {
    if (!existsSync(join(binPath, name)))
      throw new Error(
        `Missing Linux recording library: ${name}. Install the noobs fork's combined runtime package.`,
      );
  }
  return {
    ...baseEnv,
    PATH: [binPath, baseEnv.PATH].filter(Boolean).join(":"),
    LD_LIBRARY_PATH: [binPath, baseEnv.LD_LIBRARY_PATH]
      .filter(Boolean)
      .join(":"),
    // Resolve basenames through LD_LIBRARY_PATH so paths containing spaces work.
    LD_PRELOAD: [...linuxPreloadLibraries, baseEnv.LD_PRELOAD]
      .filter(Boolean)
      .join(" "),
  };
}

export function createLinuxLauncher(executableName = "hinekora") {
  if (!/^[a-zA-Z0-9_-]+$/.test(executableName))
    throw new Error("Invalid executable name");
  return `#!/bin/sh
set -eu
APP_DIR="$(dirname -- "$(readlink -f -- "$0")")"
NOOBS_BIN="$APP_DIR/resources/app.asar.unpacked/node_modules/noobs-linux/dist/bin/linux"
export PATH="$NOOBS_BIN:$PATH"
export LD_LIBRARY_PATH="$NOOBS_BIN\${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
export LD_PRELOAD="${linuxPreloadLibraries.join(" ")}\${LD_PRELOAD:+ $LD_PRELOAD}"
exec "$APP_DIR/${executableName}-bin" --ozone-platform=x11 --enable-features=WebRTCPipeWireCapturer "$@"
`;
}
