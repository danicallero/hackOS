import type pg from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { databaseBefore } from "./migration-database.js";

let client: pg.Client;
let migrate: () => Promise<void>;

beforeEach(async () => {
  ({ client, migrate } = await databaseBefore("retired_schema", "1045_drop_retired_schema.sql"));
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
    await expect(migrate()).rejects.toThrow(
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
    await migrate();
    const { rows } = await client.query("SELECT max_in_waiting_area FROM queue_groups");
    expect(rows).toEqual([{ max_in_waiting_area: 2 }]);
  });

  it("leaves no function that names what it dropped, and settings and eligibility still work", async () => {
    await migrate();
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
