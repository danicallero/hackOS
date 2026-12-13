import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import {
  asUser,
  createRole,
  createUser,
  createUserWithCapabilities,
  useTestApp,
} from "../helpers.js";
import {
  createApplication,
  createFoodIntolerance,
  createResponse,
  getResponse,
  getUserSensitive,
  sampleTemplate,
} from "./fixtures.js";

/** Expirer worker (plan/07 §5.2) + H27 pre-event stats. */

const getApp = useTestApp();

describe("confirmation expirer (plan/07 §5.2)", () => {
  it("expires accepted responses past their window, keeps dietary data, one audit row, idempotent", async () => {
    const { expireDueConfirmations } = await import("../../src/modules/applications/service.js");
    const appId = await createApplication({ confirmation_window_hours: 24 });
    const userId = await createUser({ emailVerified: true });
    await pool.query(`UPDATE users SET food_intolerances = '{7}' WHERE id = $1`, [userId]);

    // accepted + sent, but decision was sent long ago (window elapsed)
    const responseId = await createResponse(userId, appId, {
      status: "accepted",
      decision_sent_at: new Date(Date.now() - 100 * 3600_000).toISOString(),
      responses: { motivation: "legacy applicant" },
    });

    const first = await expireDueConfirmations();
    expect(first.expired).toBe(1);
    expect((await getResponse(responseId)).status).toBe("expired");
    const sensitive = await getUserSensitive(userId);
    expect(sensitive.food_intolerances).toEqual([7]);

    // second pass finds nothing (idempotent)
    const second = await expireDueConfirmations();
    expect(second.expired).toBe(0);

    const { rows } = await pool.query(
      `SELECT count(*)::int AS n FROM audit_log
       WHERE entity_type='application_response' AND entity_id=$1 AND action='expired'`,
      [String(responseId)],
    );
    expect(rows[0].n).toBe(1);
  });

  it("expires several users in one tick; concurrent runs expire each response once (H12, H15)", async () => {
    const { expireDueConfirmations } = await import("../../src/modules/applications/service.js");
    const appId = await createApplication({ confirmation_window_hours: 24 });
    const users = await Promise.all(
      Array.from({ length: 4 }, () => createUser({ emailVerified: true })),
    );
    const ids = await Promise.all(
      users.map((userId) =>
        createResponse(userId, appId, {
          status: "accepted",
          decision_sent_at: new Date(Date.now() - 100 * 3600_000).toISOString(),
        }),
      ),
    );
    const fresh = await createUser({ emailVerified: true });
    const freshId = await createResponse(fresh, appId, {
      status: "accepted",
      decision_sent_at: new Date().toISOString(),
    });

    const runs = await Promise.all([expireDueConfirmations(), expireDueConfirmations()]);
    expect(runs.reduce((sum, run) => sum + run.expired, 0)).toBe(ids.length);
    for (const id of ids) expect((await getResponse(id)).status).toBe("expired");
    expect((await getResponse(freshId)).status).toBe("accepted");

    const { rows } = await pool.query(
      `SELECT entity_id, count(*)::int AS n FROM audit_log
        WHERE entity_type='application_response' AND action='expired'
        GROUP BY entity_id`,
    );
    expect(rows).toHaveLength(ids.length);
    for (const row of rows) expect(row.n).toBe(1);
  });

  it("does not expire responses still inside their window", async () => {
    const { expireDueConfirmations } = await import("../../src/modules/applications/service.js");
    const appId = await createApplication({ confirmation_window_hours: 168 });
    const userId = await createUser({ emailVerified: true });
    await createResponse(userId, appId, {
      status: "accepted",
      decision_sent_at: new Date().toISOString(),
    });
    expect((await expireDueConfirmations()).expired).toBe(0);
  });
});

