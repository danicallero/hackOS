import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import {
  asUser,
  buildTestApp,
  createUser,
  createUserWithCapabilities,
  truncateAll,
} from "../helpers.js";
import { createActivity, createMeal } from "./fixtures.js";

/** H24. Staff can correct or remove a manual activity signal; both are audited. */

let app: App;
let staff: number;
let key = 0;

beforeEach(async () => {
  await truncateAll();
  const { valkey } = await import("../../src/lib/valkey.js");
  await valkey.flushdb();
  staff = await createUserWithCapabilities([CAPABILITIES.PRESENCE_SCAN]);
  app ??= await buildTestApp();
});
afterAll(async () => {
  await app?.close();
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});

async function signal(userId: number, activityId: number, notes: string | null = "first") {
  const { rows } = await pool.query(
    `INSERT INTO activity_logs (user_id, activity_id, logged_at, notes)
     VALUES ($1, $2, now() - interval '3 hours', $3) RETURNING id`,
    [userId, activityId, notes],
  );
  return rows[0].id as number;
}

function call(method: "PATCH" | "DELETE", id: number, payload?: object, as = staff) {
  key += 1;
  return app.inject({
    method,
    url: `/api/presence/activity-logs/${id}`,
    headers: { ...asUser(as), "idempotency-key": `activity-admin-${key}` },
    ...(payload ? { payload } : {}),
  });
}

const row = async (id: number) =>
  (await pool.query(`SELECT activity_id, logged_at, notes FROM activity_logs WHERE id = $1`, [id]))
    .rows[0];

describe("editing an activity signal (H24)", () => {
  it("changes only the supplied fields and audits before and after", async () => {
    const uid = await createUser();
    const lunch = await createMeal("Lunch");
    const dinner = await createMeal("Dinner");
    const id = await signal(uid, lunch);
    const earlier = new Date(Date.now() - 5 * 3_600_000);

    const res = await call("PATCH", id, { activityId: dinner, occurredAt: earlier.toISOString() });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ id, userId: uid });
    expect(await row(id)).toEqual({ activity_id: dinner, logged_at: earlier, notes: "first" });

    const audits = await pool.query(
      `SELECT actor_id, source, before, after FROM audit_log
        WHERE entity_type = 'presence_activity' AND action = 'manual_update' AND entity_id = $1`,
      [String(id)],
    );
    expect(audits.rows).toHaveLength(1);
    expect(audits.rows[0]).toMatchObject({
      actor_id: staff,
      source: "admin",
      before: { activity_id: lunch, notes: "[private]" },
      after: { activityId: dinner },
    });
  });

  it("sets and clears notes without touching the activity", async () => {
    const uid = await createUser();
    const lunch = await createMeal("Lunch");
    const id = await signal(uid, lunch);
    await call("PATCH", id, { notes: "late" });
    expect((await row(id)).notes).toBe("late");
    await call("PATCH", id, { notes: null });
    expect(await row(id)).toMatchObject({ activity_id: lunch, notes: null });
  });

  it("rejects a future time, an unknown log or activity, and an inactive participant", async () => {
    const uid = await createUser();
    const lunch = await createMeal("Lunch");
    const id = await signal(uid, lunch);
    const future = new Date(Date.now() + 3_600_000).toISOString();
    expect((await call("PATCH", id, { occurredAt: future })).statusCode).toBe(400);
    expect((await call("PATCH", id + 999, { notes: "x" })).statusCode).toBe(404);
    expect((await call("PATCH", id, { activityId: 999_999 })).statusCode).toBe(404);

    await pool.query(`UPDATE users SET account_state = 'removal_pending' WHERE id = $1`, [uid]);
    expect((await call("PATCH", id, { notes: "x" })).statusCode).toBe(404);
    expect((await row(id)).notes).toBe("first");
  });

  it("refuses an activity from another edition", async () => {
    const uid = await createUser();
    const lunch = await createMeal("Lunch");
    const id = await signal(uid, lunch);
    const foreign = await createActivity({ name: "Elsewhere" });
    await pool.query(
      `INSERT INTO editions (event_key, name, status) VALUES ('past', 'Past', 'active')`,
    );
    await pool.query(`UPDATE activities SET event_key = 'past' WHERE id = $1`, [foreign]);
    expect((await call("PATCH", id, { activityId: foreign })).statusCode).toBe(404);
  });

  it("requires the presence capability", async () => {
    const uid = await createUser();
    const id = await signal(uid, await createMeal("Lunch"));
    const nobody = await createUser();
    expect((await call("PATCH", id, { notes: "x" }, nobody)).statusCode).toBe(403);
  });
});

describe("removing an activity signal (H24)", () => {
  it("deletes the log and audits what was removed", async () => {
    const uid = await createUser();
    const lunch = await createMeal("Lunch");
    const id = await signal(uid, lunch);
    const res = await call("DELETE", id);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ deleted: true });
    expect(await row(id)).toBeUndefined();
    const audits = await pool.query(
      `SELECT actor_id, source, before FROM audit_log
        WHERE entity_type = 'presence_activity' AND action = 'manual_delete' AND entity_id = $1`,
      [String(id)],
    );
    expect(audits.rows).toEqual([
      { actor_id: staff, source: "admin", before: expect.objectContaining({ activity_id: lunch }) },
    ]);
  });

  it("404s for an unknown log and keeps the log of an inactive participant", async () => {
    const uid = await createUser();
    const id = await signal(uid, await createMeal("Lunch"));
    expect((await call("DELETE", id + 999)).statusCode).toBe(404);
    await pool.query(`UPDATE users SET account_state = 'removal_pending' WHERE id = $1`, [uid]);
    expect((await call("DELETE", id)).statusCode).toBe(404);
    expect(await row(id)).toBeDefined();
  });

  it("requires the presence capability", async () => {
    const uid = await createUser();
    const id = await signal(uid, await createMeal("Lunch"));
    const nobody = await createUser();
    expect((await call("DELETE", id, undefined, nobody)).statusCode).toBe(403);
    expect(await row(id)).toBeDefined();
  });
});
