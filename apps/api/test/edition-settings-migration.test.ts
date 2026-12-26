import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { beforeEach, describe, expect, it } from "vitest";
import { lockEventSettings, readEventSettings, saveEventSettings } from "../src/lib/event-info.js";
import { databaseUrl, resetScratchDatabase } from "./test-database.js";
import { TEST_DATABASE_URL } from "./test-env.js";

/** H45, H53: `event_config` and `settings_snapshot` move to one row per edition. */
const databaseName = `${decodeURIComponent(new URL(TEST_DATABASE_URL).pathname.slice(1))}_edition_settings`;
const directory = join(dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");
const target = "1034_edition_settings.sql";

async function connect(): Promise<pg.PoolClient & pg.Client> {
  const client = new pg.Client({ connectionString: databaseUrl(databaseName) });
  await client.connect();
  return client as pg.PoolClient & pg.Client;
}

async function withClient<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/** Returns the notices. */
async function migrateSettings(client: pg.PoolClient): Promise<string[]> {
  const notices: string[] = [];
  client.on("notice", (notice) => notices.push(notice.message ?? ""));
  await client.query("BEGIN");
  await client.query(await readFile(join(directory, target), "utf8"));
  await client.query("COMMIT");
  return notices.filter((notice) => notice.startsWith("Edition "));
}

const editions = async (client: pg.PoolClient) =>
  Object.fromEntries(
    (await client.query("SELECT * FROM edition_settings")).rows.map((row) => [row.event_key, row]),
  );

/** The copy the previous release reads equals the current edition. */
async function expectCopyInSync(client: pg.PoolClient): Promise<void> {
  const { rows: copy } = await client.query("SELECT * FROM event_config");
  const { id: _id, updated_at: _updated, ...settings } = copy[0];
  const { is_current: _current, ...current } = await readEventSettings(client, "current");
  expect(current).toEqual(settings);
}

// The previous release's SQL, as it runs while the deploy lasts or after a rollback.
const previousRelease = {
  tvLanguage: (client: pg.PoolClient, language: string) =>
    client.query(
      `INSERT INTO event_config (id, tv_language) VALUES (1, $1)
       ON CONFLICT (id) DO UPDATE SET tv_language = EXCLUDED.tv_language`,
      [language],
    ),
  async activate(client: pg.PoolClient, key: string) {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(603, 1)");
    const { rows: found } = await client.query(
      "SELECT name, starts_at, ends_at FROM editions WHERE event_key = $1 FOR UPDATE",
      [key],
    );
    const { rows: config } = await client.query(
      "SELECT event_key FROM event_config WHERE id = 1 FOR UPDATE",
    );
    if (config[0].event_key !== key) {
      await client.query("UPDATE editions SET status = 'active' WHERE event_key = $1", [key]);
      await client.query(
        `UPDATE editions
            SET settings_snapshot = (SELECT to_jsonb(ec) - 'wifi_password' FROM event_config ec WHERE ec.id = 1)
          WHERE event_key = $1`,
        [config[0].event_key],
      );
      await client.query(
        `UPDATE event_config
            SET event_key = $1, name = $2, event_starts_at = $3, event_ends_at = $4,
                hacking_starts_at = saved.hacking_starts_at, hacking_ends_at = saved.hacking_ends_at,
                show_start_countdown = COALESCE(saved.show_start_countdown, false),
                presence_auto_entry_at = saved.presence_auto_entry_at,
                project_drafts_open_at = saved.project_drafts_open_at,
                project_submissions_close_at = saved.project_submissions_close_at,
                project_gallery_opens_at = saved.project_gallery_opens_at,
                onboarding_config = COALESCE(saved.onboarding_config, '{}'::jsonb),
                onboarding_revision = event_config.onboarding_revision + 1
           FROM editions e
           CROSS JOIN LATERAL jsonb_populate_record(NULL::event_config, e.settings_snapshot) saved
          WHERE event_config.id = 1 AND e.event_key = $1`,
        [key, found[0].name, found[0].starts_at, found[0].ends_at],
      );
    }
    await client.query("COMMIT");
  },
};

async function activate(client: pg.PoolClient, key: string): Promise<void> {
  await client.query("BEGIN");
  await lockEventSettings(client);
  await client.query(
    "UPDATE editions SET is_current = false, wifi_password = NULL WHERE is_current AND event_key <> $1",
    [key],
  );
  await client.query("UPDATE editions SET is_current = true WHERE event_key = $1", [key]);
  await client.query("COMMIT");
}

async function save(client: pg.PoolClient, patch: Parameters<typeof saveEventSettings>[1]) {
  await client.query("BEGIN");
  await lockEventSettings(client);
  await saveEventSettings(client, patch);
  await client.query("COMMIT");
}

beforeEach(async () => {
  await resetScratchDatabase(databaseName);
  const files = (await readdir(directory)).filter((name) => name < target).sort();
  await withClient(async (client) => {
    for (const name of files) await client.query(await readFile(join(directory, name), "utf8"));
  });
});

/** e2026 is current; e2025 has a full snapshot, e2024 an old one, e2023 none, e2027 is new. */
async function seedEditions(client: pg.PoolClient): Promise<void> {
  await client.query(
    `INSERT INTO editions (event_key, name, status) VALUES
       ('e2027', 'Next', 'draft'), ('e2026', 'Now', 'active'), ('e2025', 'Last', 'active'),
       ('e2024', 'Older', 'active'), ('e2023', 'Oldest', 'active')`,
  );
  await client.query(
    `UPDATE event_config SET event_key = 'e2025', name = 'Last', venue_name = 'Old hall',
            project_max_team_size = 3, timezone = 'Atlantic/Canary', shirt_sizes = '{S}',
            hacking_starts_at = '2025-02-28T10:00Z', wifi_password = 'old',
            onboarding_config = '{"welcome":{"enabled":true}}', onboarding_revision = 4`,
  );
  await client.query(
    `UPDATE editions SET settings_snapshot =
              (SELECT to_jsonb(c) - 'wifi_password' FROM event_config c) WHERE event_key = 'e2025'`,
  );
  await client.query(
    `UPDATE editions SET settings_snapshot =
              '{"venue_name":"First hall","project_max_team_size":null}' WHERE event_key = 'e2024'`,
  );
  await client.query("INSERT INTO repos (name, event_key) VALUES ('Old project', 'e2023')");
  await client.query(
    `UPDATE event_config SET event_key = 'e2026', name = 'Now', venue_name = 'New hall',
            project_max_team_size = 5, timezone = 'Europe/Madrid', shirt_sizes = '{M,L}',
            hacking_starts_at = '2026-02-27T10:00Z', wifi_password = 'new',
            onboarding_config = '{}', onboarding_revision = 7`,
  );
  await client.query("DELETE FROM editions WHERE event_key = 'default'");
}

describe("1034 edition settings (H45, H53)", () => {
  it("keeps the current settings, reads snapshots and names what they lacked", async () => {
    await withClient(async (client) => {
      await seedEditions(client);
      const { rows: before } = await client.query("SELECT * FROM event_config");
      const notices = await migrateSettings(client);
      const after = await editions(client);

      const { id: _id, updated_at: _updated, ...current } = before[0];
      expect(after.e2026).toEqual({ ...current, is_current: true });
      await expectCopyInSync(client);

      expect(after.e2025).toMatchObject({
        name: "Last",
        venue_name: "Old hall",
        project_max_team_size: 3,
        timezone: "Atlantic/Canary",
        shirt_sizes: ["S"],
        hacking_starts_at: new Date("2025-02-28T10:00Z"),
        wifi_password: null,
        onboarding_config: { welcome: { enabled: true } },
        onboarding_revision: 4,
      });
      // What the snapshot has wins, a saved null included. The rest is what activating gave it.
      expect(after.e2024).toMatchObject({
        venue_name: "First hall",
        project_max_team_size: null,
        shirt_sizes: ["M", "L"],
        hacking_starts_at: null,
        wifi_password: null,
      });
      expect(after.e2023).toMatchObject({ venue_name: "New hall", project_max_team_size: 5 });
      expect(after.e2027).toMatchObject({
        venue_name: null,
        project_max_team_size: 5,
        shirt_sizes: ["M", "L"],
        hacking_starts_at: null,
      });

      expect(notices.map((notice) => notice.split(" ")[1])).toEqual(["e2023", "e2024"]);
      expect(notices[1]).toContain("shirt_sizes");
      expect(notices[1]).not.toContain("venue_name");
    });
  });

  it("stops when no edition is the current one", async () => {
    await withClient(async (client) => {
      await client.query("DELETE FROM event_config");
      await expect(migrateSettings(client)).rejects.toThrow("event_config has no row");
    });
  });

  it("follows what the previous release writes, and the other way round", async () => {
    await withClient(async (client) => {
      await seedEditions(client);
      await migrateSettings(client);

      await previousRelease.tvLanguage(client, "gl");
      expect((await editions(client)).e2026.tv_language).toBe("gl");
      // Its upsert carries the default key, which used to create an edition nobody asked for.
      expect(await editions(client)).not.toHaveProperty("default");

      await previousRelease.activate(client, "e2025");
      expect((await editions(client)).e2025).toMatchObject({
        is_current: true,
        venue_name: "Old hall",
        project_max_team_size: 3,
        onboarding_revision: 4,
      });
      expect((await editions(client)).e2026).toMatchObject({
        is_current: false,
        venue_name: "New hall",
        wifi_password: null,
      });
      await expectCopyInSync(client);

      // This release edits and switches; its values win over the snapshot just written.
      await save(client, { venue_name: "Moved hall", shirt_sizes: ["XL"], name: "Renamed" });
      await expectCopyInSync(client);
      await activate(client, "e2027");
      await save(client, { venue_name: "Next hall", hacking_starts_at: new Date("2027-02-26") });
      await expectCopyInSync(client);

      // Rolled back: the previous release switches between them.
      await previousRelease.activate(client, "e2025");
      expect((await editions(client)).e2025).toMatchObject({
        name: "Renamed",
        venue_name: "Moved hall",
        shirt_sizes: ["XL"],
      });
      await previousRelease.activate(client, "e2027");
      expect((await editions(client)).e2027).toMatchObject({
        venue_name: "Next hall",
        hacking_starts_at: new Date("2027-02-26"),
      });
      await expectCopyInSync(client);
    });
  });

  it("lets both releases write at once without a deadlock", async () => {
    await withClient(async (client) => {
      await seedEditions(client);
      await migrateSettings(client);
      const keys = ["e2025", "e2026", "e2027"];
      const writers: ((writer: pg.PoolClient, round: number) => Promise<unknown>)[] = [
        (writer, round) => previousRelease.activate(writer, keys[round % 3] as string),
        (writer, round) => previousRelease.tvLanguage(writer, round % 2 ? "es" : "en"),
        (writer, round) => activate(writer, keys[(round + 1) % 3] as string),
        (writer, round) => save(writer, { venue_name: `Hall ${round}` }),
      ];
      await Promise.all(
        writers.map(async (write) => {
          const writer = await connect();
          try {
            for (let round = 0; round < 40; round++) await write(writer, round);
          } finally {
            await writer.end();
          }
        }),
      );
      await expectCopyInSync(client);
    });
  });

  it("leaves nothing that needs the old table and column (#2045)", async () => {
    await withClient(async (client) => {
      await migrateSettings(client);
      await client.query(
        `CREATE OR REPLACE FUNCTION lock_edition_settings() RETURNS void
           LANGUAGE sql AS 'SELECT pg_advisory_xact_lock(603, 1)'`,
      );
      await client.query(`
        DROP TRIGGER editions_to_event_config ON editions;
        DROP TABLE event_config;
        DROP FUNCTION edition_to_event_config(), event_config_to_edition(),
                      event_config_open_edition(), event_config_lock();
        ALTER TABLE editions DROP COLUMN settings_snapshot;`);
      const { rows } = await client.query(
        `SELECT proname FROM pg_proc
          WHERE pronamespace = 'public'::regnamespace
            AND prosrc ~ 'event_config|settings_snapshot'`,
      );
      expect(rows).toEqual([]);
      await save(client, { name: "Still works" });
      expect(await readEventSettings(client, "current")).toMatchObject({ name: "Still works" });
    });
  });
});
