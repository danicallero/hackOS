import pg from "pg";
import { afterAll, beforeEach, expect, vi } from "vitest";
import type { App } from "../src/app.js";
import { pool, withTransaction } from "../src/db/pool.js";

type IdempotencyReplayRequest = {
  method: "POST" | "PUT" | "PATCH" | "DELETE";
  url: string;
  key: string;
  payload?: Record<string, unknown>;
};

type IdempotencyReplayAudit = {
  entityType: string;
  entityId: string | number | ((body: Record<string, unknown>) => string | number);
  action: string;
};

export async function expectIdempotentReplay(
  app: App,
  actorId: number,
  request: IdempotencyReplayRequest,
  expectedStatus: number,
  /** None for a route that leaves no entry (H53). */
  audit?: IdempotencyReplayAudit,
) {
  const injectOptions = {
    method: request.method,
    url: request.url,
    headers: { ...asUser(actorId), "Idempotency-Key": request.key },
    ...(request.payload === undefined ? {} : { payload: request.payload }),
  };
  const first = await app.inject(injectOptions);
  expect(first.statusCode).toBe(expectedStatus);
  const replay = await app.inject(injectOptions);
  expect(replay.statusCode).toBe(expectedStatus);
  expect(replay.headers["idempotency-replayed"]).toBe("true");
  expect(replay.json()).toEqual(first.json());

  if (!audit) return first;
  const body = first.json() as Record<string, unknown>;
  const entityId = typeof audit.entityId === "function" ? audit.entityId(body) : audit.entityId;
  const { rowCount } = await pool.query(
    `SELECT 1 FROM audit_log
      WHERE actor_id = $1 AND entity_type = $2 AND entity_id = $3 AND action = $4`,
    [actorId, audit.entityType, String(entityId), audit.action],
  );
  expect(rowCount).toBe(1);
  return first;
}

/** Keeps the schema; inserts the default current edition and its default settings rows. */
export async function truncateAll(): Promise<void> {
  resetStatement ??= await buildResetStatement();
  await resetTables(resetStatement);
  // As after a fresh install: one current edition that nobody has named. The editions trigger
  // seeds the six per-edition settings tables with id = 1.
  await pool.query(
    `INSERT INTO editions (event_key, name, name_is_placeholder, status, is_current, google_class_per_edition)
     VALUES ('default', 'default', true, 'active', true, false)`,
  );
  // Direct SQL seeding emits no event, so shared read caches must not outlive the data.
  const { invalidateSharedCache } = await import("../src/lib/shared-cache.js");
  await Promise.all(
    ["gallery", "content", "public-content", "tv"].map((namespace) =>
      invalidateSharedCache(namespace),
    ),
  );
}

/** Makes another edition the current one, creating it if needed. */
export async function makeCurrentEdition(eventKey: string, name = eventKey): Promise<void> {
  await pool.query("UPDATE editions SET is_current = false WHERE is_current");
  await pool.query(
    `INSERT INTO editions (event_key, name, status, is_current, google_class_per_edition)
     VALUES ($1, $2, 'active', true, false)
     ON CONFLICT (event_key) DO UPDATE SET is_current = true`,
    [eventKey, name],
  );
}

let resetStatement: string | undefined;

const DEADLOCK_DETECTED = "40P01";

/**
 * `inject()` resolves before the `onResponse` hooks finish, so their reads can still hold some of
 * the tables the reset locks. Postgres aborts one side of that cycle; the reset starts over.
 */
async function resetTables(statement: string, attempts = 5): Promise<void> {
  try {
    await pool.query(statement);
  } catch (error) {
    if (attempts === 1 || (error as { code?: string }).code !== DEADLOCK_DETECTED) throw error;
    await resetTables(statement, attempts - 1);
  }
}

/**
 * Empties only the tables a test wrote to: TRUNCATE rewrites the files of all of them, which took
 * longer than most tests. The lock waits for writes still in flight, as TRUNCATE did. The schema is
 * immutable during a test process, so the statement is built once.
 */
