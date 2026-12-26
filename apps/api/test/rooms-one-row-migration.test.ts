import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { databaseUrl, resetScratchDatabase } from "./test-database.js";
import { TEST_DATABASE_URL } from "./test-env.js";

/** H29, H35, H46: four tables of one row per room become the room's row, and can go back. */
const databaseName = `${decodeURIComponent(new URL(TEST_DATABASE_URL).pathname.slice(1))}_rooms_one_row`;
const db = join(dirname(fileURLToPath(import.meta.url)), "..", "db");
const name = "1038_rooms_one_row";
const files = {
  migration: join(db, "migrations", `${name}.sql`),
  check: join(db, "planned-stops", `${name}.check.sql`),
  undo: join(db, "planned-stops", `${name}.undo.sql`),
  dropPace: join(db, "migrations", "1042_drop_queue_group_pace.sql"),
};

let client: pg.Client;

async function connect(): Promise<pg.Client> {
  const connection = new pg.Client({ connectionString: databaseUrl(databaseName) });
  await connection.connect();
  return connection;
}

/** All or nothing, as the migration runner and `psql --single-transaction` run them. */
async function run(file: keyof typeof files): Promise<string[]> {
  const notices: string[] = [];
  const listen = (notice: { message?: string }) => notices.push(notice.message ?? "");
  client.on("notice", listen);
  await client.query("BEGIN");
  try {
    await client.query(await readFile(files[file], "utf8"));
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.off("notice", listen);
  }
  return notices;
}

async function check(): Promise<string[]> {
  const results = (await client.query(await readFile(files.check, "utf8"))) as unknown as Array<
    pg.QueryResult<{ line: string }>
  >;
  return results.flatMap((result) => result.rows.map((row) => row.line));
}

async function rows(sql: string): Promise<Array<Record<string, unknown>>> {
  return (await client.query(sql)).rows;
}

/** Everything the previous release reads of a room. */
const previousRooms = () =>
  rows(`SELECT r.id, r.name, r.event_key, r.updated_at, rqs.is_paused, re.enterprise_id,
               re.assigned_at AS company_at, re.assigned_by AS company_by, rqg.queue_group_id,
               rqg.assigned_at AS queue_at, rqg.assigned_by AS queue_by, rqg.max_in_waiting_area
          FROM rooms r JOIN room_queue_state rqs ON rqs.room_id = r.id
          LEFT JOIN room_enterprises re ON re.room_id = r.id
          LEFT JOIN room_queue_groups rqg ON rqg.room_id = r.id ORDER BY r.id`);
const rooms = () =>
  rows(`SELECT id, name, event_key, updated_at, is_paused, enterprise_id,
               enterprise_assigned_at AS company_at, enterprise_assigned_by AS company_by,
               queue_group_id, queue_assigned_at AS queue_at, queue_assigned_by AS queue_by,
               max_in_waiting_area FROM rooms ORDER BY id`);

/** Columns, constraints, indexes, triggers and functions, without the order of the columns. */
const schema = () =>
  rows(`SELECT 'column' AS kind, table_name || '.' || column_name AS name,
               concat_ws(' ', data_type, is_nullable, column_default) AS definition
          FROM information_schema.columns WHERE table_schema = 'public'
        UNION ALL SELECT 'constraint', conrelid::regclass || '.' || conname, pg_get_constraintdef(oid)
          FROM pg_constraint WHERE connamespace = 'public'::regnamespace AND conrelid <> 0
        UNION ALL SELECT 'index', indexname, indexdef FROM pg_indexes WHERE schemaname = 'public'
        UNION ALL SELECT 'trigger', tgrelid::regclass || '.' || tgname, pg_get_triggerdef(oid)
          FROM pg_trigger WHERE NOT tgisinternal
        UNION ALL SELECT 'function', proname, prosrc FROM pg_proc
         WHERE pronamespace = 'public'::regnamespace
        UNION ALL SELECT 'comment', c.relname || '.' || d.objsubid, d.description
          FROM pg_description d JOIN pg_class c ON c.oid = d.objoid AND d.objsubid = 0
         WHERE c.relnamespace = 'public'::regnamespace
        ORDER BY 1, 2, 3`);

