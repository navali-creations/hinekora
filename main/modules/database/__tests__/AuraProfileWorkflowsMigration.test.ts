import { DatabaseSync } from "node:sqlite";

import { afterEach, describe, expect, it } from "vitest";

import { resolveAuraWorkflowProfile } from "~/main/modules/aura-workflows/AuraWorkflows.compute";

import { AuraWorkflowsSchema, createDefaultProfile } from "~/types";
import { MigrationRunner, migrations } from "../migrations";
import { migration_20261209_000000_aura_profile_workflows as migration } from "../migrations/20261209_000000_aura_profile_workflows";

let database: DatabaseSync | undefined;
afterEach(() => {
  database?.close();
  database = undefined;
});
function prepare() {
  const db = new DatabaseSync(":memory:");
  database = db;
  new MigrationRunner(db).runMigrations(
    migrations.filter((item) => item.id !== migration.id),
  );
  return db;
}
function insertProfile(
  db: DatabaseSync,
  id: string,
  game: "poe1" | "poe2" | null,
) {
  const profile = {
    ...createDefaultProfile({ name: id, game }),
    id,
    cropRegions: [
      { id: "crop", label: "Aura", x: 100, y: 200, width: 40, height: 50 },
    ],
    overlayPlacements: [
      {
        id: "placement",
        cropRegionId: "crop",
        x: 20,
        y: 30,
        scale: 1,
        opacity: 1,
      },
    ],
  };
  db.prepare(
    "INSERT INTO profiles (id,name,game,data_json,created_at,updated_at) VALUES (?,?,?,?,?,?)",
  ).run(
    id,
    id,
    game,
    JSON.stringify(profile),
    profile.createdAt,
    profile.updatedAt,
  );
  return profile;
}
function write(db: DatabaseSync, key: string, value: unknown) {
  db.prepare(
    "INSERT INTO settings (key,value_json,updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json",
  ).run(key, JSON.stringify(value), new Date().toISOString());
}
function read(db: DatabaseSync) {
  const row = db
    .prepare("SELECT value_json FROM settings WHERE key='auraWorkflows'")
    .get() as { value_json: string };
  return AuraWorkflowsSchema.parse(JSON.parse(row.value_json));
}

