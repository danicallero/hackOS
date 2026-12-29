import type pg from "pg";
import { afterEach, beforeEach, expect, it } from "vitest";
import { databaseBefore } from "./migration-database.js";

let client: pg.Client;
let migrate: () => Promise<void>;

beforeEach(async () => {
  ({ client, migrate } = await databaseBefore("discord_visible", "1072_discord_visible_roles.sql"));
  await client.query(
    `INSERT INTO discord_role_pairs (hackos_role_id, guild_id, role_id, role_name, is_on)
     VALUES (NULL, '100000000000000001', '400000000000000001', 'Sponsor', true)`,
  );
});

afterEach(async () => {
  await client.end();
});

/** 1072 (H43, #1420) */
it.each([
  "active",
  "closed",
])("gives the pair of the companies to Sponsor, %s edition", async (status) => {
  await client.query(
    "UPDATE editions SET status = $1, closed_at = CASE $1 WHEN 'closed' THEN now() END",
    [status],
  );
  await migrate();
  const { rows } = await client.query(
    "SELECT r.seed_key, p.role_id FROM discord_role_pairs p JOIN roles r ON r.id = p.hackos_role_id",
  );
  expect(rows).toEqual([{ seed_key: "sponsor", role_id: "400000000000000001" }]);
});
