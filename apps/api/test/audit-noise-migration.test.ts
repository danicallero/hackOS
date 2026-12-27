import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { expect, it } from "vitest";
import { databaseUrl, resetScratchDatabase } from "./test-database.js";
import { TEST_DATABASE_URL } from "./test-env.js";

const databaseName = `${decodeURIComponent(new URL(TEST_DATABASE_URL).pathname.slice(1))}_audit_noise`;
const directory = join(dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");
const target = "1049_drop_audit_noise.sql";

it("deletes only the entries nobody needs, and protects the log again (H53)", async () => {
  await resetScratchDatabase(databaseName);
  const client = new pg.Client({ connectionString: databaseUrl(databaseName) });
  await client.connect();
  try {
    const files = (await readdir(directory)).filter((name) => name < target).sort();
    for (const name of files) await client.query(await readFile(join(directory, name), "utf8"));
    await client.query(
      `INSERT INTO audit_log (entity_type, entity_id, action, before, created_at)
       SELECT entity_type, entity_id, action, before::jsonb, created_at::timestamptz
         FROM (VALUES
           ('event_config', 'noise', 'tv_mode_changed', NULL, '2026-12-01 10:00Z'),
           ('event_config', 'kept', 'updated', NULL, '2026-12-01 10:00Z'),
           ('presence', 'noise', 'event_end_auto_exit', NULL, '2026-12-01 10:00Z'),
           ('presence', 'kept', 'edit_time_log', NULL, '2026-12-01 10:00Z'),
           ('room', 'noise', 'take_scoring', '{"scorerId": null}', '2026-12-01 10:00Z'),
           ('room', 'kept', 'take_scoring', '{"scorerId": 4}', '2026-12-01 10:00Z'),
           ('queue_draw', 'kept', 'draw', NULL, '2026-12-01 11:00Z'),
           ('queue_entry', 'noise', 'enqueue', NULL, '2026-12-01 11:00Z'),
           ('queue_entry', 'kept', 'enqueue', NULL, '2026-12-01 12:00Z'),
           ('queue_entry', 'kept', 'call_next', NULL, '2026-12-01 11:00Z')
         ) AS entry (entity_type, entity_id, action, before, created_at)`,
    );
    await client.query("BEGIN");
    await client.query(await readFile(join(directory, target), "utf8"));
    await client.query("COMMIT");

    const { rows } = await client.query<{ entry: string }>(
      `SELECT entity_id || ' ' || entity_type || '/' || action AS entry FROM audit_log ORDER BY id`,
    );
    expect(rows.map(({ entry }) => entry)).toEqual([
      "kept event_config/updated",
      "kept presence/edit_time_log",
      "kept room/take_scoring",
      "kept queue_draw/draw",
      "kept queue_entry/enqueue",
      "kept queue_entry/call_next",
    ]);
    await expect(client.query("DELETE FROM audit_log")).rejects.toThrow("cannot be deleted");
  } finally {
    await client.end();
  }
});
