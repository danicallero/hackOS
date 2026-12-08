/** Scratch PostgreSQL databases for tests, addressed on the test server. */
import pg from "pg";
import { TEST_DATABASE_URL } from "./test-env.js";

export function databaseUrl(name: string): string {
  const url = new URL(TEST_DATABASE_URL);
  url.pathname = `/${name}`;
  return url.toString();
}

export async function withAdmin<T>(fn: (admin: pg.Client) => Promise<T>): Promise<T> {
  const admin = new pg.Client({ connectionString: databaseUrl("postgres") });
  await admin.connect();
  try {
    return await fn(admin);
  } finally {
    await admin.end();
  }
}

export async function ensureDatabase(name: string): Promise<void> {
  const quoted = quoteDatabase(name);
  await withAdmin(async (admin) => {
    const { rows } = await admin.query<{ datconnlimit: number }>(
      "SELECT datconnlimit FROM pg_database WHERE datname = $1",
      [name],
    );
    // -2 marks a half-dropped database: PostgreSQL refuses to connect to it, only to drop it.
    if (rows[0]?.datconnlimit === -2) await admin.query(`DROP DATABASE ${quoted}`);
    else if (rows[0]) return;
    await admin.query(`CREATE DATABASE ${quoted}`);
  });
}

/** H53: schema resets avoid forcing a cluster-wide checkpoint. */
export async function resetScratchDatabase(name: string): Promise<void> {
  await ensureDatabase(name);
  const client = new pg.Client({ connectionString: databaseUrl(name) });
  await client.connect();
  try {
    await client.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  } finally {
    await client.end();
  }
}

export async function dropDatabase(name: string): Promise<void> {
  const quoted = quoteDatabase(name);
  await withAdmin((admin) => admin.query(`DROP DATABASE IF EXISTS ${quoted} WITH (FORCE)`));
}

function quoteDatabase(name: string): string {
  if (!/^[A-Za-z0-9_]+$/.test(name)) throw new Error(`Unsafe test database name: ${name}`);
  return `"${name}"`;
}
