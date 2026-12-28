import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { databaseUrl, resetScratchDatabase } from "./test-database.js";
import { TEST_DATABASE_URL } from "./test-env.js";

const directory = join(dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");

/** A database holding every migration before `target`, which `migrate` then applies. */
export async function databaseBefore(suffix: string, target: string) {
  const name = `${decodeURIComponent(new URL(TEST_DATABASE_URL).pathname.slice(1))}_${suffix}`;
  await resetScratchDatabase(name);
  const client = new pg.Client({ connectionString: databaseUrl(name) });
  await client.connect();
  for (const file of (await readdir(directory)).filter((entry) => entry < target).sort()) {
    await client.query(await readFile(join(directory, file), "utf8"));
  }
  await client.query("RESET ALL");

  const migrate = async (): Promise<void> => {
    await client.query("BEGIN");
    try {
      await client.query(await readFile(join(directory, target), "utf8"));
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    }
  };
  return { client, migrate };
}
