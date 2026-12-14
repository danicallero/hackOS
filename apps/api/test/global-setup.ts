/**
 * Runs once per `vitest` invocation, BEFORE test env vars from setup.ts:
 * wipes hackos_test and re-applies every migration, so tests always run on
 * the exact schema in db/migrations. Requires docker compose infra
 * (`pnpm infra:up` at the repo root).
 */
import pg from "pg";
import { migrate } from "../scripts/migrate.js";
import { dropDatabase, ensureDatabase } from "./test-database.js";
import { TEST_DATABASE_URL } from "./test-env.js";

export default async function globalSetup(): Promise<void | (() => Promise<void>)> {
  const databaseName = decodeURIComponent(new URL(TEST_DATABASE_URL).pathname.slice(1));
  try {
    await ensureDatabase(databaseName);
  } catch (err) {
    throw unreachable(err);
  }
  const client = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  await client.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await client.end();
  await migrate(TEST_DATABASE_URL);

  if (process.env.TEST_DATABASE_EPHEMERAL === "true") return () => dropDatabase(databaseName);
}

function unreachable(err: unknown): Error {
  return new Error(
    `Cannot reach the test database at ${TEST_DATABASE_URL}. ` +
      `Start local infra first: pnpm infra:up (repo root). (${(err as Error).message})`,
  );
}
