import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

// Portal restore tokens are local capabilities; keep them out of profiles,
// renderer state, diagnostic logs, and profile exports.
export class PortalRestoreTokens {
  constructor(private readonly path: string) {}

  private read(): Record<string, string> {
    try {
      if (statSync(this.path).size > 1_048_576) return {};
      const value: unknown = JSON.parse(readFileSync(this.path, "utf8"));
      if (!value || typeof value !== "object" || Array.isArray(value))
        return {};
      return Object.fromEntries(
        Object.entries(value)
          .filter(
            ([key, token]) =>
              key.length <= 256 &&
              typeof token === "string" &&
              token.length > 0 &&
              token.length <= 8192,
          )
          .slice(-100),
      );
    } catch {
      return {};
    }
  }

  get(key: string): string | undefined {
    const tokens = this.read();
    return Object.hasOwn(tokens, key) ? tokens[key] : undefined;
  }

  delete(key: string): void {
    const tokens = this.read();
    delete tokens[key];
    this.write(tokens);
  }

  set(key: string, token: unknown): void {
    if (typeof token !== "string" || token.length === 0 || token.length > 8192)
      return;
    const tokens = this.read();
    delete tokens[key];
    const next = Object.fromEntries(
      [...Object.entries(tokens), [key, token]].slice(-100),
    );
    this.write(next);
  }

  private write(tokens: Record<string, string>): void {
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(this.path, JSON.stringify(tokens), { mode: 0o600 });
  }
}
