import type pg from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { databaseBefore } from "./migration-database.js";

let client: pg.Client;
let migrate: () => Promise<void>;

beforeEach(async () => {
  ({ client, migrate } = await databaseBefore(
    "previous_release",
    "1050_drop_previous_release_schema.sql",
  ));
  await client.query(`
    INSERT INTO users (email, name) VALUES ('rep@example.org', 'Rep');
    INSERT INTO enterprises (name) VALUES ('One');
    INSERT INTO sponsors (enterprise_id, user_id)
    SELECT e.id, u.id FROM enterprises e, users u;
    INSERT INTO challenges (enterprise_id, title) SELECT id, 'Challenge' FROM enterprises;`);
});

afterEach(async () => {
  await client.end();
});

describe("1050 drop previous release schema (H12, H44, H59, #2045)", () => {
  it("refuses while a retired table holds rows and changes nothing", async () => {
    await client.query(
      "INSERT INTO enterprise_invite_links (token, enterprise_id) SELECT 'old', id FROM enterprises",
    );
    await expect(migrate()).rejects.toThrow("enterprise_invite_links (1 rows)");
    expect((await client.query("SELECT author FROM challenges")).rows[0].author).toEqual(
      expect.any(Number),
    );
  });

  it("keeps representatives, removes the rows with no person, also in closed editions", async () => {
    await client.query("UPDATE editions SET status = 'closed', closed_at = now()");
    await migrate();

    const { rows } = await client.query(
      "SELECT count(*)::int AS total, count(user_id)::int AS people FROM sponsors",
    );
    expect(rows).toEqual([{ total: 1, people: 1 }]);
    await expect(
      client.query("INSERT INTO sponsors (enterprise_id) SELECT id FROM enterprises"),
    ).rejects.toMatchObject({ code: "23502" });
  });

  it("leaves no function that names what it dropped, and challenges still get a queue", async () => {
    await migrate();
    const { rows } = await client.query(
      `SELECT proname FROM pg_proc
        WHERE pronamespace = 'public'::regnamespace
          AND prosrc ~ '\\mauthor\\M|sponsor_id|sponsor_activity_versions|enterprise_invite_link'`,
    );
    expect(rows).toEqual([]);
    await client.query("UPDATE editions SET status = 'active', closed_at = NULL WHERE is_current");
    await client.query(
      "INSERT INTO challenges (enterprise_id, title) SELECT id, 'Another' FROM enterprises",
    );
    expect((await client.query("SELECT 1 FROM queue_group_challenges")).rowCount).toBe(2);
  });
});
