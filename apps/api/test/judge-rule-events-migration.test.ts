import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterEach, beforeEach, expect, it } from "vitest";
import { databaseUrl, resetScratchDatabase } from "./test-database.js";
import { TEST_DATABASE_URL } from "./test-env.js";

const databaseName = `${decodeURIComponent(new URL(TEST_DATABASE_URL).pathname.slice(1))}_judge_rule_events`;
const directory = join(dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");
const target = "0807_judge_rule_events.sql";

let client: pg.Client;

beforeEach(async () => {
  await resetScratchDatabase(databaseName);
  client = new pg.Client({ connectionString: databaseUrl(databaseName) });
  await client.connect();
  const files = (await readdir(directory)).filter((name) => name !== target).sort();
  for (const name of files) await client.query(await readFile(join(directory, name), "utf8"));
});

afterEach(async () => {
  await client.end();
});

it("moves judge rules to the company events without repeating a rule (H8, H46)", async () => {
  const { rows: roles } = await client.query<{ id: number }>(
    `INSERT INTO roles (name, position) VALUES ('A', 900001), ('B', 900002) RETURNING id`,
  );
  const [a, b] = roles.map((role) => role.id);
  const { rows: companies } = await client.query<{ id: number }>(
    `INSERT INTO enterprises (name) VALUES ('Acme') RETURNING id`,
  );
  const acme = companies[0]!.id;
  await client.query("DELETE FROM role_grant_rules WHERE trigger_event IS NOT NULL");
  await client.query(
    `INSERT INTO role_grant_rules (role_id, trigger_event, action, enabled, enterprise_id)
     VALUES ($1, 'sponsor.enterprise_linked', 'grant', true, NULL),
            ($1, 'judge.enterprise_assigned', 'grant', true, NULL),
            ($1, 'judge.enterprise_assigned', 'grant', true, $3),
            ($2, 'sponsor.enterprise_unlinked', 'revoke', false, NULL),
            ($2, 'judge.enterprise_removed', 'revoke', true, NULL)`,
    [a, b, acme],
  );

  await client.query(await readFile(join(directory, target), "utf8"));

  const { rows } = await client.query(
    `SELECT role_id, trigger_event, enabled, enterprise_id FROM role_grant_rules
      WHERE trigger_event IS NOT NULL ORDER BY id`,
  );
  const rule = (role: number, event: string, enabled: boolean, company: number | null) => ({
    role_id: role,
    trigger_event: event,
    enabled,
    enterprise_id: company,
  });
  expect(rows).toEqual([
    rule(a!, "sponsor.enterprise_linked", true, null),
    rule(a!, "sponsor.enterprise_linked", true, acme),
    rule(b!, "sponsor.enterprise_unlinked", false, null),
    rule(b!, "sponsor.enterprise_unlinked", true, null),
  ]);
});
