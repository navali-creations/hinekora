import { existsSync } from "node:fs";
import { posix, win32 } from "node:path";

type PathExists = (path: string) => boolean;

const HELPER_PATH_ENV_VAR = "HINEKORA_POE_PROCESS_HELPER_PATH";
const HELPER_RESOURCE_DIR = "poe-process-helper";
const WINDOWS_HELPER_EXECUTABLE_NAME = "hinekora-poe-process-helper.exe";
const UNIX_HELPER_EXECUTABLE_NAME = "hinekora-poe-process-helper";

interface ResolvePoeProcessHelperPathOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  isPackaged?: boolean;
  pathExists?: PathExists;
  resourcesPath?: string | null;
  platform?: NodeJS.Platform;
}

function resolvePoeProcessHelperPath(
  options: ResolvePoeProcessHelperPathOptions = {},
): string | null {
  const platform = options.platform ?? process.platform;
  if (platform !== "win32" && platform !== "linux" && platform !== "darwin")
    return null;
  const paths = platform === "win32" ? win32 : posix;
  const executableName =
    platform === "win32"
      ? WINDOWS_HELPER_EXECUTABLE_NAME
      : UNIX_HELPER_EXECUTABLE_NAME;
  const pathExists = options.pathExists ?? existsSync;
  const env = options.env ?? process.env;
  const developmentPathsAllowed = options.isPackaged !== true;
  const candidates: string[] = [];
  const configuredPath = env[HELPER_PATH_ENV_VAR]?.trim();
  if (configuredPath && developmentPathsAllowed) {
    candidates.push(configuredPath);
  }

  const resourcesPath =
    options.resourcesPath === undefined
      ? resolveProcessResourcesPath()
      : options.resourcesPath;
  if (resourcesPath) {
    candidates.push(
      paths.join(resourcesPath, HELPER_RESOURCE_DIR, executableName),
    );
  }

  if (developmentPathsAllowed) {
    const cwd = options.cwd ?? process.cwd();
    candidates.push(
      paths.join(cwd, "helpers", "bin", HELPER_RESOURCE_DIR, executableName),
      paths.join(
        cwd,
        "helpers",
        "poe-process-helper",
        "target",
        "release",
        executableName,
      ),
      paths.join(
        cwd,
        "helpers",
        "poe-process-helper",
        "target",
        "debug",
        executableName,
      ),
    );
  }

  return candidates.find((candidate) => pathExists(candidate)) ?? null;
}

function resolveProcessResourcesPath(): string | null {
  const resourcesPath = Reflect.get(process, "resourcesPath");

  return typeof resourcesPath === "string" && resourcesPath.length > 0
    ? resourcesPath
    : null;
}

export type { PathExists, ResolvePoeProcessHelperPathOptions };
export {
  HELPER_RESOURCE_DIR,
  resolvePoeProcessHelperPath,
  WINDOWS_HELPER_EXECUTABLE_NAME,
};
