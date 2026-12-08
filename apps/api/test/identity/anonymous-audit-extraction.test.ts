import { describe, expect, it } from "vitest";
import { createUser, ensureApplicationFormVersion, useTestApp } from "../helpers.js";

/** H54: only explicitly retained, identity-free answers survive account anonymization. */

const getApp = useTestApp();

type Dimension = string | null;
interface Case {
  key: string;
  kind: string;
  dimension?: Dimension;
  value: unknown;
  expected: unknown;
}

const YEAR = new Date().getUTCFullYear();

const CASES: Case[] = [
  { key: "photo", kind: "file", value: "profiles/1/photo.png", expected: undefined },
  { key: "gallery", kind: "images", value: ["a.png"], expected: undefined },
  { key: "dob", kind: "date", dimension: "age", value: `${YEAR - 30}-01-01`, expected: 30 },
  { key: "dob_bad", kind: "date", dimension: "age", value: "not-a-date", expected: undefined },
  {
    key: "dob_future",
    kind: "date",
    dimension: "age",
    value: `${YEAR + 5}-01-01`,
    expected: undefined,
  },
  { key: "born", kind: "birth_year", dimension: "age", value: YEAR - 25, expected: 25 },
  { key: "born_text", kind: "birth_year", dimension: "age", value: ` ${YEAR - 20} `, expected: 20 },
  { key: "born_junk", kind: "birth_year", dimension: "age", value: "soon", expected: undefined },
  { key: "born_old", kind: "birth_year", dimension: "age", value: 1700, expected: undefined },
  {
    key: "date_phone_like",
    kind: "date",
    dimension: null,
    value: "2020-05-05",
    expected: undefined,
  },
  { key: "age_ok", kind: "number", dimension: "age", value: 42, expected: 42 },
  { key: "age_big", kind: "number", dimension: "age", value: 200, expected: undefined },
  { key: "age_fraction", kind: "number", dimension: "age", value: 3.5, expected: undefined },
  { key: "grad_ok", kind: "number", dimension: "graduation_year", value: 2024, expected: 2024 },
  {
    key: "grad_old",
    kind: "number",
    dimension: "graduation_year",
    value: 1800,
    expected: undefined,
  },
  {
    key: "grad_far",
    kind: "number",
    dimension: "graduation_year",
    value: 2300,
    expected: undefined,
  },
  { key: "grad_text", kind: "number", dimension: "graduation_year", value: "2025", expected: 2025 },
  {
    key: "grad_text_old",
    kind: "number",
    dimension: "graduation_year",
    value: "1800",
    expected: undefined,
  },
  { key: "age_text", kind: "number", dimension: "age", value: "30", expected: 30 },
  { key: "age_text_big", kind: "number", dimension: "age", value: "200", expected: undefined },
  { key: "count_text", kind: "number", dimension: null, value: "abc", expected: undefined },
  { key: "count_free", kind: "number", dimension: null, value: 3.5, expected: 3.5 },
  { key: "flag", kind: "checkbox", value: false, expected: false },
  {
    key: "city",
    kind: "text",
    dimension: "origin_city",
    value: "  A Coruña ",
    expected: "A Coruña",
  },
  { key: "long_text", kind: "text", value: "x".repeat(600), expected: "x".repeat(500) },
  { key: "long_area", kind: "textarea", value: "y".repeat(4100), expected: "y".repeat(4000) },
  { key: "mail", kind: "text", value: "write to me at someone@example.org", expected: undefined },
  { key: "link", kind: "text", value: "see https://example.org/me", expected: undefined },
  { key: "phone", kind: "text", value: "call +34 600 123 456", expected: undefined },
  { key: "own_email", kind: "text", value: "Ana.Subject@Files.Test", expected: undefined },
  { key: "own_name", kind: "text", value: "I am Ana", expected: undefined },
  { key: "own_dni", kind: "text", value: "dni 12345678z", expected: undefined },
  { key: "name_substring", kind: "text", value: "Banana split", expected: "Banana split" },
  {
    key: "tags",
    kind: "checkbox_group",
    value: ["a", 2, true, "me@x.org", "Ana"],
    expected: ["a", 2, true],
  },
  { key: "tags_empty", kind: "checkbox_group", value: ["me@x.org"], expected: undefined },
  { key: "tags_blank", kind: "checkbox_group", value: [], expected: undefined },
  { key: "tags_nested", kind: "checkbox_group", value: [[1], { a: 1 }, null], expected: undefined },
  {
    key: "tags_long",
    kind: "checkbox_group",
    value: [...Array(150).keys()],
    expected: [...Array(100).keys()],
  },
  { key: "blob", kind: "text", value: { a: 1 }, expected: undefined },
  { key: "missing_null", kind: "text", value: null, expected: undefined },
];

