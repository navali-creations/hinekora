import { join } from "node:path";

export function getNoobsPackageName(
  platform: NodeJS.Platform = process.platform,
): string {
  return platform === "linux" ? "noobs-linux" : "noobs";
}

export function getNoobsPlatformDirectory(
  platform: NodeJS.Platform = process.platform,
): string {
  if (platform === "win32") return "";
  if (platform === "linux") return "linux";
  throw new Error(
    "OBS recording currently supports Windows x64 and Linux x64 only",
  );
}

export function getNoobsBinPath(
  runtimePath: string,
  platform: NodeJS.Platform = process.platform,
): string {
  return join(runtimePath, "bin", getNoobsPlatformDirectory(platform));
}

export function getNoobsExecutablePath(
  runtimePath: string,
  name: string,
  platform: NodeJS.Platform = process.platform,
): string {
  return join(
    getNoobsBinPath(runtimePath, platform),
    `${name}${platform === "win32" ? ".exe" : ""}`,
  );
}
