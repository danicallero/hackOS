import pg from "pg";
import { expect, it } from "vitest";
import { databaseUrl, resetScratchDatabase } from "./test-database.js";
import { TEST_DATABASE_URL } from "./test-env.js";

const name = `${decodeURIComponent(new URL(TEST_DATABASE_URL).pathname.slice(1))}_scratch`;

it("reuses a scratch database without carrying schema state into the next test (H53)", async () => {
  await resetScratchDatabase(name);
  const client = new pg.Client({ connectionString: databaseUrl(name) });
  await client.connect();
  try {
    await client.query("CREATE TABLE public.test_state (id int)");
    await resetScratchDatabase(name);
    const { rows } = await client.query("SELECT to_regclass('public.test_state') AS leftover");
    expect(rows).toEqual([{ leftover: null }]);
    await client.query("CREATE TABLE public.test_state (id int)");
    await client.query("DROP TABLE public.test_state");
  } finally {
    await client.end();
  }
});