describe("extractAnonymousAuditFields", () => {
  it("keeps only retained, identity-free answers in their audit shape", async () => {
    await getApp();
    const { pool } = await import("../../src/db/pool.js");
    const { extractAnonymousAuditFields } = await import("../../src/modules/identity/sanitize.js");
    const userId = await createUser({ name: "Ana", email: "ana.subject@files.test" });
    await pool.query(`UPDATE users SET surname = 'Subject', dni = '12345678Z' WHERE id = $1`, [
      userId,
    ]);
    const { rows: universities } = await pool.query(
      `INSERT INTO universities (name, proposed_by) VALUES ('Universidade da Coruña', NULL) RETURNING id`,
    );
    const cases: Case[] = [
      ...CASES,
      {
        key: "uni",
        kind: "university",
        value: universities[0].id,
        expected: "Universidade da Coruña",
      },
      { key: "uni_unknown", kind: "university", value: 999999, expected: undefined },
      {
        key: "uni_text",
        kind: "university",
        value: "Other University",
        expected: "Other University",
      },
      { key: "uni_pii", kind: "university", value: "Ana's University", expected: undefined },
    ];
    const template = [
      ...cases.map((c) => ({
        key: c.key,
        kind: c.kind,
        label: { en: c.key },
        retention_mode: "anonymous_audit",
        anonymous_audit_dimension: c.dimension ?? null,
      })),
      { key: "not_retained", kind: "text", label: { en: "x" }, retention_mode: "none" },
      null,
      "stray",
      { kind: "text", label: { en: "no key" }, retention_mode: "anonymous_audit" },
    ];
    const { rows: apps } = await pool.query(
      `INSERT INTO applications (name, template) VALUES ('Extraction', $1::jsonb) RETURNING id`,
      [JSON.stringify(template)],
    );
    const versionId = await ensureApplicationFormVersion(apps[0].id);
    const responses: Record<string, unknown> = { NOT_RETAINED: "secret" };
    for (const c of cases) responses[c.key.toUpperCase()] = c.value;
    await pool.query(
      `INSERT INTO application_responses
         (user_id, application_id, application_form_version_id, status, responses)
       VALUES ($1, $2, $3, 'accepted', $4::jsonb)`,
      [userId, apps[0].id, versionId, JSON.stringify(responses)],
    );
    const { rows: draftApps } = await pool.query(
      `INSERT INTO applications (name, template) VALUES ('Draft form', $1::jsonb) RETURNING id`,
      [JSON.stringify(template)],
    );
    await pool.query(
      `INSERT INTO application_responses
         (user_id, application_id, application_form_version_id, status, responses)
       VALUES ($1, $2, $3, 'draft', '{"city":"Draft City"}'::jsonb)`,
      [userId, draftApps[0].id, await ensureApplicationFormVersion(draftApps[0].id)],
    );

    const client = await pool.connect();
    try {
      const { rows } = await client.query(`SELECT * FROM users WHERE id = $1`, [userId]);
      const retained = await extractAnonymousAuditFields(client, rows[0]);
      const byKey = new Map(retained.map((field) => [field.fieldKey, field.value]));
      for (const c of cases) {
        expect(byKey.get(c.key), c.key).toEqual(c.expected);
      }
      expect(byKey.has("not_retained")).toBe(false);
      expect([...byKey.values()]).not.toContain("Draft City");
      expect(retained.every((field) => field.applicationId === apps[0].id)).toBe(true);
      expect(retained.find((field) => field.fieldKey === "dob")).toMatchObject({
        dimension: "age",
        fieldKind: "date",
        applicationFormVersion: 1,
      });
      expect(retained.find((field) => field.fieldKey === "flag")?.dimension).toBeNull();
    } finally {
      client.release();
    }
  });

  it("drops an answer containing an address from the account's earlier email history", async () => {
    await getApp();
    const { pool } = await import("../../src/db/pool.js");
    const { extractAnonymousAuditFields } = await import("../../src/modules/identity/sanitize.js");
    const userId = await createUser({ name: "Bea", email: "bea.current@files.test" });
    await pool.query(`INSERT INTO user_email_history (user_id, email) VALUES ($1, $2)`, [
      userId,
      "bea.old@files.test",
    ]);
    const template = [
      {
        key: "note",
        kind: "text",
        label: { en: "Note" },
        retention_mode: "anonymous_audit",
        anonymous_audit_dimension: null,
      },
    ];
    const { rows: apps } = await pool.query(
      `INSERT INTO applications (name, template) VALUES ('History', $1::jsonb) RETURNING id`,
      [JSON.stringify(template)],
    );
    const versionId = await ensureApplicationFormVersion(apps[0].id);
    await pool.query(
      `INSERT INTO application_responses
         (user_id, application_id, application_form_version_id, status, responses)
       VALUES ($1, $2, $3, 'accepted', '{"note":"my old one was bea.old@files.test"}'::jsonb)`,
      [userId, apps[0].id, versionId],
    );
    const client = await pool.connect();
    try {
      const { rows } = await client.query(`SELECT * FROM users WHERE id = $1`, [userId]);
      expect(await extractAnonymousAuditFields(client, rows[0])).toEqual([]);
    } finally {
      client.release();
    }
  });
});