async function buildResetStatement(): Promise<string> {
  const { rows } = await pool.query<{ name: string; sequences: string[] }>(
    `WITH emptied AS (
       SELECT c.oid FROM pg_class c
        WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
          AND c.relname NOT IN ('_migrations', 'certificate_types')
     )
     SELECT emptied.oid::regclass::text AS name,
            ARRAY(SELECT s.oid::regclass::text FROM pg_depend d JOIN pg_class s ON s.oid = d.objid
                   WHERE d.refobjid = emptied.oid AND d.classid = 'pg_class'::regclass
                     AND d.deptype IN ('a', 'i') AND s.relkind = 'S') AS sequences
       FROM emptied ORDER BY 1`,
  );
  const names = rows.map((row) => row.name);
  const sequences = rows.flatMap((row) => row.sequences);
  return `DO $reset$
    DECLARE target text;
    BEGIN
      LOCK TABLE ${names.join(", ")} IN ACCESS EXCLUSIVE MODE;
      SET LOCAL session_replication_role = replica;
      UPDATE certificate_types SET demo_challenge_id = NULL WHERE demo_challenge_id IS NOT NULL;
      FOR target IN ${names
        .map((name) => `SELECT '${name}' WHERE EXISTS (SELECT 1 FROM ${name})`)
        .join(" UNION ALL ")}
      LOOP EXECUTE 'DELETE FROM ' || target; END LOOP;
      PERFORM setval(s.seqrelid, s.seqstart, false) FROM pg_sequence s
        WHERE s.seqrelid = ANY ('{${sequences.join(",")}}'::regclass[])
          AND pg_sequence_last_value(s.seqrelid) IS NOT NULL;
    END $reset$`;
}

/** The database refuses to change what an entry says, so a test that ages one goes around it (H53). */
export async function ageAuditEntry(id: number, interval: string): Promise<void> {
  await withTransaction(async (client) => {
    await client.query("SET LOCAL session_replication_role = replica");
    await client.query("UPDATE audit_log SET created_at = now() - $2::interval WHERE id = $1", [
      id,
      interval,
    ]);
  });
}

export async function createUser(
  overrides: Partial<{ email: string; name: string; emailVerified: boolean }> = {},
): Promise<number> {
  const email = overrides.email ?? `user-${crypto.randomUUID()}@test.local`;
  const { rows } = await pool.query(
    `INSERT INTO users (email, name, email_verified) VALUES ($1, $2, $3) RETURNING id`,
    [email, overrides.name ?? "Test User", overrides.emailVerified ?? true],
  );
  return rows[0].id;
}

/** H8, #714 */
export async function authorizationContextFor(userId: number) {
  const { createAuthorizationContext } = await import("../src/lib/capabilities.js");
  return createAuthorizationContext(userId);
}

const ACTOR_POSITIONS_FROM = 500_000_000;

/**
 * Role positions must be unique. H8: nobody hands out a role above their own, so the role of
 * createUserWithCapabilities always sits above those of createRole.
 */
function randomRolePosition(from = 1_000_000): number {
  return from + Math.floor(Math.random() * 499_000_000);
}

type SeedKey = "mentor" | "participant" | "sponsor" | "volunteer";
const ATTENDEE_ROLE_NAMES = { mentor: "Mentor", participant: "Participant" } as const;

