import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  getNoobsBinPath,
  getNoobsExecutablePath,
  getNoobsPackageName,
  getNoobsPlatformDirectory,
} from "./noobs-runtime";

describe("noobs runtime layout", () => {
  it("keeps Windows on the stable package and Linux on its isolated runtime", () => {
    expect(getNoobsPackageName("win32")).toBe("noobs");
    expect(getNoobsPackageName("linux")).toBe("noobs-linux");
  });
  it.each([
    ["win32", "", ".exe"],
    ["linux", "linux", ""],
  ] as const)("resolves %s native tools", (platform, directory, extension) => {
    expect(getNoobsPlatformDirectory(platform)).toBe(directory);
    expect(getNoobsBinPath("runtime", platform)).toBe(
      join("runtime", "bin", directory),
    );
    expect(getNoobsExecutablePath("runtime", "ffmpeg", platform)).toBe(
      join("runtime", "bin", directory, `ffmpeg${extension}`),
    );
  });
  it("rejects unavailable platforms rather than loading Linux binaries", () => {
    expect(() => getNoobsPlatformDirectory("darwin")).toThrow(
      "Windows x64 and Linux x64",
    );
  });
});
