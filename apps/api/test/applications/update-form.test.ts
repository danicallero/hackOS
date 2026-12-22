import "./env.js";
import { LOGISTICS_SECTION_KEY } from "@hackos/shared/applications";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { createApplication, createResponse, sampleTemplate } from "./fixtures.js";

/** H11, H12, H53 */

const getApp = useTestApp();

async function setup() {
  const app = await getApp();
  const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);
  const applicationId = await createApplication();
  const patch = (payload: Record<string, unknown>) =>
    app.inject({
      method: "PATCH",
      url: `/api/applications/${applicationId}`,
      headers: asUser(manager),
      payload,
    });
  return { app, manager, applicationId, patch };
}

const text = (key: string, extra: Record<string, unknown> = {}) => ({
  key,
  label: { en: key, es: key, gl: key },
  kind: "text",
  required: false,
  retention_mode: "none",
  ...extra,
});

describe("updating a form", () => {
  it("keeps where Logistics is placed and marks its questions as part of it", async () => {
    const { app, applicationId, patch } = await setup();
    const title = { en: "Title", es: "Título", gl: "Título" };
    const sections = [LOGISTICS_SECTION_KEY, "legal"].map((key) => ({ key, title }));
    const saved = await patch({
      ask_shirt_size: true,
      ask_food_intolerances: true,
      sections,
      template: [text("motivation"), text("terms", { section_key: "legal" })],
    });
    expect(saved.statusCode, saved.body).toBe(200);

    const applicant = await createUser();
    await createResponse(applicant, applicationId, { status: "draft" });
    const response = await app.inject({
      method: "GET",
      url: `/api/applications/${applicationId}/response`,
      headers: asUser(applicant),
    });
    expect(response.json().sections.map((section: { key: string }) => section.key)).toEqual([
      LOGISTICS_SECTION_KEY,
      "legal",
    ]);
    expect(
      response
        .json()
        .template.filter(
          (field: { section_key?: string }) => field.section_key === LOGISTICS_SECTION_KEY,
        )
        .map((field: { key: string }) => field.key),
    ).toEqual(["shirt_size", "food_intolerances", "food_intolerance_notes"]);
  });

  it("writes every scalar setting it is given and leaves the rest alone", async () => {
    const { applicationId, patch } = await setup();
    const before = (await pool.query(`SELECT * FROM applications WHERE id=$1`, [applicationId]))
      .rows[0];
    const res = await patch({
      name: "Renamed",
      description: "About",
      open_at: "2030-01-01T00:00:00Z",
      close_at: "2030-02-01T00:00:00Z",
      capacity: 25,
      confirmation_window_hours: 48,
      ask_shirt_size: false,
      ask_food_intolerances: false,
      waitlist_enabled: true,
      attendance_kind: "mentor",
      review_hidden_fields: ["motivation", "motivation", "credits"],
    });
    expect(res.statusCode, res.body).toBe(200);
    const row = (await pool.query(`SELECT * FROM applications WHERE id=$1`, [applicationId]))
      .rows[0];
    expect(row).toMatchObject({
      name: "Renamed",
      description: "About",
      capacity: 25,
      confirmation_window_hours: 48,
      ask_shirt_size: false,
      ask_food_intolerances: false,
      waitlist_enabled: true,
      attendance_kind: "mentor",
      review_hidden_fields: ["motivation", "credits"],
      current_form_version: before.current_form_version,
    });
    expect(new Date(row.open_at).toISOString()).toBe("2030-01-01T00:00:00.000Z");
    expect(new Date(row.close_at).toISOString()).toBe("2030-02-01T00:00:00.000Z");
    expect(row.template).toEqual(before.template);

    const cleared = await patch({
      description: null,
      open_at: null,
      close_at: null,
      capacity: null,
    });
    expect(cleared.statusCode).toBe(200);
    const after = (await pool.query(`SELECT * FROM applications WHERE id=$1`, [applicationId]))
      .rows[0];
    expect(after).toMatchObject({
      description: null,
      open_at: null,
      close_at: null,
      capacity: null,
      name: "Renamed",
    });
  });

  it("returns the form untouched, with no audit row, for an empty update", async () => {
    const { applicationId, patch } = await setup();
    const res = await patch({});
    expect(res.statusCode).toBe(200);
    expect(res.json().id).toBe(applicationId);
    const { rowCount } = await pool.query(
      `SELECT 1 FROM audit_log WHERE entity_type='application' AND entity_id=$1 AND action='updated'`,
      [String(applicationId)],
    );
    expect(rowCount).toBe(0);
  });

  it("audits a plain update with the body as the after state", async () => {
    const { applicationId, patch } = await setup();
    await patch({ name: "Audited", capacity: 5 });
    const { rows } = await pool.query(
      `SELECT before, after, changed_fields FROM audit_log
        WHERE entity_type='application' AND entity_id=$1 AND action='updated'`,
      [String(applicationId)],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].before).toBeNull();
    expect(rows[0].after).toEqual({ name: "Audited", capacity: 5 });
    expect(rows[0].changed_fields).toEqual(["name", "capacity"]);
  });

  it("is a 404 for a form that does not exist", async () => {
    const { app, manager } = await setup();
    const res = await app.inject({
      method: "PATCH",
      url: "/api/applications/999999",
      headers: asUser(manager),
      payload: { name: "Nope" },
    });
    expect(res.statusCode).toBe(404);
  });

  it("locks the attendance kind once someone confirmed, unless it is unchanged", async () => {
    const { applicationId, patch } = await setup();
    const user = await createUser();
    await createResponse(user, applicationId, { status: "confirmed" });
    const current = (
      await pool.query(`SELECT attendance_kind FROM applications WHERE id=$1`, [applicationId])
    ).rows[0].attendance_kind;
    expect((await patch({ attendance_kind: current })).statusCode).toBe(200);
    const other = current === "mentor" ? "staff" : "mentor";
    const refused = await patch({ attendance_kind: other });
    expect(refused.statusCode).toBe(409);
  });

  it("versions a template change, keeps submitted answers on their version and moves drafts", async () => {
    const { applicationId, patch } = await setup();
    const submitter = await createUser();
    const drafter = await createUser();
    const submitted = await createResponse(submitter, applicationId, { status: "review" });
    const draft = await createResponse(drafter, applicationId, { status: "draft" });
    const versionOf = async (id: number) =>
      (
        await pool.query(
          `SELECT v.version FROM application_responses r
             JOIN application_form_versions v ON v.id = r.application_form_version_id WHERE r.id=$1`,
          [id],
        )
      ).rows[0].version;
    expect(await versionOf(submitted)).toBe(1);
    const res = await patch({
      template: [...sampleTemplate(), text("extra")],
      sections: [],
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().current_form_version).toBe(2);
    expect(await versionOf(submitted)).toBe(1);
    expect(await versionOf(draft)).toBe(2);
    const { rows } = await pool.query(
      `SELECT before, after FROM audit_log WHERE entity_type='application' AND entity_id=$1 AND action='updated'`,
      [String(applicationId)],
    );
    expect(rows[0].before).toMatchObject({ formVersion: 1 });
    expect(rows[0].after).toMatchObject({ formVersion: 2 });
    expect(rows[0].after.fieldRenames).toBeUndefined();
  });

  it("refuses a field whose section does not exist, and renames without a template", async () => {
    const { patch } = await setup();
    const orphan = await patch({ template: [text("a", { section_key: "missing" })] });
    expect(orphan.statusCode).toBe(400);
    const renames = await patch({ name: "x", field_renames: [{ from: "a", to: "b" }] });
    expect(renames.statusCode).toBe(409);
  });

  it("carries answers and sponsor-share consent to the renamed key", async () => {
    const { applicationId, patch } = await setup();
    const user = await createUser();
    const other = await createUser();
    const response = await createResponse(user, applicationId, {
      status: "review",
      responses: { motivation: "Because", motivation__share: true, credits: "yes" },
    });
    const keepsNew = await createResponse(other, applicationId, {
      status: "review",
      responses: { motivation: "Old", reason: "Already new" },
    });
    const res = await patch({
      template: [text("reason", { required: true }), sampleTemplate()[1]],
      field_renames: [{ from: "motivation", to: "reason" }],
    });
    expect(res.statusCode, res.body).toBe(200);
    const answers = async (id: number) =>
      (await pool.query(`SELECT responses FROM application_responses WHERE id=$1`, [id])).rows[0]
        .responses;
    expect(await answers(response)).toMatchObject({
      motivation: "Because",
      reason: "Because",
      credits: "yes",
    });
    expect(await answers(keepsNew)).toMatchObject({ reason: "Already new" });
    const { rows } = await pool.query(
      `SELECT after FROM audit_log WHERE entity_type='application' AND entity_id=$1 AND action='updated'`,
      [String(applicationId)],
    );
    // H56: rename pairs are redacted.
    expect(rows[0].after.fieldRenames).toEqual([{ from: "[private]", to: "[private]" }]);
  });

  it("rejects every incompatible rename with the offending pair", async () => {
    const { patch } = await setup();
    const credits = sampleTemplate()[1];
    const cases: Array<[string, Record<string, unknown>]> = [
      [
        "same key",
        { template: sampleTemplate(), field_renames: [{ from: "motivation", to: "motivation" }] },
      ],
      [
        "source still present",
        {
          template: [text("reason"), ...sampleTemplate()],
          field_renames: [{ from: "motivation", to: "reason" }],
        },
      ],
      [
        "unknown source",
        {
          template: [text("reason"), ...sampleTemplate()],
          field_renames: [{ from: "ghost", to: "reason" }],
        },
      ],
      [
        "kind changed",
        {
          template: [text("reason", { kind: "textarea" }), credits],
          field_renames: [{ from: "motivation", to: "reason" }],
        },
      ],
      [
        "target missing",
        { template: [credits], field_renames: [{ from: "motivation", to: "reason" }] },
      ],
      [
        "duplicate source",
        {
          template: [text("a"), text("b")],
          field_renames: [
            { from: "motivation", to: "a" },
            { from: "motivation", to: "b" },
          ],
        },
      ],
      [
        "duplicate target",
        {
          template: [text("a")],
          field_renames: [
            { from: "motivation", to: "a" },
            { from: "credits", to: "a" },
          ],
        },
      ],
    ];
    for (const [label, payload] of cases) {
      const res = await patch(payload);
      expect(res.statusCode, `${label}: ${res.body}`).toBe(409);
    }
    const pair = await patch({
      template: [credits],
      field_renames: [{ from: "motivation", to: "reason" }],
    });
    expect(JSON.stringify(pair.json())).toContain("reason");
  });
});
