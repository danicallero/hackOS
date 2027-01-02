import { afterEach, beforeEach, expect, it } from "vitest";
import { databaseBefore } from "./migration-database.js";

let database: Awaited<ReturnType<typeof databaseBefore>>;

beforeEach(async () => {
  database = await databaseBefore("help_topics_capital", "0905_help_topics_capital.sql");
});

afterEach(async () => {
  await database.client.end();
});

it("gives stored categories a capital, except brands and names an organiser chose (H61)", async () => {
  const { client, migrate } = database;
  await client.query(
    `INSERT INTO help_topics (name, name_key)
     SELECT name, lower(name) FROM unnest($1::text[]) AS t(name)`,
    [["datos", "ética de datos", "iOS", "IA", "npm"]],
  );
  await client.query(
    `INSERT INTO audit_log (entity_type, entity_id, action)
     SELECT 'help_topic', id::text, 'renamed' FROM help_topics WHERE name = 'npm'`,
  );

  await migrate();

  const { rows } = await client.query<{ name: string }>("SELECT name FROM help_topics ORDER BY id");
  expect(rows.map((row) => row.name)).toEqual(["Datos", "Ética de datos", "iOS", "IA", "npm"]);
});
