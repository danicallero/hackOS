import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import {
  assignRole,
  asUser,
  createRole,
  createUser,
  createUserWithCapabilities,
  useTestApp,
} from "../helpers.js";
import { seedEventConfig } from "../rsvp-helpers.js";

const getApp = useTestApp();

async function company(name: string) {
  const { rows } = await pool.query(`INSERT INTO enterprises (name) VALUES ($1) RETURNING id`, [
    name,
  ]);
  return Number(rows[0].id);
}

async function member(enterpriseId: number, notes: string | null = null) {
  const userId = await createUser();
  // Attendance kinds only exist for accounts with event access.
  await assignRole(userId, await createRole([], { eventAccess: true }));
  await pool.query(`INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)`, [
    enterpriseId,
    userId,
  ]);
  await pool.query(`UPDATE users SET food_intolerance_notes = $2 WHERE id = $1`, [userId, notes]);
  return userId;
}

async function meal(startsInHours: number) {
  const schedule = await pool.query(
    `INSERT INTO schedule (title, starts_at, ends_at, visibility)
     VALUES ('Lunch', now() + make_interval(hours => $1), now() + make_interval(hours => $1 + 1), 'shown')
     RETURNING id`,
    [startsInHours],
  );
  const activity = await pool.query(
    `INSERT INTO activities (schedule_id, name, category) VALUES ($1, 'Lunch', 'meal') RETURNING id`,
    [schedule.rows[0].id],
  );
  await pool.query(
    `INSERT INTO activity_rsvp_settings (activity_id, event_key, enabled, kinds)
     VALUES ($1, 'default', true, ARRAY['sponsor'])`,
    [activity.rows[0].id],
  );
  return Number(activity.rows[0].id);
}

async function scenario() {
  const app = await getApp();
  await seedEventConfig(pool);
  const acme = await company("Acme");
  const other = await company("Other");
  const rep = await member(acme);
  const colleague = await member(acme, "No nuts");
  const outsider = await member(other, "Vegan");
  const activity = await meal(72);
  const get = (actor: number, enterprise = acme) =>
    app.inject({ url: `/api/enterprises/${enterprise}/rsvps`, headers: asUser(actor) });
  const put = (
    actor: number,
    userId: number,
    answer: string,
    options: { enterprise?: number; activityId?: number; key?: string } = {},
  ) =>
    app.inject({
      method: "PUT",
      url: `/api/enterprises/${options.enterprise ?? acme}/rsvps/${userId}/${options.activityId ?? activity}`,
      headers: { ...asUser(actor), ...(options.key ? { "idempotency-key": options.key } : {}) },
      payload: { answer },
    });
  return { app, acme, other, rep, colleague, outsider, activity, get, put };
}

async function auditRows(action: string) {
  const { rows } = await pool.query(
    `SELECT actor_id, entity_id, after FROM audit_log WHERE action = $1 ORDER BY id`,
    [action],
  );
  return rows;
}

describe("company representative RSVPs (H43, H55)", () => {
  it("lists only the company's members with their restrictions and audits the read once", async () => {
    const { rep, colleague, outsider, activity, get } = await scenario();
    const res = await get(rep);
    expect(res.statusCode).toBe(200);
    const { members } = res.json();
    expect(members.map((m: { userId: number }) => m.userId).sort()).toEqual(
      [rep, colleague].sort(),
    );
    expect(JSON.stringify(members)).not.toContain("Vegan");
    expect(members.map((m: { userId: number }) => m.userId)).not.toContain(outsider);
    const theirs = members.find((m: { userId: number }) => m.userId === colleague);
    expect(theirs.dietary).toEqual({ intolerances: [], notes: "No nuts" });
    expect(theirs.items).toMatchObject([{ activityId: activity, answer: null, locked: false }]);
    await get(rep);
    expect(await auditRows("sponsor_rsvps.dietary_read")).toHaveLength(1);
  });

  it("hides restrictions of members who are offered no meal", async () => {
    const { rep, colleague, get } = await scenario();
    await pool.query(`DELETE FROM activity_rsvp_settings`);
    const { members } = (await get(rep)).json();
    expect(members.find((m: { userId: number }) => m.userId === colleague).dietary).toBeNull();
    expect(await auditRows("sponsor_rsvps.dietary_read")).toHaveLength(0);
  });

  it("refuses other companies, unlinked users and unlinked sponsor managers", async () => {
    const { rep, colleague, outsider, get, put } = await scenario();
    const stranger = await createUser();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    for (const actor of [outsider, stranger, admin]) {
      expect((await get(actor)).statusCode).toBe(403);
      expect((await put(actor, colleague, "yes")).statusCode).toBe(403);
    }
    expect((await put(rep, outsider, "yes")).statusCode).toBe(404);
    const { rows } = await pool.query(`SELECT 1 FROM activity_rsvps`);
    expect(rows).toHaveLength(0);
  });

  it("stores a member's answer with one audit row naming the company", async () => {
    const { acme, rep, colleague, put } = await scenario();
    const res = await put(rep, colleague, "yes", { key: "rep-answer-1" });
    expect(res.statusCode).toBe(200);
    expect(res.json().items[0].answer).toBe("yes");
    const retry = await put(rep, colleague, "yes", { key: "rep-answer-1" });
    expect(retry.headers["idempotency-replayed"]).toBe("true");
    const audits = await auditRows("rsvp.updated");
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      actor_id: rep,
      entity_id: String(colleague),
      after: { enterpriseId: acme },
    });
  });

  it("converges concurrent identical changes on one audited write", async () => {
    const { rep, colleague, put } = await scenario();
    const results = await Promise.all([put(rep, colleague, "no"), put(rep, colleague, "no")]);
    expect(results.map((r) => r.statusCode)).toEqual([200, 200]);
    expect(await auditRows("rsvp.updated")).toHaveLength(1);
  });

  it("keeps a closed RSVP closed", async () => {
    const { rep, colleague, put } = await scenario();
    const soon = await meal(1);
    const res = await put(rep, colleague, "yes", { activityId: soon });
    expect(res.statusCode).toBe(409);
    expect(res.json().details?.code ?? res.json().error?.details?.code).toBe("rsvp_locked");
  });
});