/** One company with a queue of its own and one shared by two challenges, and rooms of every kind. */
async function seed(): Promise<void> {
  await client.query(`
    INSERT INTO editions (event_key, name, status) VALUES ('older', 'Older', 'active');
    INSERT INTO users (email, name) VALUES ('desk@example.org', 'Desk');
    INSERT INTO enterprises (name, event_key) VALUES ('One', current_edition()), ('Two', current_edition()), ('Old', 'older');
    INSERT INTO sponsors (enterprise_id, user_id) SELECT e.id, u.id FROM enterprises e, users u;
    INSERT INTO challenges (author, title) SELECT s.id, e.name || ' challenge'
      FROM sponsors s JOIN enterprises e ON e.id = s.enterprise_id;
    INSERT INTO rooms (name, name_i18n, event_key, updated_at) VALUES
      ('Own', '{"en":"Own"}', current_edition(), '2026-01-01Z'), ('Shared', NULL, current_edition(), '2026-01-02Z'),
      ('No queue', NULL, current_edition(), '2026-01-03Z'), ('Bare', NULL, current_edition(), '2026-01-04Z'),
      ('Closed edition', NULL, 'older', '2026-01-05Z');
    INSERT INTO room_queue_state (room_id, is_paused) SELECT id, name <> 'Own' FROM rooms;
    UPDATE rooms SET status = 'active' WHERE name = 'Own';
    ALTER TABLE rooms DISABLE TRIGGER USER;
    UPDATE rooms SET updated_at = '2026-01-06Z';
    ALTER TABLE rooms ENABLE TRIGGER USER;
    INSERT INTO room_enterprises (room_id, enterprise_id, assigned_at, assigned_by)
      SELECT r.id, e.id, '2026-02-01Z', (SELECT id FROM users)
        FROM rooms r JOIN enterprises e ON e.name = CASE WHEN r.name = 'Closed edition' THEN 'Old' ELSE 'One' END
       WHERE r.name <> 'Bare';
    INSERT INTO room_queue_groups (room_id, queue_group_id, assigned_at, max_in_waiting_area)
      SELECT re.room_id, qg.id, '2026-02-02Z', CASE WHEN r.name = 'Own' THEN 0 END
        FROM room_enterprises re JOIN rooms r ON r.id = re.room_id
        JOIN queue_groups qg ON qg.enterprise_id = re.enterprise_id WHERE r.name <> 'No queue';
    INSERT INTO repos (name) VALUES ('Team');
    INSERT INTO queue_entries (challenge_id, repo_id)
      SELECT c.id, r.id FROM challenges c, repos r WHERE c.title = 'One challenge';`);
}

beforeEach(async () => {
  await resetScratchDatabase(databaseName);
  client = await connect();
  const directory = join(db, "migrations");
  await client.query(
    "CREATE TABLE _migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now(), checksum text)",
  );
  for (const file of (await readdir(directory)).filter((f) => f < `${name}.sql`).sort()) {
    await client.query(await readFile(join(directory, file), "utf8"));
  }
  // The baseline leaves the session quieter than the runner's.
  await client.query("RESET ALL");
  await seed();
});

afterEach(async () => {
  await client.end();
});

