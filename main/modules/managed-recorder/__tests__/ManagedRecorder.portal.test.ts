import {
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { PortalRestoreTokens } from "../ManagedRecorder.portal";

let root: string;
let path: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "hinekora-portal-"));
  path = join(root, "tokens.json");
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("portal restore tokens", () => {
  it("returns only owned token entries and can clear one saved selection", () => {
    const store = new PortalRestoreTokens(path);
    for (const key of ["toString", "constructor", "__proto__"])
      expect(store.get(key)).toBeUndefined();
    store.set("profile-1", "one");
    store.set("profile-2", "two");
    store.delete("profile-1");
    expect(store.get("profile-1")).toBeUndefined();
    expect(store.get("profile-2")).toBe("two");
    store.delete("missing");
    expect(new PortalRestoreTokens(path).get("profile-2")).toBe("two");
  });
  it("persists bounded tokens per profile in a private local file", () => {
    const store = new PortalRestoreTokens(path);
    expect(store.get("poe1")).toBeUndefined();
    store.set("poe1", "restore-1");
    store.set("poe2", "restore-2");
    expect(new PortalRestoreTokens(path).get("poe1")).toBe("restore-1");
    expect(new PortalRestoreTokens(path).get("poe2")).toBe("restore-2");
    if (process.platform !== "win32")
      expect(statSync(path).mode & 0o077).toBe(0);
    store.set("poe1", null);
    store.set("poe1", "");
    store.set("poe1", "x".repeat(8193));
    expect(store.get("poe1")).toBe("restore-1");
  });
  it("ignores malformed and oversized state instead of breaking capture", () => {
    for (const content of ["{", "null", "[]", "0", "x".repeat(1_048_577)]) {
      writeFileSync(path, content);
      expect(new PortalRestoreTokens(path).get("poe1")).toBeUndefined();
    }
    writeFileSync(
      path,
      JSON.stringify({
        good: "token",
        empty: "",
        invalid: 42,
        huge: "x".repeat(8193),
        ["x".repeat(257)]: "token",
      }),
    );
    expect(new PortalRestoreTokens(path).get("good")).toBe("token");
    expect(new PortalRestoreTokens(path).get("invalid")).toBeUndefined();
    expect(new PortalRestoreTokens(path).get("empty")).toBeUndefined();
    expect(new PortalRestoreTokens(path).get("huge")).toBeUndefined();
  });
  it("bounds the number of retained profile capabilities", () => {
    const store = new PortalRestoreTokens(path);
    for (let i = 0; i < 101; i++) store.set(`profile-${i}`, "token");
    expect(Object.keys(JSON.parse(readFileSync(path, "utf8")))).toHaveLength(
      100,
    );
    expect(store.get("profile-0")).toBeUndefined();
    expect(store.get("profile-100")).toBe("token");
  });
});
