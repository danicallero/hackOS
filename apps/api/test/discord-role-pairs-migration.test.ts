import type pg from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { databaseBefore } from "./migration-database.js";

const GUILD = "100000000000000001";
const [SPONSOR, ORGANIZER] = ["400000000000000001", "400000000000000002"];
const PERSON = "500000000000000001";

let client: pg.Client;
let migrate: () => Promise<void>;

beforeEach(async () => {
  ({ client, migrate } = await databaseBefore("discord_pairs", "1071_discord_role_pairs.sql"));
  await client.query(
    `INSERT INTO discord_settings (guild_id, sponsor_role_id, organizer_role_id, organizer_from)
     SELECT $1, $2, $3, array_agg(id) FROM roles WHERE seed_key IN ('organizer', 'event-director')`,
    [GUILD, SPONSOR, ORGANIZER],
  );
  await client.query(
    `INSERT INTO discord_given_roles (discord_user_id, kind, guild_id, role_id, is_confirmed)
     VALUES ($1, 'sponsor', $2, $3, true), ($1, 'organizer', NULL, NULL, false)`,
    [PERSON, GUILD, SPONSOR],
  );
});

afterEach(async () => {
  await client.end();
});

describe("1071 a role in Discord for each role of hackOS (H43, #1420)", () => {
  it.each([
    "active",
    "closed",
  ])("keeps what was chosen and given in an edition that is %s", async (status) => {
    await client.query(
      "UPDATE editions SET status = $1, closed_at = CASE $1 WHEN 'closed' THEN now() END",
      [status],
    );
    await migrate();
    const { rows: pairs } = await client.query(
      `SELECT r.seed_key, p.role_id FROM discord_role_pairs p
         LEFT JOIN roles r ON r.id = p.hackos_role_id ORDER BY r.seed_key NULLS FIRST`,
    );
    expect(pairs).toEqual([
      { seed_key: null, role_id: SPONSOR },
      { seed_key: "event-director", role_id: ORGANIZER },
      { seed_key: "organizer", role_id: ORGANIZER },
    ]);
    const { rows: held } = await client.query(
      "SELECT role_id, is_held, is_confirmed FROM discord_held_roles",
    );
    expect(held).toEqual([{ role_id: SPONSOR, is_held: true, is_confirmed: true }]);
  });

  it("lets the previous release go on writing", async () => {
    await migrate();
    await client.query("UPDATE discord_settings SET sponsor_role_id = NULL");
    await client.query("UPDATE discord_given_roles SET is_outside = true");
  });
});
