import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import {
  asUser,
  createRole,
  createUser,
  createUserWithCapabilities,
  expectIdempotentReplay,
  useTestApp,
} from "../helpers.js";
import {
  createApplication,
  createResponse,
  markInvitedParticipant,
  sampleTemplate,
} from "./fixtures.js";

/** H11 (APPLICATIONS_MANAGE): CRUD of application forms + public read of open ones. */

const getApp = useTestApp();

/**
 * Test roles get a random position in [1e6, ~1e9) (see helpers.ts). Push a
 * user's own (single, throwaway) role position above that whole range so
 * they can grant/manage any test role by position (H8 role-mutation
 * authority) — mirrors the `UPDATE roles SET position = ...` pattern used in
 * test/identity/roles.test.ts.
 */
async function giveManagerTopPosition(userId: number): Promise<void> {
  const { pool } = await import("../../src/db/pool.js");
  await pool.query(
    `UPDATE roles SET position = 2000000000
       WHERE id = (SELECT role_id FROM user_roles WHERE user_id = $1 LIMIT 1)`,
    [userId],
  );
}

describe("applications CRUD (H11)", () => {
  it("replays form creation and schema updates once per key", async () => {
    const app = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);
    const { pool } = await import("../../src/db/pool.js");

    const created = await expectIdempotentReplay(
      app,
      manager,
      {
        method: "POST",
        url: "/api/applications",
        key: "application-create",
        payload: { name: "Idempotent form", template: sampleTemplate() },
      },
      201,
      { entityType: "application", entityId: (body) => Number(body.id), action: "created" },
    );
    const applicationId = created.json().id as number;

    const updatedTemplate = [
      ...sampleTemplate(),
      {
        key: "additional",
        label: { en: "Additional", es: "Adicional", gl: "Adicional" },
        kind: "text",
        required: false,
      },
    ];
    const updated = await expectIdempotentReplay(
      app,
      manager,
      {
        method: "PATCH",
        url: `/api/applications/${applicationId}`,
        key: "application-schema-update",
        payload: { template: updatedTemplate },
      },
      200,
      { entityType: "application", entityId: applicationId, action: "updated" },
    );
    expect(updated.json().current_form_version).toBe(2);

    const { rows: auditRows } = await pool.query<{ action: string }>(
      `SELECT action FROM audit_log WHERE entity_type = 'application' AND entity_id = $1 ORDER BY id`,
      [String(applicationId)],
    );
    expect(auditRows.map((row) => row.action)).toEqual(["created", "updated"]);
    const versions = await pool.query(
      `SELECT version FROM application_form_versions WHERE application_id = $1 ORDER BY version`,
      [applicationId],
    );
    expect(versions.rows.map((row: { version: number }) => row.version)).toEqual([1, 2]);
  });

  it("deletes a form with its response and review data", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);
    const applicant = await createUser();
    const id = await createApplication();
    const responseId = await createResponse(applicant, id, { status: "review" });
    await pool.query(
      `INSERT INTO applicant_reviews (response_id, author_id, score) VALUES ($1, $2, 4)`,
      [responseId, manager],
    );
    const deleted = await a.inject({
      method: "DELETE",
      url: `/api/applications/${id}`,
      headers: asUser(manager),
    });
    expect(deleted.statusCode).toBe(204);
    expect(
      (await pool.query(`SELECT 1 FROM application_responses WHERE id = $1`, [responseId])).rows,
    ).toHaveLength(0);
    expect(
      (await pool.query(`SELECT 1 FROM applicant_reviews WHERE response_id = $1`, [responseId]))
        .rows,
    ).toHaveLength(0);
  });
  it("requires APPLICATIONS_MANAGE to create", async () => {
    const a = await getApp();
    const pleb = await createUser();
    const res = await a.inject({
      method: "POST",
      url: "/api/applications",
      headers: asUser(pleb),
      payload: { name: "X", template: sampleTemplate() },
    });
    expect(res.statusCode).toBe(403);
  });

  it("creates, reads, updates and lists a form", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);

    const create = await a.inject({
      method: "POST",
      url: "/api/applications",
      headers: asUser(manager),
      payload: {
        name: "Participant form",
        template: sampleTemplate(),
        capacity: 100,
      },
    });
    expect(create.statusCode).toBe(201);
    const id = create.json().id;
    expect(create.json().capacity).toBe(100);
    expect(create.json().confirmation_window_hours).toBe(168);

    const pastClose = new Date(Date.now() - 60_000).toISOString();
    const patch = await a.inject({
      method: "PATCH",
      url: `/api/applications/${id}`,
      headers: asUser(manager),
      payload: { capacity: 50, close_at: pastClose },
    });
    expect(patch.statusCode).toBe(200);
    expect(patch.json().capacity).toBe(50);
    expect(patch.json().close_at).toBe(pastClose);

    const list = await a.inject({
      method: "GET",
      url: "/api/applications",
      headers: asUser(manager),
    });
    expect(list.json().applications).toHaveLength(1);
  });

  it("stores the standard review view without changing the form version (H13)", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);
    const reviewer = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_REVIEW]);
    const create = await a.inject({
      method: "POST",
      url: "/api/applications",
      headers: asUser(manager),
      payload: { name: "View form", template: sampleTemplate() },
    });
    const id = create.json().id;
    expect(create.json().review_hidden_fields).toEqual([]);

    const patch = await a.inject({
      method: "PATCH",
      url: `/api/applications/${id}`,
      headers: asUser(manager),
      payload: { review_hidden_fields: ["dni", "phone", "dni"] },
    });
    expect(patch.statusCode).toBe(200);
    expect(patch.json().review_hidden_fields).toEqual(["dni", "phone"]);
    expect(patch.json().current_form_version).toBe(create.json().current_form_version);

    const denied = await a.inject({
      method: "PATCH",
      url: `/api/applications/${id}`,
      headers: asUser(reviewer),
      payload: { review_hidden_fields: [] },
    });
    expect(denied.statusCode).toBe(403);
  });

  it("moves drafts to an updated form version", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);
    const applicant = await createUser();
    const id = await createApplication();

    const draft = await a.inject({
      method: "PUT",
      url: `/api/applications/${id}/response`,
      headers: asUser(applicant),
      payload: { responses: { motivation: "draft answer" } },
    });
    expect(draft.statusCode).toBe(200);

    const updatedTemplate = [
      ...sampleTemplate(),
      {
        key: "portfolio_file",
        label: { es: "Archivo", gl: "Ficheiro", en: "File" },
        kind: "file",
        required: false,
      },
    ];
    const update = await a.inject({
      method: "PATCH",
      url: `/api/applications/${id}`,
      headers: asUser(manager),
      payload: { template: updatedTemplate },
    });
    expect(update.statusCode).toBe(200);

    const mine = await a.inject({
      method: "GET",
      url: `/api/applications/${id}/response`,
      headers: asUser(applicant),
    });
    expect(mine.statusCode).toBe(200);
    expect(mine.json().template).toContainEqual(expect.objectContaining({ key: "portfolio_file" }));

    const { rows } = await pool.query<{ version: number }>(
      `SELECT fv.version
         FROM application_responses r
         JOIN application_form_versions fv ON fv.id = r.application_form_version_id
        WHERE r.id = $1`,
      [draft.json().id],
    );
    expect(rows[0]?.version).toBe(2);
  });

  it("stores city answers in one canonical spelling (H11, H27)", async () => {
    const a = await getApp();
    const applicant = await createUser();
    const id = await createApplication({
      template: [
        ...sampleTemplate(),
        {
          key: "origin",
          label: { es: "Ciudad", gl: "Cidade", en: "City" },
          kind: "city",
          required: false,
        },
        {
          key: "birthplace",
          label: { es: "Nacimiento", gl: "Nacemento", en: "Birthplace" },
          kind: "city",
          required: false,
        },
      ],
    });

    const draft = await a.inject({
      method: "PUT",
      url: `/api/applications/${id}/response`,
      headers: asUser(applicant),
      payload: {
        responses: {
          motivation: "Spain",
          origin: { city: " Girona ", province: "Catalonia", country: "Spain" },
          birthplace: { city: "Baio", province: "La Coruña", country: "España" },
        },
      },
    });
    expect(draft.statusCode).toBe(200);

    const { rows } = await pool.query<{ responses: Record<string, unknown> }>(
      `SELECT responses FROM application_responses WHERE id = $1`,
      [draft.json().id],
    );
    expect(rows[0]?.responses).toEqual({
      motivation: "Spain",
      origin: { city: "Girona", province: "Cataluña", country: "España" },
      birthplace: { city: "Baio", province: "A Coruña", country: "España" },
    });
  });

  it("stores explicit anonymous retention in immutable form versions and protects it by capability", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);
    const operator = await createUserWithCapabilities([CAPABILITIES.USERS_WRITE]);
    const template = sampleTemplate();

    const create = await a.inject({
      method: "POST",
      url: "/api/applications",
      headers: asUser(manager),
      payload: { name: "Retention form", template },
    });
    expect(create.statusCode).toBe(201);
    const id = create.json().id as number;
    expect(
      create.json().template.map((field: { retention_mode: string }) => field.retention_mode),
    ).toEqual(["none", "none"]);

    const unauthorized = await a.inject({
      method: "PATCH",
      url: `/api/applications/${id}`,
      headers: asUser(operator),
      payload: {
        template: template.map((field) => ({ ...field, retention_mode: "anonymous_audit" })),
      },
    });
    expect(unauthorized.statusCode).toBe(403);

    const retainedTemplate = template.map((field) =>
      field.key === "motivation"
        ? {
            ...field,
            retention_mode: "anonymous_audit" as const,
            anonymous_audit_dimension: "custom.motivation",
          }
        : field,
    );
    const update = await a.inject({
      method: "PATCH",
      url: `/api/applications/${id}`,
      headers: asUser(manager),
      payload: { template: retainedTemplate },
    });
    expect(update.statusCode).toBe(200);
    expect(update.json().current_form_version).toBe(2);
    expect(update.json().template[0]).toMatchObject({
      retention_mode: "anonymous_audit",
      anonymous_audit_dimension: "custom.motivation",
    });

    const { pool } = await import("../../src/db/pool.js");
    const { rows: versions } = await pool.query(
      `SELECT version, template FROM application_form_versions
        WHERE application_id = $1 ORDER BY version`,
      [id],
    );
    expect(versions).toHaveLength(2);
    expect(versions[0].template[0].retention_mode).toBe("none");
    expect(versions[1].template[0].retention_mode).toBe("anonymous_audit");

    const { rows: audits } = await pool.query(
      `SELECT before, after FROM audit_log
        WHERE entity_type = 'application' AND entity_id = $1 AND action = 'updated'
        ORDER BY id DESC LIMIT 1`,
      [id],
    );
    expect(audits[0].before).toMatchObject({
      formVersion: 1,
      anonymousRetention: [],
    });
    expect(audits[0].after).toMatchObject({
      formVersion: 2,
      anonymousRetention: [{ key: "motivation", kind: "text", dimension: "custom.motivation" }],
    });
    expect(JSON.stringify(audits[0].after)).not.toContain("response");
  });

  it("APPLICATIONS_REVIEW can read forms but not write", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);
    const reviewer = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_REVIEW]);

    const created = await a.inject({
      method: "POST",
      url: "/api/applications",
      headers: asUser(manager),
      payload: { name: "Test", template: sampleTemplate() },
    });
    const id = created.json().id;

    // reviewer can read
    const list = await a.inject({
      method: "GET",
      url: "/api/applications",
      headers: asUser(reviewer),
    });
    expect(list.statusCode).toBe(200);
    expect(list.json().applications).toHaveLength(1);

    const single = await a.inject({
      method: "GET",
      url: `/api/applications/${id}`,
      headers: asUser(reviewer),
    });
    expect(single.statusCode).toBe(200);
    expect(single.json().name).toBe("Test");

    // reviewer cannot write
    const patch = await a.inject({
      method: "PATCH",
      url: `/api/applications/${id}`,
      headers: asUser(reviewer),
      payload: { name: "Hacked" },
    });
    expect(patch.statusCode).toBe(403);
  });

  it("APPLICATIONS_DECIDE can discover decision metadata without gaining form management", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);
    const decider = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_DECIDE]);
    const created = await a.inject({
      method: "POST",
      url: "/api/applications",
      headers: asUser(manager),
      payload: { name: "Decision form", template: sampleTemplate() },
    });
    const id = created.json().id as number;

    expect(
      (await a.inject({ method: "GET", url: "/api/applications", headers: asUser(decider) }))
        .statusCode,
    ).toBe(200);
    expect(
      (await a.inject({ method: "GET", url: `/api/applications/${id}`, headers: asUser(decider) }))
        .statusCode,
    ).toBe(200);
    expect(
      (
        await a.inject({
          method: "PATCH",
          url: `/api/applications/${id}`,
          headers: asUser(decider),
          payload: { name: "No" },
        })
      ).statusCode,
    ).toBe(403);
  });

  it("rejects an invalid template (select without options)", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);
    const res = await a.inject({
      method: "POST",
      url: "/api/applications",
      headers: asUser(manager),
      payload: {
        name: "Bad",
        template: [
          { key: "x", label: { en: "x", es: "x", gl: "x" }, kind: "select", required: true },
        ],
      },
    });
    expect(res.statusCode).toBe(400);
  });

  it("public endpoint lists only forms inside their window, with template", async () => {
    const a = await getApp();
    const past = new Date(Date.now() - 3600_000).toISOString();
    const future = new Date(Date.now() + 3600_000).toISOString();

    const openId = await createApplication({ name: "Open", open_at: past, close_at: future });
    await createApplication({ name: "Closed", open_at: past, close_at: past });
    await createApplication({ name: "NotYet", open_at: future });

    const res = await a.inject({ method: "GET", url: "/api/public/applications" });
    expect(res.statusCode).toBe(200);
    const forms = res.json().applications;
    expect(forms).toHaveLength(1);
    expect(forms[0].id).toBe(openId);
    expect(Array.isArray(forms[0].template)).toBe(true);
    // H11: ended forms stay listed as closed summaries; scheduled ones do not.
    const { closed } = res.json();
    expect(closed.map((f: { name: string }) => f.name)).toEqual(["Closed"]);
    expect(closed[0]).not.toHaveProperty("template");

    const single = await a.inject({ method: "GET", url: `/api/public/applications/${openId}` });
    expect(single.statusCode).toBe(200);
    expect(single.json().name).toBe("Open");
  });

  it("H10: a late invited participant can still list and fetch a closed form", async () => {
    const a = await getApp();
    const past = new Date(Date.now() - 3600_000).toISOString();

    const closedId = await createApplication({ name: "Closed", open_at: past, close_at: past });

    const invited = await createUser({ email: "late@example.com" });
    await markInvitedParticipant(invited, "late@example.com");

    const list = await a.inject({
      method: "GET",
      url: "/api/public/applications",
      headers: asUser(invited),
    });
    expect(list.statusCode).toBe(200);
    const forms = list.json().applications;
    expect(forms.map((f: { id: number }) => f.id)).toContain(closedId);

    const single = await a.inject({
      method: "GET",
      url: `/api/public/applications/${closedId}`,
      headers: asUser(invited),
    });
    expect(single.statusCode).toBe(200);
    expect(single.json().name).toBe("Closed");
  });

  it("H10: a non-invited user still gets the closed form omitted/404", async () => {
    const a = await getApp();
    const past = new Date(Date.now() - 3600_000).toISOString();

    const closedId = await createApplication({ name: "Closed", open_at: past, close_at: past });
    const pleb = await createUser();

    // anonymous
    const anonList = await a.inject({ method: "GET", url: "/api/public/applications" });
    expect(anonList.json().applications.map((f: { id: number }) => f.id)).not.toContain(closedId);
    const anonSingle = await a.inject({
      method: "GET",
      url: `/api/public/applications/${closedId}`,
    });
    expect(anonSingle.statusCode).toBe(404);

    // authenticated but not an invited participant
    const list = await a.inject({
      method: "GET",
      url: "/api/public/applications",
      headers: asUser(pleb),
    });
    expect(list.json().applications.map((f: { id: number }) => f.id)).not.toContain(closedId);
    const single = await a.inject({
      method: "GET",
      url: `/api/public/applications/${closedId}`,
      headers: asUser(pleb),
    });
    expect(single.statusCode).toBe(404);
  });

  it("H12: ask_shirt_size/ask_food_intolerances default false and are independently togglable per form", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);

    const create = await a.inject({
      method: "POST",
      url: "/api/applications",
      headers: asUser(manager),
      payload: { name: "New form", template: sampleTemplate() },
    });
    expect(create.statusCode).toBe(201);
    expect(create.json().ask_shirt_size).toBe(false);
    expect(create.json().ask_food_intolerances).toBe(false);
    const id = create.json().id;

    const patch = await a.inject({
      method: "PATCH",
      url: `/api/applications/${id}`,
      headers: asUser(manager),
      payload: { ask_shirt_size: true },
    });
    expect(patch.statusCode).toBe(200);
    expect(patch.json().ask_shirt_size).toBe(true);
    // Untouched field stays as-is (partial update).
    expect(patch.json().ask_food_intolerances).toBe(false);
  });

  it("H8: creates a form with multiple grants_role_ids and updates the granted set", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);
    const roleA = await createRole([], { name: "grant-form-role-a" });
    const roleB = await createRole([], { name: "grant-form-role-b" });
    const roleC = await createRole([], { name: "grant-form-role-c" });
    // H8: configuring grants_role_ids is now gated by the same role-mutation
    // authority as direct assignment — put the manager's own role position
    // strictly above every role it will grant through this form.
    await giveManagerTopPosition(manager);

    const create = await a.inject({
      method: "POST",
      url: "/api/applications",
      headers: asUser(manager),
      payload: {
        name: "Mentor form",
        template: sampleTemplate(),
        grants_role_ids: [roleA, roleB],
      },
    });
    expect(create.statusCode).toBe(201);
    expect(create.json().grants_role_ids.sort()).toEqual([roleA, roleB].sort());
    const id = create.json().id;

    const get = await a.inject({
      method: "GET",
      url: `/api/applications/${id}`,
      headers: asUser(manager),
    });
    expect(get.json().grants_role_ids.sort()).toEqual([roleA, roleB].sort());

    // Replace the full set: drop roleA, add roleC.
    const patch = await a.inject({
      method: "PATCH",
      url: `/api/applications/${id}`,
      headers: asUser(manager),
      payload: { grants_role_ids: [roleB, roleC] },
    });
    expect(patch.statusCode).toBe(200);
    expect(patch.json().grants_role_ids.sort()).toEqual([roleB, roleC].sort());

    // Omitting the field on a further PATCH leaves the grants unchanged.
    const patchUnrelated = await a.inject({
      method: "PATCH",
      url: `/api/applications/${id}`,
      headers: asUser(manager),
      payload: { capacity: 10 },
    });
    expect(patchUnrelated.json().grants_role_ids.sort()).toEqual([roleB, roleC].sort());

    // Explicit [] clears every grant.
    const clear = await a.inject({
      method: "PATCH",
      url: `/api/applications/${id}`,
      headers: asUser(manager),
      payload: { grants_role_ids: [] },
    });
    expect(clear.json().grants_role_ids).toEqual([]);
  });

  it("H8: a form with no grants_role_ids still creates and confirms with no role side-effects", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);

    const create = await a.inject({
      method: "POST",
      url: "/api/applications",
      headers: asUser(manager),
      payload: { name: "No-grant form", template: sampleTemplate() },
    });
    expect(create.statusCode).toBe(201);
    expect(create.json().grants_role_ids).toEqual([]);
  });

  it("H8: rejects an unknown role ID in grants_role_ids", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);
    await giveManagerTopPosition(manager);

    const create = await a.inject({
      method: "POST",
      url: "/api/applications",
      headers: asUser(manager),
      payload: {
        name: "Bad grant form",
        template: sampleTemplate(),
        grants_role_ids: [999999],
      },
    });
    expect(create.statusCode).toBe(404);

    const roleA = await createRole([], { name: "grant-form-role-update-target" });
    const okCreate = await a.inject({
      method: "POST",
      url: "/api/applications",
      headers: asUser(manager),
      payload: {
        name: "Ok grant form",
        template: sampleTemplate(),
        grants_role_ids: [roleA],
      },
    });
    expect(okCreate.statusCode).toBe(201);
    const id = okCreate.json().id;

    const patch = await a.inject({
      method: "PATCH",
      url: `/api/applications/${id}`,
      headers: asUser(manager),
      payload: { grants_role_ids: [roleA, 999999] },
    });
    expect(patch.statusCode).toBe(404);
    // Unknown role ID in the PATCH must not have partially applied.
    const get = await a.inject({
      method: "GET",
      url: `/api/applications/${id}`,
      headers: asUser(manager),
    });
    expect(get.json().grants_role_ids).toEqual([roleA]);
  });

  it("H8: applications:manage alone can't configure grants_role_ids to a role at/above the actor's own highest role", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(
      `UPDATE roles SET position = 500
         WHERE id = (SELECT role_id FROM user_roles WHERE user_id = $1 LIMIT 1)`,
      [manager],
    );
    // roles.position is unique, so "at or above" can only be exercised as
    // strictly above here (an exact tie is impossible by constraint) — the
    // strict `<` in requireRoleMutationAuthority already covers both.
    const aboveCeiling = await createRole([], { name: "grant-authority-above-ceiling" });
    await pool.query(`UPDATE roles SET position = 900 WHERE id = $1`, [aboveCeiling]);
    const belowCeiling = await createRole([], { name: "grant-authority-below-ceiling" });
    await pool.query(`UPDATE roles SET position = 100 WHERE id = $1`, [belowCeiling]);

    const escalation = await a.inject({
      method: "POST",
      url: "/api/applications",
      headers: asUser(manager),
      payload: {
        name: "Escalation attempt",
        template: sampleTemplate(),
        grants_role_ids: [aboveCeiling],
      },
    });
    expect(escalation.statusCode).toBe(403);

    // Strictly below the actor's own highest role: allowed.
    const ok = await a.inject({
      method: "POST",
      url: "/api/applications",
      headers: asUser(manager),
      payload: {
        name: "Within authority",
        template: sampleTemplate(),
        grants_role_ids: [belowCeiling],
      },
    });
    expect(ok.statusCode).toBe(201);
    const id = ok.json().id;

    // Same rule on update — and it must reject the whole request, not apply
    // the allowed role while dropping the disallowed one.
    const patch = await a.inject({
      method: "PATCH",
      url: `/api/applications/${id}`,
      headers: asUser(manager),
      payload: { grants_role_ids: [belowCeiling, aboveCeiling] },
    });
    expect(patch.statusCode).toBe(403);
    const get = await a.inject({
      method: "GET",
      url: `/api/applications/${id}`,
      headers: asUser(manager),
    });
    expect(get.json().grants_role_ids).toEqual([belowCeiling]);
  });

  it("H8: applications:manage alone can't configure grants_role_ids to a role granting a capability the actor doesn't possess", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);
    await giveManagerTopPosition(manager);
    const { pool } = await import("../../src/db/pool.js");

    const unpossessedCapRole = await createRole([CAPABILITIES.PERMISSIONS_MANAGE], {
      name: "grant-authority-unpossessed-cap",
    });
    const res = await a.inject({
      method: "POST",
      url: "/api/applications",
      headers: asUser(manager),
      payload: {
        name: "Backdoor attempt",
        template: sampleTemplate(),
        grants_role_ids: [unpossessedCapRole],
      },
    });
    expect(res.statusCode).toBe(403);

    // Once the actor also possesses that capability, the same role is grantable.
    await pool.query(
      `INSERT INTO role_capabilities (role_id, capability, state)
         SELECT role_id, $2, 'allow' FROM user_roles WHERE user_id = $1 LIMIT 1`,
      [manager, CAPABILITIES.PERMISSIONS_MANAGE],
    );
    const ok = await a.inject({
      method: "POST",
      url: "/api/applications",
      headers: asUser(manager),
      payload: {
        name: "Now within capability",
        template: sampleTemplate(),
        grants_role_ids: [unpossessedCapRole],
      },
    });
    expect(ok.statusCode).toBe(201);
  });

  it("deletes a form that already has responses", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);
    const appId = await createApplication();
    const applicant = await createUser();
    const responseId = await createResponse(applicant, appId, { status: "review" });

    const res = await a.inject({
      method: "DELETE",
      url: `/api/applications/${appId}`,
      headers: asUser(manager),
    });
    expect(res.statusCode).toBe(204);
    expect(
      (await pool.query(`SELECT 1 FROM application_responses WHERE id = $1`, [responseId])).rows,
    ).toHaveLength(0);
  });

  it("H11: sections group template fields and round-trip through create/update/read", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);
    const en = { en: "Education", es: "Educación", gl: "Educación" };
    const template = sampleTemplate().map((f) => ({ ...f, section_key: "education" }));

    const create = await a.inject({
      method: "POST",
      url: "/api/applications",
      headers: asUser(manager),
      payload: {
        name: "Sectioned form",
        template,
        sections: [{ key: "education", title: en }],
      },
    });
    expect(create.statusCode).toBe(201);
    expect(create.json().sections).toEqual([{ key: "education", title: en }]);
    expect(create.json().template[0].section_key).toBe("education");
    const id = create.json().id;

    const patch = await a.inject({
      method: "PATCH",
      url: `/api/applications/${id}`,
      headers: asUser(manager),
      payload: { sections: [{ key: "education", title: en, description: en }] },
    });
    expect(patch.statusCode).toBe(200);
    expect(patch.json().sections[0].description).toEqual(en);

    const read = await a.inject({
      method: "GET",
      url: `/api/applications/${id}`,
      headers: asUser(manager),
    });
    expect(read.json().sections[0].key).toBe("education");
  });

  it("H11: ungrouped placement anchors survive template-only patches and immutable snapshots", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);
    const section = {
      key: "education",
      title: { en: "Education", es: "Educación", gl: "Educación" },
    };
    const template = sampleTemplate();
    const create = await a.inject({
      method: "POST",
      url: "/api/applications",
      headers: asUser(manager),
      payload: {
        name: "Ordered form",
        sections: [section],
        template: [{ ...template[0], section_key: section.key }, template[1]],
      },
    });
    expect(create.statusCode).toBe(201);
    const id = create.json().id;
    const update = await a.inject({
      method: "PATCH",
      url: `/api/applications/${id}`,
      headers: asUser(manager),
      payload: {
        template: [
          { ...template[0], section_key: section.key },
          { ...template[1], after_section_key: section.key },
        ],
      },
    });
    expect(update.statusCode).toBe(200);
    expect(update.json().template[1]).toMatchObject({
      key: "credits",
      after_section_key: "education",
    });
    expect(update.json().template[1]).not.toHaveProperty("section_key");
    const read = await a.inject({
      method: "GET",
      url: `/api/applications/${id}`,
      headers: asUser(manager),
    });
    expect(read.json().template[1].after_section_key).toBe(section.key);
    const versions = await pool.query<{
      version: number;
      template: Array<Record<string, unknown>>;
    }>(
      "SELECT version, template FROM application_form_versions WHERE application_id = $1 ORDER BY version",
      [id],
    );
    expect(versions.rows).toHaveLength(2);
    expect(versions.rows.map((version) => version.template[1]?.after_section_key)).toEqual([
      undefined,
      section.key,
    ]);
  });

  it("H11: rejects unknown placement anchors and removing a referenced section on partial patches", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);
    const section = {
      key: "education",
      title: { en: "Education", es: "Educación", gl: "Educación" },
    };
    const template = sampleTemplate().map((field) => ({
      ...field,
      after_section_key: section.key,
    }));
    const create = await a.inject({
      method: "POST",
      url: "/api/applications",
      headers: asUser(manager),
      payload: { name: "Anchored form", template, sections: [section] },
    });
    expect(create.statusCode).toBe(201);
    const id = create.json().id;
    for (const payload of [
      { template: template.map((field) => ({ ...field, after_section_key: "missing" })) },
      { sections: [] },
    ]) {
      const rejected = await a.inject({
        method: "PATCH",
        url: `/api/applications/${id}`,
        headers: asUser(manager),
        payload,
      });
      expect(rejected.statusCode).toBe(400);
    }
    const versions = await pool.query(
      "SELECT 1 FROM application_form_versions WHERE application_id = $1",
      [id],
    );
    expect(versions.rows).toHaveLength(1);
    const read = await a.inject({
      method: "GET",
      url: `/api/applications/${id}`,
      headers: asUser(manager),
    });
    expect(read.json().sections).toEqual([section]);
    expect(read.json().template[0].after_section_key).toBe(section.key);
  });

  it("H11: rejects contradictory grouping and placement anchors and invalid anchor keys", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);
    const id = await createApplication();
    for (const placement of [
      { section_key: "education", after_section_key: "education" },
      { after_section_key: "missing" },
      { after_section_key: "invalid key" },
      { after_section_key: "" },
    ]) {
      const rejected = await a.inject({
        method: "PATCH",
        url: `/api/applications/${id}`,
        headers: asUser(manager),
        payload: {
          template: sampleTemplate().map((field) => ({ ...field, ...placement })),
          sections: [
            { key: "education", title: { en: "Education", es: "Educación", gl: "Educación" } },
          ],
        },
      });
      expect(rejected.statusCode).toBe(400);
    }
  });

  it("H11: a field's help_text round-trips through create/update", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);
    const help = { en: "We won't call you", es: "No te llamaremos", gl: "Non te chamaremos" };
    const template = sampleTemplate().map((f, i) => (i === 0 ? { ...f, help_text: help } : f));

    const create = await a.inject({
      method: "POST",
      url: "/api/applications",
      headers: asUser(manager),
      payload: { name: "Help text form", template },
    });
    expect(create.statusCode).toBe(201);
    expect(create.json().template[0].help_text).toEqual(help);
  });

  it("H11: rejects a field whose section_key has no matching section", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);
    const template = sampleTemplate().map((f) => ({ ...f, section_key: "missing" }));

    const res = await a.inject({
      method: "POST",
      url: "/api/applications",
      headers: asUser(manager),
      payload: { name: "Bad sections", template, sections: [] },
    });
    expect(res.statusCode).toBe(400);
  });

  it("H11: rejects duplicate section keys", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_MANAGE]);
    const title = { en: "A", es: "A", gl: "A" };

    const res = await a.inject({
      method: "POST",
      url: "/api/applications",
      headers: asUser(manager),
      payload: {
        name: "Dup sections",
        template: sampleTemplate(),
        sections: [
          { key: "dup", title },
          { key: "dup", title },
        ],
      },
    });
    expect(res.statusCode).toBe(400);
  });
});
