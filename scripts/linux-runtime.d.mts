export const linuxPreloadLibraries: string[];
export function createLinuxRuntimeEnvironment(binPath: string, baseEnv?: NodeJS.ProcessEnv): NodeJS.ProcessEnv;
export function createLinuxLauncher(executableName?: string): string;