describe("migration 1038: a room in one row", () => {
  it("copies every room, goes back to the same schema with later writes, and runs again", async () => {
    const before = await previousRooms();
    const schemaBefore = await schema();
    expect(await check()).toEqual([
      "RESULT: the migration would accept this database, with 5 rooms",
    ]);

    await run("migration");
    expect(await rooms()).toEqual(before);
    const migrated = await schema();
    expect(
      await rows(
        `SELECT table_name, column_name FROM information_schema.columns
          WHERE table_schema = 'public' AND (table_name IN ('room_queue_state', 'room_enterprises', 'room_queue_groups')
             OR (table_name, column_name) = ('rooms', 'status'))`,
      ),
    ).toEqual([]);

    await client.query(`
      UPDATE rooms SET is_paused = NOT is_paused WHERE name IN ('Own', 'Bare');
      UPDATE rooms SET enterprise_id = NULL, enterprise_assigned_at = NULL, enterprise_assigned_by = NULL,
             queue_group_id = NULL WHERE name = 'Shared';
      INSERT INTO rooms (name, is_paused, enterprise_id, enterprise_assigned_at, queue_group_id, queue_assigned_at, max_in_waiting_area)
        SELECT 'After', false, enterprise_id, now(), id, now(), 3 FROM queue_groups ORDER BY id LIMIT 1;`);
    const written = await rooms();

    await run("undo");
    expect(await previousRooms()).toEqual(written);
    expect(await schema()).toEqual(schemaBefore);
    expect(
      await rows("SELECT name, status FROM rooms WHERE NOT status = 'paused' ORDER BY id"),
    ).toEqual([
      { name: "Bare", status: "active" },
      { name: "After", status: "active" },
    ]);

    await run("migration");
    expect(await rooms()).toEqual(written);
    expect(await schema()).toEqual(migrated);
  });

  it("drops queue_group_pace() again when the release returns after going back (H38, H39)", async () => {
    const pace = () => rows("SELECT proname FROM pg_proc WHERE proname = 'queue_group_pace'");
    const applied = () => rows("SELECT name FROM _migrations ORDER BY name");
    const names = [`${name}.sql`, "1042_drop_queue_group_pace.sql"];
    const deploy = async () => {
      await run("migration");
      await run("dropPace");
      await client.query("INSERT INTO _migrations (name) SELECT unnest($1::text[])", [names]);
    };

    await deploy();
    expect(await pace()).toEqual([]);

    await run("undo");
    expect(await pace()).toEqual([{ proname: "queue_group_pace" }]);
    expect(await applied()).toEqual([]);

    await deploy();
    expect(await pace()).toEqual([]);
  });

  it("says what it settles without asking", async () => {
    await client.query("UPDATE rooms SET status = 'active' WHERE name = 'Bare'");
    await client.query(
      "DELETE FROM room_queue_state WHERE room_id = (SELECT id FROM rooms WHERE name = 'No queue')",
    );
    const said = [
      expect.stringMatching(/room whose unused status contradicts its pause.*room 4 is paused/),
      expect.stringMatching(/room without a pause state.*room 3/),
    ];
    expect((await check()).slice(0, 2).sort()).toEqual(said);
    expect((await run("migration")).sort()).toEqual(said);
    expect((await rooms()).map((room) => room.is_paused)).toEqual([false, true, true, true, true]);
  });

  it.each([
    [
      "a team in a room",
      `UPDATE queue_entries SET status = 'in_room', assigned_room_id = (SELECT id FROM rooms WHERE name = 'Own')`,
      /team called, in a room or presenting: entry 1 in room 1/,
    ],
    [
      "a queue of another company",
      `UPDATE room_queue_groups SET queue_group_id = (SELECT qg.id FROM queue_groups qg JOIN enterprises e ON e.id = qg.enterprise_id WHERE e.name = 'Two') WHERE room_id = 1`,
      /queue of another company, or without a company: room 1 with queue 2/,
    ],
    [
      "a queue without a company",
      "DELETE FROM room_enterprises WHERE room_id = 2",
      /queue of another company, or without a company: room 2 with queue 1/,
    ],
    [
      "a room with two companies",
      `ALTER TABLE room_enterprises DROP CONSTRAINT room_enterprises_pkey;
       INSERT INTO room_enterprises (room_id, enterprise_id) SELECT 3, id FROM enterprises WHERE name = 'Two'`,
      /two companies, two queues or two pause states: room 3/,
    ],
    [
      "a link to nothing",
      "INSERT INTO room_queue_state (room_id) VALUES (999)",
      /does not exist: pause state of room 999/,
    ],
  ])("refuses %s, changes nothing, and the check says it before", async (_name, sql, message) => {
    // Without triggers and foreign keys, as only a hand-written change could leave it.
    await client.query("SET session_replication_role = replica");
    await client.query(sql);
    await client.query("SET session_replication_role = origin");
    const before = await schema();

    const report = await check();
    expect(report[0]).toMatch(/^STOP: /);
    expect(report[0]).toMatch(message);
    expect(report.at(-1)).toBe("RESULT: the migration would refuse; nothing was changed");
    await expect(run("migration")).rejects.toThrow(message);
    expect(await schema()).toEqual(before);
  });

  it("refuses while a service still holds a connection, and going back too", async () => {
    const service = await connect();
    try {
      await expect(run("migration")).rejects.toThrow("1 other connections use this database");
    } finally {
      await service.end();
    }
    await expect.poll(() => run("migration").then(() => "ran", String)).toBe("ran");
    const migrated = await connect();
    try {
      await expect(run("undo")).rejects.toThrow("1 other connections use this database");
    } finally {
      await migrated.end();
    }
  });

  it("refuses production unless the deploy says that the services are stopped", async () => {
    await client.query("SET hackos.node_env = 'production'");
    await expect(run("migration")).rejects.toThrow("needs a planned stop");
    await client.query("SET hackos.services_stopped = 'on'");
    await run("migration");
  });

  it("asks the same in the check as in the migration", async () => {
    const findings = async (file: string) =>
      (await readFile(file, "utf8"))
        .split("-- begin findings")[1]
        ?.split("-- end findings")[0]
        ?.replace(/\s+/g, " ");
    expect(await findings(files.check)).toBeTruthy();
    expect(await findings(files.check)).toBe(await findings(files.migration));
  });

  it("keeps a room and its queue in one company, and forgets the queue when it goes", async () => {
    await run("migration");
    await expect(
      client.query("UPDATE rooms SET enterprise_id = NULL WHERE name = 'Own'"),
    ).rejects.toMatchObject({ code: "23514", constraint: "rooms_queue_needs_enterprise" });
    await expect(
      client.query(
        "UPDATE rooms SET enterprise_id = (SELECT id FROM enterprises WHERE name = 'Two') WHERE name = 'Own'",
      ),
    ).rejects.toMatchObject({ code: "23503", constraint: "rooms_queue_group_fkey" });

    await client.query("DELETE FROM queue_entries");
    await client.query("DELETE FROM queue_group_challenges WHERE queue_group_id = 1");
    await client.query("DELETE FROM queue_groups WHERE id = 1");
    expect(
      await rows(
        "SELECT enterprise_id, queue_group_id, queue_assigned_at, max_in_waiting_area FROM rooms WHERE name = 'Own'",
      ),
    ).toEqual([
      {
        enterprise_id: 1,
        queue_group_id: null,
        queue_assigned_at: null,
        max_in_waiting_area: null,
      },
    ]);
  });
});
