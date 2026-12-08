import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { databaseUrl, dropDatabase, ensureDatabase, withAdmin } from "./test-database.js";

const name = `hackos_scratch_${process.pid}_${randomUUID().replaceAll("-", "")}`;

async function ping(): Promise<number> {
  const client = new pg.Client({ connectionString: databaseUrl(name) });
  await client.connect();
  try {
    return (await client.query("SELECT 1 AS one")).rows[0].one;
  } finally {
    await client.end();
  }
}

describe("test database lifecycle (H53)", () => {
  afterAll(() => dropDatabase(name));

  it("recreates a database that an interrupted DROP DATABASE left invalid", async () => {
    await ensureDatabase(name);
    // The catalog state PostgreSQL leaves behind when a drop is killed halfway.
    await withAdmin((admin) =>
      admin.query("UPDATE pg_database SET datconnlimit = -2 WHERE datname = $1", [name]),
    );

    await ensureDatabase(name);

    expect(await ping()).toBe(1);
  });
});