export async function createRole(
  capabilities: string[] = [],
  overrides: Partial<{
    name: string;
    isVisible: boolean;
    eventAccess: boolean;
    isProtected: boolean;
    isSeeded: boolean;
    seedKey: SeedKey;
    position: number;
  }> = {},
): Promise<number> {
  const name = overrides.name ?? `test-role-${crypto.randomUUID()}`;
  const { rows } = await pool.query(
    `INSERT INTO roles (name, position, is_visible, event_access, is_protected, is_seeded, seed_key)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [
      name,
      overrides.position ?? randomRolePosition(),
      overrides.isVisible ?? true,
      overrides.eventAccess ?? true,
      overrides.isProtected ?? false,
      overrides.isSeeded ?? overrides.seedKey !== undefined,
      overrides.seedKey ?? null,
    ],
  );
  const roleId = rows[0].id;
  for (const capability of capabilities) {
    await pool.query(
      `INSERT INTO role_capabilities (role_id, capability, state) VALUES ($1, $2, 'allow')`,
      [roleId, capability],
    );
  }
  return roleId;
}

/**
 * truncateAll wipes seed data, so tests of seed-diff and reset-to-default recreate the seeded
 * snapshot.
 */
export async function seedRoleDefaults(
  roleId: number,
  capabilities: Record<string, "allow">,
  eventAccess = true,
): Promise<void> {
  await pool.query(
    `INSERT INTO role_seed_defaults (role_id, capabilities, event_access) VALUES ($1, $2, $3)`,
    [roleId, JSON.stringify(capabilities), eventAccess],
  );
}

export async function assignRole(
  userId: number,
  roleId: number,
  assignedBy?: number,
): Promise<void> {
  await pool.query(
    `INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, $3)
     ON CONFLICT DO NOTHING`,
    [userId, roleId, assignedBy ?? null],
  );
}

/** H8: the default role behind an attendee category; truncateAll leaves none. */
export async function attendeeRoleId(category: "mentor" | "participant"): Promise<number> {
  const { rows } = await pool.query(
    `SELECT id FROM roles WHERE seed_key = $1 AND deleted_at IS NULL`,
    [category],
  );
  return (
    rows[0]?.id ??
    (await createRole([], { name: ATTENDEE_ROLE_NAMES[category], seedKey: category }))
  );
}

/** H8: assignAttendeeRole and review fixtures fail without both. */
export async function seedAttendeeRoles(): Promise<void> {
  await attendeeRoleId("mentor");
  await attendeeRoleId("participant");
}

export async function grantAttendeeRole(
  userId: number,
  category: "mentor" | "participant",
  assignedBy?: number,
): Promise<void> {
  await seedAttendeeRoles();
  await assignRole(userId, await attendeeRoleId(category), assignedBy);
}

export async function createUserWithCapabilities(capabilities: string[]): Promise<number> {
  const userId = await createUser();
  const roleId = await createRole(capabilities, {
    position: randomRolePosition(ACTOR_POSITIONS_FROM),
  });
  await assignRole(userId, roleId);
  return userId;
}

/** H54: direct SQL fixtures must create the snapshot production writes with every application. */
export async function ensureApplicationFormVersion(applicationId: number): Promise<number> {
  const { rows: existing } = await pool.query(
    `SELECT fv.id
       FROM application_form_versions fv
       JOIN applications a ON a.id = fv.application_id
      WHERE fv.application_id = $1
        AND fv.version = a.current_form_version
      LIMIT 1`,
    [applicationId],
  );
  if (existing[0]?.id != null) return existing[0].id;

  const { rows } = await pool.query(
    `INSERT INTO application_form_versions (application_id, version, template, sections)
     SELECT id, current_form_version, template, sections
       FROM applications
      WHERE id = $1
     ON CONFLICT (application_id, version) DO NOTHING
     RETURNING id`,
    [applicationId],
  );
  if (rows[0]?.id != null) return rows[0].id;

  const { rows: afterConflict } = await pool.query(
    `SELECT fv.id
       FROM application_form_versions fv
       JOIN applications a ON a.id = fv.application_id
      WHERE fv.application_id = $1
        AND fv.version = a.current_form_version
      LIMIT 1`,
    [applicationId],
  );
  if (afterConflict[0]?.id == null) {
    throw new Error(`Expected application ${applicationId} before creating its form snapshot`);
  }
  return afterConflict[0].id;
}

/** H12: a university exists only as a library answer on an application response. */
export async function setUserUniversity(userId: number, universityId: number): Promise<number> {
  const template = [{ key: "university", kind: "university", label: { en: "University" } }];
  const { rows: apps } = await pool.query(
    `INSERT INTO applications (name, template) VALUES ('University form', $1::jsonb) RETURNING id`,
    [JSON.stringify(template)],
  );
  const versionId = await ensureApplicationFormVersion(apps[0].id);
  const { rows } = await pool.query(
    `INSERT INTO application_responses (user_id, application_id, application_form_version_id, responses)
     VALUES ($1, $2, $3, $4::jsonb) RETURNING id`,
    [userId, apps[0].id, versionId, JSON.stringify({ university: universityId })],
  );
  return rows[0].id;
}

export function asUser(userId: number): Record<string, string> {
  return { "x-test-user-id": String(userId) };
}

/** The caller closes it in afterAll. */
export async function buildTestApp(): Promise<App> {
  const { buildApp } = await import("../src/app.js");
  return buildApp();
}

/** #1133: the app is built on first use. */
export function useTestApp(): () => Promise<App> {
  let app: App | undefined;

  beforeEach(async () => {
    await truncateAll();
    const { valkey } = await import("../src/lib/valkey.js");
    await valkey.flushdb();
  });

  afterAll(async () => {
    await app?.close();
    const { stopQueues } = await import("../src/lib/queues.js");
    const { closeValkey } = await import("../src/lib/valkey.js");
    await stopQueues();
    await closeValkey();
    await pool.end();
  });

  return async () => {
    app ??= await buildTestApp();
    return app;
  };
}

export async function countQueries(work: () => Promise<unknown>): Promise<number> {
  const spy = vi.spyOn(pg.Client.prototype, "query");
  try {
    await work();
    return spy.mock.calls.length;
  } finally {
    spy.mockRestore();
  }
}

/** 19 February of next year, 18:00 in Spain: always to come, and always in winter time. */
export function futureWinterStart(): Date {
  return new Date(Date.UTC(new Date().getUTCFullYear() + 1, 1, 19, 17));
}
