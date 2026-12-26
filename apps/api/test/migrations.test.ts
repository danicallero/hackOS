import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { describe, expect, it } from "vitest";
import { migrate, migrationChecksum, validateMigrationFilenames } from "../scripts/migrate.js";
import { renderSchemaDbml } from "../scripts/schema-dbml.js";
import { databaseUrl, resetScratchDatabase } from "./test-database.js";
import { TEST_DATABASE_URL } from "./test-env.js";

// H53: reusing the database avoids a cluster-wide checkpoint between test runs.
const databaseName = `${decodeURIComponent(new URL(TEST_DATABASE_URL).pathname.slice(1))}_migrations`;
const scratchUrl = databaseUrl(databaseName);

async function migrateFreshDatabase(): Promise<void> {
  await resetScratchDatabase(databaseName);
  await migrate(scratchUrl);
}

async function withClient<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: scratchUrl });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

describe("consolidated migration baseline (H1-H59)", () => {
  it("applies the baseline and forward migrations exactly once under concurrency", async () => {
    const names = (
      await readdir(join(dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations"))
    )
      .filter((name) => name.endsWith(".sql"))
      .sort();
    expect(names[0]).toBe("0001_hackos_baseline.sql");
    validateMigrationFilenames(names);

    await resetScratchDatabase(databaseName);
    const results = await Promise.all([migrate(scratchUrl), migrate(scratchUrl)]);
    expect(results.filter((result) => result.length > 0)).toEqual([names]);
    const ledger = await withClient((client) =>
      client.query<{ name: string }>("SELECT name FROM _migrations ORDER BY name"),
    );
    expect(ledger.rows.map((row) => row.name)).toEqual(names);
  });

  it("matches the checked-in ERD and retains the required relational boundaries", async () => {
    await migrateFreshDatabase();
    const [dbml, committed, contract] = await Promise.all([
      renderSchemaDbml(scratchUrl),
      readFile(join(dirname(fileURLToPath(import.meta.url)), "..", "db", "schema.dbml"), "utf8"),
      withClient(async (client) => {
        const tables = await client.query<{ name: string | null }>(
          `SELECT to_regclass(name) AS name
             FROM unnest($1::text[]) AS names(name)`,
          [
            [
              "public.roles",
              "public.user_roles",
              "public.application_form_versions",
              "public.queue_groups",
              "public.queue_entries",
              "public.scanner_revoked_badges",
              "public.statistics_scope_panel_role_access",
            ],
          ],
        );
        const defaults = await client.query<{
          roles: string;
          current_editions: string;
          queue_settings: string;
        }>(
          `SELECT
             (SELECT count(*)::text FROM roles) AS roles,
             (SELECT count(*)::text FROM editions WHERE is_current) AS current_editions,
             (SELECT count(*)::text FROM queue_settings) AS queue_settings`,
        );
        return { tables: tables.rows, defaults: defaults.rows[0] };
      }),
    ]);

    expect(dbml).toBe(committed);
    expect(contract.tables.map((table) => table.name)).toEqual([
      "roles",
      "user_roles",
      "application_form_versions",
      "queue_groups",
      "queue_entries",
      "scanner_revoked_badges",
      "statistics_scope_panel_role_access",
    ]);
    expect(contract.defaults).toEqual({
      roles: "13",
      current_editions: "1",
      queue_settings: "1",
    });
  });

  it("is a no-op after the first apply and protects its ledger checksum", async () => {
    await migrateFreshDatabase();
    await expect(migrate(scratchUrl)).resolves.toEqual([]);
    const original = await withClient((client) =>
      client.query<{ checksum: string }>("SELECT checksum FROM _migrations WHERE name = $1", [
        "0001_hackos_baseline.sql",
      ]),
    );
    await withClient((client) =>
      client.query("UPDATE _migrations SET checksum = $1 WHERE name = $2", [
        "deadbeef",
        "0001_hackos_baseline.sql",
      ]),
    );
    await expect(migrate(scratchUrl)).rejects.toThrow(
      /Migration checksum mismatch for "0001_hackos_baseline\.sql"/,
    );
    await withClient((client) =>
      client.query("UPDATE _migrations SET checksum = $1 WHERE name = $2", [
        original.rows[0]?.checksum,
        "0001_hackos_baseline.sql",
      ]),
    );
  });

  it("lets an older image start after a newer release applied extra migrations", async () => {
    await migrateFreshDatabase();
    await withClient((client) =>
      client.query("INSERT INTO _migrations (name, checksum) VALUES ($1, $2)", [
        "9999_from_a_newer_release.sql",
        "feedface",
      ]),
    );
    try {
      await expect(migrate(scratchUrl)).resolves.toEqual([]);
      await withClient((client) =>
        client.query("UPDATE _migrations SET name = $1 WHERE name = $2", [
          "0001_retired_lineage.sql",
          "0001_hackos_baseline.sql",
        ]),
      );
      await expect(migrate(scratchUrl)).rejects.toThrow(
        /Migration ledger contains "0001_retired_lineage\.sql"/,
      );
    } finally {
      await withClient(async (client) => {
        await client.query("UPDATE _migrations SET name = $1 WHERE name = $2", [
          "0001_hackos_baseline.sql",
          "0001_retired_lineage.sql",
        ]);
        await client.query("DELETE FROM _migrations WHERE name = $1", [
          "9999_from_a_newer_release.sql",
        ]);
      });
    }
  });

  it("moves the waiting capacity to queues and rooms without changing any room's (H29, H46)", async () => {
    const directory = join(dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");
    const target = "1027_waiting_room_capacity.sql";
    const earlier = (await readdir(directory)).filter((name) => name < target).sort();
    await resetScratchDatabase(databaseName);

    await withClient(async (client) => {
      for (const name of earlier) await client.query(await readFile(join(directory, name), "utf8"));
      // `queue`: the queue's own value; `rooms`: each room's, as the previous release saved them.
      const cases = [
        { name: "same", challenges: [4], queue: null, rooms: [4, 4] },
        { name: "different", challenges: [3], queue: null, rooms: [3, 1, 0] },
        { name: "shared", challenges: [2, 5], queue: null, rooms: [2, 5] },
        { name: "shared with a value", challenges: [6, 6], queue: 6, rooms: [6, 2] },
        { name: "without rooms", challenges: [0], queue: null, rooms: [] },
      ];
      for (const { name, challenges, queue, rooms } of cases) {
        await client.query(
          `WITH company AS (INSERT INTO enterprises (name) VALUES ($1) RETURNING id)
           INSERT INTO sponsors (enterprise_id) SELECT id FROM company`,
          [name],
        );
        for (const capacity of challenges) {
          await client.query(
            `INSERT INTO challenges (author, title, max_in_waiting_area)
             SELECT s.id, $1, $2 FROM sponsors s JOIN enterprises e ON e.id = s.enterprise_id
              WHERE e.name = $1`,
            [name, capacity],
          );
        }
        const { rows: groups } = await client.query(
          `UPDATE queue_group_challenges qgc
              SET queue_group_id = (SELECT min(queue_group_id) FROM queue_group_challenges o
                                      JOIN challenges oc ON oc.id = o.challenge_id
                                     WHERE oc.title = $1)
             FROM challenges c WHERE c.id = qgc.challenge_id AND c.title = $1
           RETURNING qgc.queue_group_id`,
          [name],
        );
        const groupId = groups[0].queue_group_id;
        await client.query(
          `UPDATE queue_groups SET max_in_waiting_area = $2, display_name = $3 WHERE id = $1`,
          [groupId, queue, name],
        );
        for (const [index, capacity] of rooms.entries()) {
          const { rows } = await client.query(`INSERT INTO rooms (name) VALUES ($1) RETURNING id`, [
            `${name} ${index}`,
          ]);
          const roomId = rows[0].id;
          await client.query(
            `INSERT INTO room_enterprises (room_id, enterprise_id)
             SELECT $1, enterprise_id FROM queue_groups WHERE id = $2`,
            [roomId, groupId],
          );
          await client.query(
            `INSERT INTO room_queue_state (room_id, max_in_waiting_area) VALUES ($1, $2)`,
            [roomId, capacity],
          );
          await client.query(
            `INSERT INTO room_queue_groups (room_id, queue_group_id) VALUES ($1, $2)`,
            [roomId, groupId],
          );
        }
      }
      const effective = (capacity: string) =>
        client.query(
          `SELECT rm.name, ${capacity} AS capacity
             FROM room_queue_groups rqg
             JOIN rooms rm ON rm.id = rqg.room_id
             JOIN queue_groups qg ON qg.id = rqg.queue_group_id
             JOIN room_queue_state rqs ON rqs.room_id = rqg.room_id
            ORDER BY rm.name`,
        );
      const before = await effective("COALESCE(qg.max_in_waiting_area, rqs.max_in_waiting_area)");
      expect(before.rows).toHaveLength(9);

      await client.query(await readFile(join(directory, target), "utf8"));

      const after = await effective("COALESCE(rqg.max_in_waiting_area, qg.max_in_waiting_area)");
      expect(after.rows).toEqual(before.rows);
      const { rows: queues } = await client.query(
        `SELECT qg.display_name AS name, qg.max_in_waiting_area AS capacity,
                array_remove(array_agg(rqg.max_in_waiting_area ORDER BY rqg.room_id), NULL) AS own
           FROM queue_groups qg LEFT JOIN room_queue_groups rqg ON rqg.queue_group_id = qg.id
          WHERE EXISTS (SELECT 1 FROM queue_group_challenges c WHERE c.queue_group_id = qg.id)
          GROUP BY qg.id ORDER BY qg.id`,
      );
      expect(queues).toEqual([
        { name: "same", capacity: 4, own: [] },
        { name: "different", capacity: 3, own: [1, 0] },
        { name: "shared", capacity: 5, own: [2] },
        { name: "shared with a value", capacity: 6, own: [] },
        { name: "without rooms", capacity: 0, own: [] },
      ]);

      // What the previous release still writes while it serves, or after a rollback.
      await client.query(`UPDATE challenges SET max_in_waiting_area = 7 WHERE title = 'same'`);
      await client.query(`UPDATE challenges SET max_in_waiting_area = 7 WHERE title = 'shared'`);
      const { rows: edited } = await client.query(
        `SELECT display_name AS name, max_in_waiting_area AS capacity FROM queue_groups
          WHERE display_name IN ('same', 'shared')
            AND EXISTS (SELECT 1 FROM queue_group_challenges c WHERE c.queue_group_id = queue_groups.id)
          ORDER BY id`,
      );
      expect(edited).toEqual([
        { name: "same", capacity: 7 },
        { name: "shared", capacity: 5 },
      ]);
      await client.query(
        `DELETE FROM room_queue_groups USING rooms WHERE rooms.id = room_id AND rooms.name = 'same 1'`,
      );
      await client.query(
        `UPDATE room_queue_state SET max_in_waiting_area = 1
          WHERE room_id IN (SELECT id FROM rooms WHERE name IN ('same 0', 'different 0'))`,
      );
      const { rows: desk } = await client.query(
        `SELECT display_name AS name, max_in_waiting_area AS capacity FROM queue_groups
          WHERE display_name IN ('same', 'different') ORDER BY id`,
      );
      expect(desk).toEqual([
        { name: "same", capacity: 1 },
        { name: "different", capacity: 3 },
      ]);
    });
  });

  // "seedless": a seeded role was deleted by hand, so 1025 cannot trust the order.
  it.each([
    { name: "Hacker", seedless: false, kind: "participant" },
    { name: "Participant", seedless: false, kind: "participant" },
    { name: "Asistente", seedless: false, kind: "participant" },
    { name: "Hacker", seedless: true, kind: "participant" },
    { name: "Asistente", seedless: true, kind: "staff" },
  ])("recognises participants of a role called $name (seed missing: $seedless) after the upgrade (H8, H55)", async ({
    name,
    seedless,
    kind,
  }) => {
    const directory = join(dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");
    const files = (await readdir(directory)).filter((file) => file.endsWith(".sql")).sort();
    const separation = files.indexOf("1025_role_separation.sql");
    const apply = async (client: pg.Client, names: string[]) => {
      for (const file of names) await client.query(await readFile(join(directory, file), "utf8"));
      await client.query("SET search_path = public");
    };
    await resetScratchDatabase(databaseName);

    await withClient(async (client) => {
      await apply(client, files.slice(0, separation));
      await client.query(`UPDATE roles SET name = $1 WHERE name = 'Participant'`, [name]);
      if (seedless) {
        await client.query(
          `DELETE FROM role_seed_defaults WHERE role_id = (SELECT id FROM roles WHERE name = 'Technical Team')`,
        );
        await client.query(`DELETE FROM roles WHERE name = 'Technical Team'`);
      }
      await client.query(
        `WITH people AS (INSERT INTO users (email, name) VALUES ('a@test.local', $1), ('b@test.local', 'Hacker Experience')
                         RETURNING id, name)
         INSERT INTO user_roles (user_id, role_id) SELECT p.id, r.id FROM people p JOIN roles r USING (name)`,
        [name],
      );
      const columns = () =>
        client.query(
          `SELECT column_name FROM information_schema.columns
            WHERE table_name = 'event_attendance_kinds' ORDER BY ordinal_position`,
        );
      const before = await columns();
      await apply(client, files.slice(separation));

      const { rows } = await client.query(
        `SELECT u.email, k.kind FROM event_attendance_kinds k JOIN users u ON u.id = k.user_id ORDER BY u.email`,
      );
      expect(rows).toEqual([
        { email: "a@test.local", kind },
        { email: "b@test.local", kind: "staff" },
      ]);
      expect((await columns()).rows).toEqual(before.rows);
    });
  });

  it("recognises default roles by their key, never by name, in views and functions (H8)", async () => {
    await migrateFreshDatabase();
    const { rows } = await withClient((client) =>
      client.query(
        `WITH objects AS (
           SELECT viewname AS object, definition FROM pg_views WHERE schemaname = 'public'
           UNION ALL
           SELECT proname, prosrc FROM pg_proc WHERE pronamespace = 'public'::regnamespace
         ), names AS (
           SELECT name FROM roles WHERE is_seeded
           UNION SELECT unnest(ARRAY['Participant', 'Day Staff', 'Operations Team'])
         )
         SELECT o.object, n.name FROM objects o JOIN names n
             ON position('''' || n.name || '''' IN o.definition) > 0`,
      ),
    );
    expect(rows).toEqual([]);
  });

  it("leaves users.anonymized_at to the column alone, so dropping it is one line (H54)", async () => {
    await migrateFreshDatabase();
    await withClient(async (client) => {
      const { rows } = await client.query(
        `SELECT proname AS object FROM pg_proc
          WHERE pronamespace = 'public'::regnamespace AND prosrc ~ 'anonymized_at'`,
      );
      expect(rows).toEqual([]);
      await client.query("BEGIN");
      await client.query("ALTER TABLE users DROP COLUMN IF EXISTS anonymized_at");
      await client.query("ROLLBACK");
    });
  });

  it("rejects duplicate numeric prefixes", () => {
    expect(() => validateMigrationFilenames(["0701_a.sql", "0701_b.sql"])).toThrow(
      /Duplicate migration sequence 0701/,
    );
  });

  it("uses a deterministic SHA-256 checksum", () => {
    expect(migrationChecksum("select 1;")).toBe(
      "354b7196c9ba5fb4b21cf615bb6ec4cd5c07503c34229feef033fc081a8c03f4",
    );
  });
});
