import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

const guard = new URL("./check-retired-auth.mjs", import.meta.url).pathname;
function fixture(run) {
  const root = mkdtempSync(join(tmpdir(), "hackos-retired-projects-"));
  const write = (file, contents) => {
    const path = join(root, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, contents);
  };
  const check = () => spawnSync(process.execPath, [guard, root], { encoding: "utf8" });
  try {
    run(write, check);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("#1005 rejects retired vocabulary in runtime source, tests, scripts and locales", () => {
  for (const [file, contents] of [
    ["apps/api/src/modules/projects/new.ts", 'const source = "DeVpOsT";'],
    ["apps/api/test/projects/new.test.ts", 'const capability = "projects:import";'],
    ["apps/web/src/new.ts", "const capability = CAPABILITIES.PROJECTS_IMPORT;"],
    ["apps/mobile/lib/new.ts", 'const label = "projectReconciliation";'],
    ["scripts/new.mjs", 'const url = "/api/devpost/imports";'],
    ["packages/shared/locales/en/web.json", '{"importDeniedDesc":"Import projects"}'],
  ]) {
    fixture((write, check) => {
      write(file, contents);
      const result = check();
      assert.equal(result.status, 1, file);
      assert.match(result.stderr, /contains retired project token/);
    });
  }
});

test("#1005 leaves immutable SQL history and ordinary live-activity reconciliation alone", () => {
  fixture((write, check) => {
    write("apps/api/db/migrations/0705_native_projects.sql", "DROP TABLE devpost_participants;");
    write("apps/api/db/migration-history/0300_projects_devpost.sql", "projects:import");
    write("apps/mobile/lib/sync.ts", "export function reconcileLiveActivities() {}");
    assert.equal(check().status, 0);
  });
});

test("H54 rejects the retired users.anonymized_at outside migrations", () => {
  for (const file of [
    "apps/api/src/new.ts",
    "apps/api/scripts/new.mjs",
    "apps/api/test/new.test.ts",
  ]) {
    fixture((write, check) => {
      write(file, "const sql = `SELECT 1 FROM users u WHERE u.anonymized_at IS NULL`;");
      const result = check();
      assert.equal(result.status, 1, file);
      assert.match(result.stderr, /names the retired column anonymized_at/);
    });
  }
  fixture((write, check) => {
    write("apps/api/db/migrations/0001_new.sql", "ALTER TABLE users DROP COLUMN anonymized_at;");
    write(
      "apps/api/src/new.ts",
      "const sql = `SELECT 1 FROM users WHERE account_state = 'active'`;",
    );
    assert.equal(check().status, 0);
  });
});

test("H45 rejects the retired event_config table but not its audit entity type", () => {
  for (const sql of ["SELECT 1 FROM event_config", "UPDATE event_config SET name = 'x'"]) {
    fixture((write, check) => {
      write("apps/api/test/new.test.ts", `const sql = "${sql}";`);
      const result = check();
      assert.equal(result.status, 1, sql);
      assert.match(result.stderr, /uses retired event settings/);
    });
  }
  fixture((write, check) => {
    write("apps/api/src/new.ts", 'const entry = { entityType: "event_config" };');
    assert.equal(check().status, 0);
  });
});

test("H8 rejects finding a default role by name", () => {
  for (const contents of [
    "const sql = `SELECT id FROM roles r WHERE r.name = 'Hacker'`;",
    "const sql = `SELECT id FROM roles WHERE lower(name) IN ('sponsor')`;",
    'const hidden = role.name.toLowerCase() !== "sponsor";',
    'const pill = person.role === "Mentor";',
  ]) {
    fixture((write, check) => {
      write("apps/api/src/new.ts", contents);
      const result = check();
      assert.equal(result.status, 1, contents);
      assert.match(result.stderr, /finds a default role by name/);
    });
  }
  fixture((write, check) => {
    write(
      "apps/api/src/new.ts",
      "const sql = `SELECT 1 FROM roles WHERE seed_key = 'mentor'`; if (kind === \"sponsor\") {}",
    );
    assert.equal(check().status, 0);
  });
});

test("H29 rejects the tables that became columns of rooms, outside their migration", () => {
  for (const table of ["room_queue_state", "room_enterprises", "room_queue_groups"]) {
    fixture((write, check) => {
      write("apps/api/test/rooms-one-row-migration.test.ts", `const sql = "FROM ${table}";`);
      write("apps/api/src/fine.ts", "const constraint = 'rooms_queue_group_fkey';");
      assert.equal(check().status, 0, table);
      write("apps/api/src/new.ts", `const sql = "SELECT 1 FROM ${table}";`);
      const result = check();
      assert.equal(result.status, 1, table);
      assert.match(result.stderr, /names the retired table/);
    });
  }
});
