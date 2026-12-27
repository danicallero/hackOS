import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { databaseUrl, resetScratchDatabase } from "./test-database.js";
import { TEST_DATABASE_URL } from "./test-env.js";

const databaseName = `${decodeURIComponent(new URL(TEST_DATABASE_URL).pathname.slice(1))}_retired_schema`;
const directory = join(dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");
const target = "1045_drop_retired_schema.sql";

let client: pg.Client;

async function run(): Promise<void> {
  await client.query("BEGIN");
  try {
    await client.query(await readFile(join(directory, target), "utf8"));
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  }
}

beforeEach(async () => {
  await resetScratchDatabase(databaseName);
  client = new pg.Client({ connectionString: databaseUrl(databaseName) });
  await client.connect();
  for (const file of (await readdir(directory)).filter((name) => name < target).sort()) {
    await client.query(await readFile(join(directory, file), "utf8"));
  }
  await client.query("RESET ALL");
  await client.query(`
    INSERT INTO users (email, name) VALUES ('desk@example.org', 'Desk');
    INSERT INTO enterprises (name) VALUES ('One');
    INSERT INTO challenges (enterprise_id, title) SELECT id, 'Challenge' FROM enterprises;
    INSERT INTO repos (name, submission_status) VALUES ('Team', 'submitted');`);
});

afterEach(async () => {
  await client.end();
});

describe("1045 drop retired schema (H20, H29, H45, H54, #2045)", () => {
  it("names everything that still holds data and changes nothing", async () => {
    await client.query(`
      UPDATE users SET gallery_show_photo = true;
      UPDATE enterprises SET director_id = (SELECT id FROM users);
      UPDATE repos SET lock_reason = 'organizer_lock';
      INSERT INTO enterprise_invite_links (token, enterprise_id) SELECT 'old', id FROM enterprises;`);
    await expect(run()).rejects.toThrow(
      "enterprise_invite_links (1 rows), enterprises.director_id (1 rows), repos.lock_reason organizer_lock (1 rows), users.gallery_show_photo (1 rows)",
    );
    expect((await client.query("SELECT director_id FROM enterprises")).rows[0].director_id).toEqual(
      expect.any(Number),
    );
  });

  it("gives a queue without a capacity the default, even if its creator is leaving", async () => {
    await client.query(`
      UPDATE queue_groups SET max_in_waiting_area = NULL, created_by = (SELECT id FROM users);
      ALTER TABLE users DISABLE TRIGGER USER;
      UPDATE users SET account_state = 'removal_pending', removal_started_at = now(),
                       removal_action = 'delete';
      ALTER TABLE users ENABLE TRIGGER USER;`);
    await run();
    const { rows } = await client.query("SELECT max_in_waiting_area FROM queue_groups");
    expect(rows).toEqual([{ max_in_waiting_area: 2 }]);
  });

  it("leaves no function that names what it dropped, and settings and eligibility still work", async () => {
    await run();
    const { rows } = await client.query(
      `SELECT proname FROM pg_proc
        WHERE pronamespace = 'public'::regnamespace
          AND prosrc ~ 'event_config|settings_snapshot|anonymized_at|director_id|referrer_|project_edit_requests'`,
    );
    expect(rows).toEqual([]);
    await client.query("SELECT lock_edition_settings()");
    await client.query("UPDATE editions SET project_max_team_size = 4 WHERE is_current");
    expect((await client.query("SELECT eligible FROM project_eligibility")).rows).toEqual([
      { eligible: true },
    ]);
  });
});
