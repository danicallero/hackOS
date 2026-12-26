import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TEST_DATABASE_URL } from "../test-env.js";

/** H8 */

const directory = new URL("../../db/migrations/", import.meta.url);
const target = "1025_role_separation.sql";
const sql = (file: string) => readFileSync(new URL(file, directory), "utf8");
const database = `hackos_role_separation_${process.pid}_${randomUUID().replaceAll("-", "")}`;
const admin = new pg.Client({ connectionString: TEST_DATABASE_URL });
let db: pg.Client;

beforeAll(async () => {
  await admin.connect();
  await admin.query(`CREATE DATABASE ${database}`);
  const url = new URL(TEST_DATABASE_URL);
  url.pathname = `/${database}`;
  db = new pg.Client({ connectionString: url.toString() });
  await db.connect();
  for (const file of readdirSync(directory).sort()) {
    if (file.endsWith(".sql") && file < target) await db.query(sql(file));
  }
  // Some migrations clear the search path for the whole session.
  await db.query("SET search_path = public");
});

afterAll(async () => {
  await db?.end();
  await admin.query(`DROP DATABASE IF EXISTS ${database}`);
  await admin.end();
});

const allowed = async (name: string) =>
  (
    await db.query<{ capability: string }>(
      `SELECT rc.capability FROM role_capabilities rc JOIN roles r ON r.id = rc.role_id
        WHERE r.name = $1 ORDER BY 1`,
      [name],
    )
  ).rows.map((row) => row.capability);

async function person(email: string, ...roles: string[]): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    `INSERT INTO users (email, name) VALUES ($1, $1) RETURNING id`,
    [email],
  );
  for (const role of roles)
    await db.query(
      `INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE name = $2`,
      [rows[0]?.id, role],
    );
  return rows[0]?.id as number;
}

const rolesOf = async (userId: number) =>
  (
    await db.query<{ name: string }>(
      `SELECT r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id
        WHERE ur.user_id = $1 ORDER BY 1`,
      [userId],
    )
  ).rows.map((row) => row.name);

describe("1025_role_separation on an installation already in use", () => {
  let reviewer: number;
  let organizer: number;

  beforeAll(async () => {
    for (const [from, to] of [
      ["Participant", "Hacker"],
      ["Mentor", "Guide"],
      ["Sponsor", "Partner"],
    ])
      await db.query(`UPDATE roles SET name = $2 WHERE name = $1`, [from, to]);
    // What a rename did to an early database: 0901 granted help desk by name and missed the role.
    await db.query(
      `DELETE FROM role_capabilities rc USING roles r
        WHERE r.id = rc.role_id AND r.name = 'Hacker' AND rc.capability = 'helpdesk:request'`,
    );
    await db.query(
      `UPDATE role_seed_defaults d SET capabilities = d.capabilities - 'helpdesk:request'
         FROM roles r WHERE r.id = d.role_id AND r.name = 'Hacker'`,
    );
    await db.query(
      `DELETE FROM role_capabilities rc USING roles r
        WHERE r.id = rc.role_id AND r.name = 'Judging Team' AND rc.capability = 'judge:panel'`,
    );
    reviewer = await person("reviewer@test.local", "Organizer");
    organizer = await person("organizer@test.local", "Organizer");
    await person("press@test.local", "Media / Comms");
    const applicant = await person("applicant@test.local", "Hacker");
    const { rows } = await db.query<{ id: number }>(
      `INSERT INTO applications (name, template, capacity) VALUES ('Form', '[]', 10) RETURNING id`,
    );
    const { rows: responses } = await db.query<{ id: number }>(
      `WITH version AS (
         INSERT INTO application_form_versions (application_id, version, template, sections)
         SELECT id, current_form_version, template, sections FROM applications WHERE id = $1
         ON CONFLICT (application_id, version) DO UPDATE SET template = EXCLUDED.template
         RETURNING id
       )
       INSERT INTO application_responses
         (application_id, application_form_version_id, user_id, status)
       SELECT $1, id, $2, 'review' FROM version RETURNING id`,
      [rows[0]?.id, applicant],
    );
    await db.query(
      `INSERT INTO applicant_reviews (response_id, author_id, score) VALUES ($1, $2, 4)`,
      [responses[0]?.id, reviewer],
    );
    await db.query(sql(target));
  });

  it("recognises renamed defaults and leaves the names attendees see alone", async () => {
    const { rows } = await db.query<{ name: string; seed_key: string }>(
      `SELECT name, seed_key FROM roles WHERE seed_key IS NOT NULL`,
    );
    expect(Object.fromEntries(rows.map((row) => [row.seed_key, row.name]))).toMatchObject({
      participant: "Hacker",
      mentor: "Guide",
      sponsor: "Partner",
      volunteer: "Day Staff",
      "logistics-team": "Logistics Team",
    });
  });

  it("moves untouched roles to the new defaults and repairs grants a rename had missed", async () => {
    expect(await allowed("Applications Team")).toEqual(["applications:review"]);
    expect(await allowed("Applications Lead")).toContain("applications:review");
    expect(await allowed("Organizer")).not.toContain("applications:review");
    expect(await allowed("Hacker")).toEqual(["helpdesk:request", "queue:status"]);
  });

  it("keeps the grants of a role an admin edited and updates only its defaults", async () => {
    expect(await allowed("Judging Team")).toEqual([
      "projects:edit",
      "projects:read",
      "queue:operate",
    ]);
    const { rows } = await db.query(
      `SELECT d.capabilities FROM role_seed_defaults d JOIN roles r ON r.id = d.role_id
        WHERE r.seed_key = 'judging-team'`,
    );
    expect(Object.keys(rows[0].capabilities).sort()).toEqual([
      "judge:panel",
      "projects:read",
      "queue:operate",
    ]);
  });

  it("keeps the applications open for organizers who were already scoring them", async () => {
    expect(await rolesOf(reviewer)).toEqual(["Applications Team", "Organizer"]);
    expect(await rolesOf(organizer)).toEqual(["Organizer"]);
  });

  it("keeps a retired role somebody holds and trashes the one nobody does", async () => {
    const { rows } = await db.query(
      `SELECT name, is_seeded, deleted_at IS NOT NULL AS deleted FROM roles
        WHERE name IN ('Media / Comms', 'Technical Team') ORDER BY name`,
    );
    expect(rows).toEqual([
      { name: "Media / Comms", is_seeded: false, deleted: false },
      { name: "Technical Team", is_seeded: false, deleted: true },
    ]);
  });

  it("audits every role and person it changed", async () => {
    const { rows } = await db.query<{ action: string; name: string }>(
      `SELECT a.action, r.name FROM audit_log a JOIN roles r ON r.id::text = a.entity_id
        WHERE a.entity_type = 'role' AND a.reason = '1025_role_separation'`,
    );
    const changed = rows.map((row) => `${row.action} ${row.name}`);
    expect(changed).toEqual(
      expect.arrayContaining([
        "set_capabilities Organizer",
        "assign_user Applications Team",
        "soft_delete Technical Team",
      ]),
    );
    expect(changed).not.toContain("set_capabilities Judging Team");
    expect(changed).not.toContain("set_capabilities Guide");
  });
});