describe("Aura profile workflow migration", () => {
  it.each([
    {
      fallbackProfileId: null,
      whens: [],
      options: [],
      rules: [{ id: "bad", optionIds: [] }],
    },
    {
      fallbackProfileId: null,
      whens: [{ id: "preview:bad", type: "game" }],
      options: [],
      rules: [],
    },
    {
      fallbackProfileId: null,
      whens: [],
      options: [
        {
          id: "bad",
          type: "source",
          operator: "and",
          conditions: [
            {
              whenId: null,
              source: { kind: "display" },
              game: null,
              width: null,
              height: null,
            },
          ],
        },
      ],
      rules: [],
    },
  ])(
    "backs up malformed graphs before committing valid migrated settings: %j",
    (malformed) => {
      const db = prepare();
      const profile = insertProfile(db, "legacy", "poe2");
      write(db, "auraWorkflows", malformed);
      new MigrationRunner(db).runMigrations([migration]);
      const workflow = read(db);
      expect(workflow.rules.some((rule) => rule.profileId === profile.id)).toBe(
        true,
      );
      expect(
        db.prepare("SELECT game FROM profiles WHERE id = ?").get(profile.id),
      ).toMatchObject({ game: null });
      const backup = db
        .prepare(
          "SELECT value_json FROM settings WHERE key='auraWorkflowsBeforeGameMigration'",
        )
        .get() as { value_json: string };
      expect(JSON.parse(backup.value_json)).toBe(JSON.stringify(malformed));
      migration.up(db);
      expect(read(db)).toEqual(workflow);
    },
  );
  it("leaves fresh-install profile creation to startup and safely skips missing tables", () => {
    const empty = new DatabaseSync(":memory:");
    migration.up(empty);
    empty.close();
    const db = prepare();
    migration.up(db);
    expect(
      db.prepare("SELECT COUNT(*) AS count FROM profiles").get(),
    ).toMatchObject({ count: 0 });
  });
  it("converts every stored game association, preserves geometry, and runs once", () => {
    const db = prepare();
    const first = insertProfile(db, "poe1-profile", "poe1"),
      second = insertProfile(db, "poe2-profile", "poe2");
    write(db, "selectedProfileId", first.id);
    migration.up(db);
    const workflow = read(db);
    expect(workflow.rules).toHaveLength(2);
    const rows = db.prepare("SELECT game,data_json FROM profiles").all() as {
      game: null;
      data_json: string;
    }[];
    expect(
      rows.every(
        (row) => row.game === null && JSON.parse(row.data_json).game === null,
      ),
    ).toBe(true);
    expect(JSON.parse(rows[0]!.data_json).cropRegions).toEqual(
      first.cropRegions,
    );
    expect(
      resolveAuraWorkflowProfile(workflow, { game: "poe1", source: null }, [
        first,
        second,
      ]),
    ).toBe(first.id);
    expect(
      resolveAuraWorkflowProfile(workflow, { game: "poe2", source: null }, [
        first,
        second,
      ]),
    ).toBe(second.id);
    migration.up(db);
    expect(read(db)).toEqual(workflow);
    write(db, "auraWorkflows", { ...workflow, rules: [] });
    migration.up(db);
    expect(read(db).rules).toHaveLength(0);
  });
  it("keeps existing custom workflows first and preserves disabled preferences", () => {
    const db = prepare();
    const profile = insertProfile(db, "legacy", "poe2");
    write(db, "auraWorkflows", {
      enabled: false,
      fallbackProfileId: profile.id,
      whens: [],
      options: [],
      rules: [],
    });
    migration.up(db);
    const workflow = read(db);
    expect(workflow.fallbackProfileId).toBe(profile.id);
    expect(workflow.rules).toHaveLength(1);
    expect(workflow.rules[0]?.enabled).toBe(false);
    expect(
      db.prepare("SELECT COUNT(*) AS count FROM profiles").get(),
    ).toMatchObject({ count: 1 });
  });
  it("supports more than eight associated profiles and prioritizes the selected one", () => {
    const db = prepare();
    const profiles = Array.from({ length: 10 }, (_, i) =>
      insertProfile(db, `profile-${i}`, "poe1"),
    );
    write(db, "selectedProfileId", "profile-7");
    migration.up(db);
    const workflow = read(db);
    expect(workflow.rules.length).toBeGreaterThan(8);
    expect(
      resolveAuraWorkflowProfile(
        workflow,
        { game: "poe1", source: null },
        profiles,
      ),
    ).toBe("profile-7");
  });
  it("preserves a global selected profile when no game association was stored", () => {
    const db = prepare();
    const profile = insertProfile(db, "custom-global", null);
    write(db, "selectedProfileId", profile.id);
    migration.up(db);
    const workflow = read(db);
    expect(workflow.rules.map((rule) => rule.profileId)).toEqual([
      profile.id,
      profile.id,
    ]);
  });
  it("preserves current-format custom rules ahead of migrated rules", () => {
    const db = prepare();
    const custom = insertProfile(db, "custom", null),
      legacy = insertProfile(db, "legacy", "poe2");
    const workflow = {
      fallbackProfileId: null,
      whens: [{ id: "game", type: "game" }],
      options: [
        {
          id: "poe2",
          type: "game",
          operator: "and",
          conditions: [
            {
              whenId: "game",
              game: "poe2",
              source: null,
              width: null,
              height: null,
            },
          ],
        },
      ],
      rules: [
        {
          id: "custom-rule",
          profileId: custom.id,
          enabled: true,
          operator: "and",
          optionIds: ["poe2"],
        },
      ],
    };
    write(db, "auraWorkflows", workflow);
    migration.up(db);
    const migrated = read(db);
    expect(migrated.rules[0]).toEqual(workflow.rules[0]);
    expect(migrated.rules[1]?.profileId).toBe(legacy.id);
    expect(
      resolveAuraWorkflowProfile(migrated, { game: "poe2", source: null }, [
        custom,
        legacy,
      ]),
    ).toBe(custom.id);
  });
});