describe("pre-event stats (H27)", () => {
  it("counts by status + confirmed-only intolerances + field histogram", async () => {
    const a = await getApp();
    const statsUser = await createUserWithCapabilities([CAPABILITIES.STATISTICS_MANAGE]);
    const appId = await createApplication({
      capacity: 10,
      template: sampleTemplate().map((field) =>
        field.key === "credits"
          ? {
              ...field,
              statistics: {
                enabled: true,
                aggregation: "count",
                transformation: "none",
              },
            }
          : field,
      ),
    });

    const nutFree = await createFoodIntolerance("nut-free", statsUser);
    const glutenFree = await createFoodIntolerance("gluten-free", statsUser);

    // confirmed user with intolerance + shirt size — counts
    const u1 = await createUser({ emailVerified: true });
    await pool.query(`UPDATE users SET food_intolerances = $2, shirt_size = 'L' WHERE id = $1`, [
      u1,
      [nutFree],
    ]);
    await createResponse(u1, appId, {
      status: "confirmed",
      responses: { credits: "yes" },
    });
    await pool.query(
      `UPDATE application_responses SET decision_sent_at = now() - interval '5 hours', confirmed_at = now()
       WHERE user_id = $1 AND application_id = $2`,
      [u1, appId],
    );

    // another confirmed user
    const u2 = await createUser({ emailVerified: true });
    await pool.query(`UPDATE users SET food_intolerances = $2, shirt_size = 'M' WHERE id = $1`, [
      u2,
      [nutFree, glutenFree],
    ]);
    await createResponse(u2, appId, { status: "confirmed", responses: { credits: "no" } });

    // declined user (no dietary data set) — must NOT count in intolerances
    const u3 = await createUser({ emailVerified: true });
    await createResponse(u3, appId, { status: "declined", responses: { credits: "yes" } });

    // still in review (in funnel-ish), not confirmed
    const u4 = await createUser({ emailVerified: true });
    await createResponse(u4, appId, { status: "review", responses: { credits: "yes" } });

    const u5 = await createUser({ emailVerified: true });
    await createResponse(u5, appId, { status: "draft", responses: {} });

    const res = await a.inject({
      method: "POST",
      url: "/api/statistics/query",
      headers: asUser(statsUser),
      payload: {
        scopes: [`application:${appId}`],
        panel_keys: ["overview", "shirt-sizes", "food-intolerances", "field:credits"],
        participant_filter: "submitted",
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    expect(body.internal_decisions_by_wave).toEqual([]);

    expect(body.counts_by_status.confirmed).toBe(2);
    expect(body.counts_by_status.declined).toBe(1);
    expect(body.counts_by_status.review).toBe(1);
    expect(body.counts_by_status.draft).toBeUndefined();
    expect(body.draft_count).toBe(1);
    expect(body.overview).toMatchObject({
      submitted: 4,
      confirmed: 2,
      rejected: 0,
      declined: 1,
      expired_confirmations: 0,
      still_able_to_confirm: 0,
    });

    // The two submissions with dietary data are confirmed: nut-free x2, gluten-free x1.
    const intoleranceMap = Object.fromEntries(
      body.food_intolerances_confirmed.map((r: { intolerance_id: number; n: number }) => [
        r.intolerance_id,
        r.n,
      ]),
    );
    expect(intoleranceMap[nutFree]).toBe(2);
    expect(intoleranceMap[glutenFree]).toBe(1);

    // Both users with shirt sizes are confirmed.
    const shirtMap = Object.fromEntries(
      body.shirt_sizes_confirmed.map((r: { value: string; n: number }) => [r.value, r.n]),
    );
    expect(shirtMap.L).toBe(1);
    expect(shirtMap.M).toBe(1);

    // Field histogram across non-draft submissions (credits: yes x3, no x1).
    const histMap = Object.fromEntries(
      body.field_distributions[0].buckets.map((r: { value: string; n: number }) => [r.value, r.n]),
    );
    expect(histMap.yes).toBe(3);
    expect(histMap.no).toBe(1);

    // time-to-confirm computed for u1 (~5h)
    expect(body.time_to_confirm_hours.avg).toBeGreaterThan(4);
    expect(body.time_to_confirm_hours.median).toBeGreaterThan(4);

    await createResponse(await createUser(), appId, { status: "accepted_internal" });
    await pool.query(
      "UPDATE applications SET active_decision_wave = 2, last_decision_wave = 2 WHERE id = $1",
      [appId],
    );
    await createResponse(await createUser(), appId, { status: "accepted_internal" });
    await createResponse(await createUser(), appId, { status: "accepted_internal" });
    await createResponse(await createUser(), appId, { status: "rejected_internal" });
    await createResponse(await createUser(), appId, { status: "waitlist_internal" });
    const waves = await a.inject({
      method: "POST",
      url: "/api/statistics/query",
      headers: asUser(statsUser),
      payload: { scopes: [`application:${appId}`], panel_keys: ["overview"] },
    });
    expect(waves.statusCode).toBe(200);
    expect(waves.json().counts_by_status.accepted_internal).toBe(3);
    expect(waves.json().internal_decisions_by_wave).toEqual([
      { wave: 1, status: "accepted_internal", count: 1 },
      { wave: 2, status: "accepted_internal", count: 2 },
      { wave: 2, status: "rejected_internal", count: 1 },
      { wave: 2, status: "waitlist_internal", count: 1 },
    ]);
  });

  it("counts an unsent waitlist decision with the other submitted responses (H13, H27)", async () => {
    const a = await getApp();
    const statsUser = await createUserWithCapabilities([CAPABILITIES.STATISTICS_MANAGE]);
    const appId = await createApplication({ capacity: 10 });
    for (const status of ["waitlist_internal", "waitlist", "review"]) {
      const userId = await createUser({ emailVerified: true });
      await createResponse(userId, appId, { status, responses: {} });
    }

    const res = await a.inject({
      method: "POST",
      url: "/api/statistics/query",
      headers: asUser(statsUser),
      payload: {
        scopes: [`application:${appId}`],
        panel_keys: ["overview"],
        participant_filter: "submitted",
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.counts_by_status).toMatchObject({ waitlist_internal: 1, waitlist: 1, review: 1 });
    expect(body.overview.submitted).toBe(3);
  });

  it("requires statistics access", async () => {
    const a = await getApp();
    const appId = await createApplication();
    const pleb = await createUser();
    const res = await a.inject({
      method: "POST",
      url: "/api/statistics/query",
      headers: asUser(pleb),
      payload: { scopes: [`application:${appId}`] },
    });
    expect(res.statusCode).toBe(403);
  });

  it("removes every limited-role override from application and role scopes", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.STATISTICS_MANAGE]);
    const targetRole = await createRole([], { name: "Limited statistics" });
    const scopeRole = await createRole([], { name: "Participants" });
    const appId = await createApplication();
    await pool.query(
      `UPDATE roles SET position = 3000
        WHERE id = (SELECT role_id FROM user_roles WHERE user_id = $1 LIMIT 1)`,
      [manager],
    );
    await pool.query(`UPDATE roles SET position = 1000 WHERE id = $1`, [targetRole]);
    await pool.query(`UPDATE roles SET position = 500 WHERE id = $1`, [scopeRole]);
    await pool.query(
      `INSERT INTO statistics_scope_panel_role_access
         (scope_key, panel_key, role_id, state)
       VALUES ($1, 'overview', $2, 'allow'), ($1, 'shirt-sizes', $2, 'deny')`,
      [`application:${appId}`, targetRole],
    );
    await pool.query(
      `INSERT INTO statistics_scope_panel_role_access (scope_key, panel_key, role_id, state)
       VALUES ($1, 'shirt-sizes', $2, 'allow'), ($1, 'food-intolerances', $2, 'deny')`,
      [`role:${scopeRole}`, targetRole],
    );

    const applicationDelete = await a.inject({
      method: "DELETE",
      url: `/api/statistics/access/${targetRole}?scope_key=application:${appId}`,
      headers: asUser(manager),
    });
    expect(applicationDelete.statusCode).toBe(200);
    const roleDelete = await a.inject({
      method: "DELETE",
      url: `/api/statistics/access/${targetRole}?scope_key=role:${scopeRole}`,
      headers: asUser(manager),
    });
    expect(roleDelete.statusCode).toBe(200);

    const { rows } = await pool.query(
      `SELECT
         (SELECT count(*)::int FROM statistics_scope_panel_role_access
           WHERE scope_key = $1 AND role_id = $2) AS application_rows,
         (SELECT count(*)::int FROM statistics_scope_panel_role_access
           WHERE scope_key = $3 AND role_id = $2) AS role_rows,
         (SELECT count(*)::int FROM audit_log
           WHERE actor_id = $4 AND action = 'access_removed') AS audit_rows`,
      [`application:${appId}`, targetRole, `role:${scopeRole}`, manager],
    );
    expect(rows[0]).toEqual({ application_rows: 0, role_rows: 0, audit_rows: 2 });
  });

  it("excludes anonymized applicants from every count (H54)", async () => {
    const a = await getApp();
    const statsUser = await createUserWithCapabilities([CAPABILITIES.STATISTICS_MANAGE]);
    const admin = await createUserWithCapabilities(["*"]);
    const appId = await createApplication({ capacity: 10 });
    const nutFree = await createFoodIntolerance("nut-free", statsUser);

    const kept = await createUser({ emailVerified: true });
    await pool.query(`UPDATE users SET food_intolerances = $2, shirt_size = 'L' WHERE id = $1`, [
      kept,
      [nutFree],
    ]);
    await createResponse(kept, appId, { status: "confirmed" });
    await pool.query(
      `UPDATE application_responses SET confirmed_at = now() WHERE user_id = $1 AND application_id = $2`,
      [kept, appId],
    );

    const anonymized = await createUser({ emailVerified: true });
    await pool.query(`UPDATE users SET food_intolerances = $2, shirt_size = 'M' WHERE id = $1`, [
      anonymized,
      [nutFree],
    ]);
    await createResponse(anonymized, appId, { status: "confirmed" });
    await pool.query(
      `UPDATE application_responses SET confirmed_at = now() WHERE user_id = $1 AND application_id = $2`,
      [anonymized, appId],
    );
    // The anonymous-retention boundary is operational history, not merely an
    // application row. Give this fixture an accreditation record so the
    // endpoint exercises the real anonymization path.
    await pool.query(`UPDATE users SET badge_id = 'B-STATS-ANON' WHERE id = $1`, [anonymized]);
    await pool.query(
      `INSERT INTO check_in_logs (user_id, badge_id, staff_id)
       VALUES ($1, 'B-STATS-ANON', $2)`,
      [anonymized, admin],
    );

    const anon = await a.inject({
      method: "POST",
      url: `/api/users/${anonymized}/anonymize`,
      headers: asUser(admin),
    });
    expect(anon.statusCode).toBe(200);

    const res = await a.inject({
      method: "POST",
      url: "/api/statistics/query",
      headers: asUser(statsUser),
      payload: { scopes: [`application:${appId}`] },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    expect(body.counts_by_status.confirmed).toBe(1);
    expect(body.overview.confirmed).toBe(1);
    expect(body).not.toHaveProperty("funnel");

    const shirtMap = Object.fromEntries(
      body.shirt_sizes_confirmed.map((r: { value: string; n: number }) => [r.value, r.n]),
    );
    expect(shirtMap.L).toBe(1);
    expect(shirtMap.M).toBeUndefined();

    const intoleranceMap = Object.fromEntries(
      body.food_intolerances_confirmed.map((r: { intolerance_id: number; n: number }) => [
        r.intolerance_id,
        r.n,
      ]),
    );
    expect(intoleranceMap[nutFree]).toBe(1);
  });
});

describe("confirmation reminders (H15)", () => {
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();

  async function outbox(userId: number): Promise<string[]> {
    const { rows } = await pool.query(
      `SELECT payload->>'template' AS template FROM notification_outbox
        WHERE user_id = $1 AND channel = 'email' ORDER BY id`,
      [userId],
    );
    return rows.map((r) => r.template as string);
  }

  it("drops thresholds a short window cannot fit", async () => {
    const { reminderThresholds } = await import(
      "../../src/modules/applications/confirmation-reminders.js"
    );
    expect(reminderThresholds(168)).toEqual([84, 48, 24]);
    expect(reminderThresholds(72)).toEqual([36, 24]);
    expect(reminderThresholds(48)).toEqual([24]);
    expect(reminderThresholds(96)).toEqual([48, 24]);
  });

  it("mails at half the window, 48 h and 24 h before the deadline, once each", async () => {
    const { sendDueConfirmationReminders } = await import(
      "../../src/modules/applications/confirmation-reminders.js"
    );
    const appId = await createApplication({ confirmation_window_hours: 168 });
    const userId = await createUser({ emailVerified: true });
    const responseId = await createResponse(userId, appId, {
      status: "accepted",
      decision_sent_at: hoursAgo(80),
    });
    // Moves the clock for the same decision: SET reads the old values, so the
    // basis follows decision_sent_at only once a reminder recorded it.
    const elapsed = (h: number) =>
      pool.query(
        `UPDATE application_responses
            SET decision_sent_at = $2,
                confirmation_reminder_basis = CASE
                  WHEN confirmation_reminder_basis = decision_sent_at THEN $2
                  ELSE confirmation_reminder_basis END
          WHERE id = $1`,
        [responseId, hoursAgo(h)],
      );

    expect((await sendDueConfirmationReminders()).sent).toBe(0); // 88 h left
    await elapsed(85); // 83 h left
    expect((await sendDueConfirmationReminders()).sent).toBe(1);
    expect((await sendDueConfirmationReminders()).sent).toBe(0);
    await elapsed(124); // 44 h left
    expect((await sendDueConfirmationReminders()).sent).toBe(1);
    await elapsed(145); // 23 h left
    expect((await sendDueConfirmationReminders()).sent).toBe(1);
    expect((await sendDueConfirmationReminders()).sent).toBe(0);
    expect(await outbox(userId)).toEqual([
      "application.confirmationReminder",
      "application.confirmationReminder",
      "application.confirmationLastChance",
    ]);
  });

  it("queues and advances multiple reminders together exactly once", async () => {
    const { sendDueConfirmationReminders } = await import(
      "../../src/modules/applications/confirmation-reminders.js"
    );
    const appId = await createApplication({ confirmation_window_hours: 168 });
    const users = await Promise.all([
      createUser({ emailVerified: true }),
      createUser({ emailVerified: true }),
    ]);
    for (const user of users)
      await createResponse(user, appId, { status: "accepted", decision_sent_at: hoursAgo(90) });
    expect((await sendDueConfirmationReminders()).sent).toBe(2);
    expect((await sendDueConfirmationReminders()).sent).toBe(0);
    for (const user of users)
      expect(await outbox(user)).toEqual(["application.confirmationReminder"]);
  });

  it("sends only the latest reached threshold, restarts on a new decision, skips confirmed", async () => {
    const { sendDueConfirmationReminders } = await import(
      "../../src/modules/applications/confirmation-reminders.js"
    );
    const appId = await createApplication({ confirmation_window_hours: 168 });
    const userId = await createUser({ emailVerified: true });
    const responseId = await createResponse(userId, appId, {
      status: "accepted",
      decision_sent_at: hoursAgo(150), // 18 h left, worker was down
    });
    const confirmedUser = await createUser({ emailVerified: true });
    await createResponse(confirmedUser, appId, {
      status: "confirmed",
      decision_sent_at: hoursAgo(150),
    });

    expect((await sendDueConfirmationReminders()).sent).toBe(1);
    expect(await outbox(userId)).toEqual(["application.confirmationLastChance"]);
    expect(await outbox(confirmedUser)).toEqual([]);

    // Resent decision: new decision_sent_at restarts the series.
    await pool.query(`UPDATE application_responses SET decision_sent_at = $2 WHERE id = $1`, [
      responseId,
      hoursAgo(90),
    ]);
    expect((await sendDueConfirmationReminders()).sent).toBe(1);
    expect((await outbox(userId)).at(-1)).toBe("application.confirmationReminder");
  });
});
