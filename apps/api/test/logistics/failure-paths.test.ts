import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it, vi } from "vitest";
import { pool } from "../../src/db/pool.js";
import {
  assignRole,
  asUser,
  createRole,
  createUser,
  createUserWithCapabilities,
  grantAttendeeRole,
  useTestApp,
} from "../helpers.js";
import { assignBadge, createIntolerance, createMeal, issueTicket } from "./fixtures.js";

const getApp = useTestApp();

const HOUR = 3_600_000;

async function post(url: string, actor: number, payload: object) {
  const app = await getApp();
  return app.inject({ method: "POST", url, headers: asUser(actor), payload });
}

/** Make every write matching `event` on `table` fail until the returned call. */
async function breakWrites(table: string, event: "INSERT" | "DELETE") {
  await pool.query(
    `CREATE OR REPLACE FUNCTION test_boom() RETURNS trigger LANGUAGE plpgsql
       AS $$ BEGIN RAISE EXCEPTION 'test boom'; END $$`,
  );
  await pool.query(
    `CREATE TRIGGER test_boom BEFORE ${event} ON ${table}
       FOR EACH ROW EXECUTE FUNCTION test_boom()`,
  );
  return () => pool.query(`DROP TRIGGER test_boom ON ${table}`);
}

describe("H25 offline meal batches survive failures", () => {
  async function setup() {
    const scanner = await createUserWithCapabilities([CAPABILITIES.ACTIVITY_SCAN]);
    const meal = await createMeal();
    const uid = await createUser();
    await assignBadge(uid, "KEEP-1");
    const send = () =>
      post(`/api/activities/${meal}/meal-scans/batch`, scanner, {
        deviceId: "device-keep",
        scans: [{ clientScanId: "keep-1", badgeId: "KEEP-1" }],
      });
    const meals = async () =>
      (await pool.query(`SELECT 1 FROM activity_logs WHERE user_id = $1`, [uid])).rowCount;
    const item = async () =>
      (await pool.query(`SELECT batch_id, status, badge_id FROM meal_scan_batch_items`)).rows[0];
    const process = async (batchId: number) => {
      const { processMealScanBatch } = await import("../../src/modules/logistics/offline-meals.js");
      return processMealScanBatch({ data: { batchId } } as never);
    };
    return { send, meals, item, process };
  }

  it("queues the original batch again when the first enqueue failed", async () => {
    const { send, item } = await setup();
    const { getQueue } = await import("../../src/lib/queues.js");
    const add = vi.spyOn(getQueue("logistics.meal-scans"), "add");
    try {
      add.mockRejectedValueOnce(new Error("valkey down"));
      expect((await send()).statusCode).toBe(500);
      const original = (await item()).batch_id;
      add.mockClear();

      expect((await send()).json()).toMatchObject({ accepted: 0, duplicate: 1 });
      expect(add.mock.calls.map(([, data]) => data.batchId)).toContain(original);
      expect(add.mock.calls[0]?.[2]).toMatchObject({ attempts: 10 });
    } finally {
      add.mockRestore();
    }
  });

  it("keeps the scan pending and fails the job on an unexpected error", async () => {
    const { send, meals, item, process } = await setup();
    const batchId = (await send()).json().batchId;
    const restore = await breakWrites("activity_logs", "INSERT");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(process(batchId)).rejects.toThrow("test boom");
      expect(log).toHaveBeenCalled();
    } finally {
      log.mockRestore();
      await restore();
    }
    expect(await item()).toMatchObject({ status: "pending", badge_id: "KEEP-1" });
    await process(batchId);
    expect(await meals()).toBe(1);
  });

  it("resumes an item left in processing by a crashed run", async () => {
    const { send, meals, process } = await setup();
    const batchId = (await send()).json().batchId;
    await pool.query(`UPDATE meal_scan_batch_items SET status = 'processing'`);
    await process(batchId);
    expect(await meals()).toBe(1);
  });
});

describe("H59 schedule audiences follow the current edition", () => {
  it("ignores role and sponsor links held only in another edition", async () => {
    await pool.query(
      `INSERT INTO editions (event_key, name, status) VALUES ('past', 'P', 'active')`,
    );
    const uid = await createUser();
    await grantAttendeeRole(uid, "participant");
    const pastRole = await createRole([], { name: "Past crew" });
    await pool.query(`UPDATE roles SET is_visible = true WHERE id = $1`, [pastRole]);
    await pool.query(
      `INSERT INTO user_roles (user_id, role_id, event_key) VALUES ($1, $2, 'past')`,
      [uid, pastRole],
    );
    const enterprise = await pool.query(
      `INSERT INTO enterprises (name, event_key) VALUES ('Past Corp', 'past') RETURNING id`,
    );
    await pool.query(`INSERT INTO sponsors (user_id, enterprise_id) VALUES ($1, $2)`, [
      uid,
      enterprise.rows[0].id,
    ]);
    const globalRole = await createRole([], { name: "Global crew" });
    await pool.query(`UPDATE roles SET is_visible = true WHERE id = $1`, [globalRole]);
    await assignRole(uid, globalRole);

    const { attendeeScheduleAudiencesForUsers, callerScheduleAudiences } = await import(
      "../../src/modules/logistics/schedule.js"
    );
    const { createAuthorizationContext } = await import("../../src/lib/capabilities.js");
    const bulk = (await attendeeScheduleAudiencesForUsers([uid])).get(uid) ?? new Set<string>();
    const caller = (await callerScheduleAudiences(createAuthorizationContext(uid))).audiences;
    expect(bulk).toContain(`role:${globalRole}`);
    expect(bulk).not.toContain(`role:${pastRole}`);
    expect(bulk).not.toContain("sponsor");
    expect([...bulk].sort()).toEqual([...caller].sort());
  });
});

describe("H23 concurrent badge rotation", () => {
  it("lets exactly one rotation of the same old badge win", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.ACCREDIT_SCAN]);
    const uid = await createUser();
    await assignBadge(uid, "RACE-OLD");
    const results = await Promise.all(
      ["RACE-A", "RACE-B"].map((newBadgeId) =>
        post("/api/accreditation/rotate", staff, {
          currentBadgeId: "RACE-OLD",
          newBadgeId,
          reason: "lost",
        }),
      ),
    );
    const codes = results.map((r) => r.statusCode);
    expect(codes.filter((code) => code === 200)).toHaveLength(1);
    expect(codes.filter((code) => code === 404 || code === 409)).toHaveLength(1);
  });

  it("rejects a rotation naming a badge the person no longer holds", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.ACCREDIT_SCAN]);
    const uid = await createUser();
    await assignBadge(uid, "HELD");
    const res = await post("/api/accreditation/rotate", staff, {
      userId: uid,
      currentBadgeId: "GONE",
      newBadgeId: "NEXT",
      reason: "lost",
    });
    expect(res.statusCode).toBe(409);
  });
});

describe("H22/H54 offline accreditation time", () => {
  async function setup() {
    const staff = await createUserWithCapabilities([CAPABILITIES.ACCREDIT_SCAN]);
    const person = async () => {
      const uid = await createUser();
      await issueTicket(uid);
      return uid;
    };
    return { staff, person };
  }

  it("dates the check-in and automatic entry at assignedAt", async () => {
    const { staff, person } = await setup();
    await pool.query(
      `INSERT INTO event_config (id, presence_auto_entry_at) VALUES (1, now() - interval '48 hours')
       ON CONFLICT (id) DO UPDATE SET presence_auto_entry_at = EXCLUDED.presence_auto_entry_at`,
    );
    const assignedAt = new Date(Date.now() - 4 * HOUR).toISOString();
    const res = await post("/api/accreditation/check-in-user", staff, {
      userId: await person(),
      badgeId: "LATE-1",
      method: "manual",
      assignedAt,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().checkedInAt).toBe(assignedAt);
    expect(res.json().presenceEntryAt).toBe(assignedAt);
  });

  it("never backdates a reused code before its last release", async () => {
    const { staff, person } = await setup();
    const first = await person();
    await post("/api/accreditation/check-in-user", staff, {
      userId: first,
      badgeId: "REUSED",
      method: "manual",
    });
    await post("/api/accreditation/remove", staff, { userId: first, reason: "returned" });
    const second = await person();
    const res = await post("/api/accreditation/check-in-user", staff, {
      userId: second,
      badgeId: "REUSED",
      method: "manual",
      assignedAt: new Date(Date.now() - 4 * HOUR).toISOString(),
    });
    expect(res.statusCode).toBe(200);
    const { rows } = await pool.query(
      `SELECT u.badge_assigned_at >= h.released_at AS fenced
         FROM users u, badge_id_history h WHERE u.id = $1 AND h.badge_id = 'REUSED'`,
      [second],
    );
    expect(rows[0].fenced).toBe(true);
  });
});

describe("H27 accreditations per hour", () => {
  it("keeps the arrival hour after the badge is rotated and removed", async () => {
    const staff = await createUserWithCapabilities([
      CAPABILITIES.ACCREDIT_SCAN,
      CAPABILITIES.LOGISTICS_STATS,
    ]);
    const uid = await createUser();
    await assignBadge(uid, "HOUR-1");
    await pool.query(
      `INSERT INTO check_in_logs (user_id, badge_id, checked_in_at)
       VALUES ($1, 'HOUR-1', '2026-01-01T09:15:00Z')`,
      [uid],
    );
    await post("/api/accreditation/rotate", staff, {
      userId: uid,
      newBadgeId: "HOUR-2",
      reason: "lost",
    });
    await post("/api/accreditation/remove", staff, { userId: uid, reason: "returned" });
    const { hourlyFlow } = await import("../../src/modules/logistics/stats.js");
    expect((await hourlyFlow()).accreditations).toEqual([
      { bucket: "2026-01-01T09:00:00.000Z", n: 1 },
    ]);
  });
});

describe("H24 presence lookup", () => {
  it("does not report a long-expired open session as inside", async () => {
    const uid = await createUser();
    await assignBadge(uid, "STALE-IN");
    await pool.query(
      `INSERT INTO time_logs (user_id, kind, scanned_at) VALUES ($1, 'in', now() - interval '5 days')`,
      [uid],
    );
    const { presenceLookup } = await import("../../src/modules/logistics/presence.js");
    const card = await presenceLookup("STALE-IN", null);
    expect(card.present).toBe(false);
    expect(card.openSince).not.toBeNull();
  });

  it("keeps another edition's help checkpoints out of the timeline", async () => {
    await pool.query(
      `INSERT INTO editions (event_key, name, status) VALUES ('past', 'P', 'active')`,
    );
    const uid = await createUser();
    await pool.query(
      `INSERT INTO help_requests
         (requester_id, description, location, routing, status, resolved_at, event_key)
       VALUES ($1, 'd', 'l', 'none', 'resolved', now(), 'past')`,
      [uid],
    );
    const staff = await createUserWithCapabilities([CAPABILITIES.PRESENCE_SCAN]);
    const app = await getApp();
    const res = await app.inject({
      method: "GET",
      url: `/api/presence/timeline/${uid}`,
      headers: asUser(staff),
    });
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain('"help"');
  });
});

describe("H54 stalled account removal", () => {
  it("logs a failed finalization and retries it on a later closer tick", async () => {
    const uid = await createUser();
    await pool.query(
      `UPDATE users SET account_state = 'removal_pending', removal_action = 'delete',
         removal_requires_exit = false, removal_started_at = now()
        WHERE id = $1`,
      [uid],
    );
    const age = async () => {
      await pool.query(`ALTER TABLE users DISABLE TRIGGER users_updated_at`);
      await pool.query(`UPDATE users SET updated_at = now() - interval '1 hour' WHERE id = $1`, [
        uid,
      ]);
      await pool.query(`ALTER TABLE users ENABLE TRIGGER users_updated_at`);
    };
    const { runPresenceEventEndCloserOnce } = await import(
      "../../src/modules/logistics/presence-closer.js"
    );
    await age();
    const restore = await breakWrites("users", "DELETE");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect((await runPresenceEventEndCloserOnce()).finalized).toEqual([]);
      expect(log).toHaveBeenCalled();
    } finally {
      log.mockRestore();
      await restore();
    }
    // Retries are spaced: nothing happens until the grace period passes again.
    expect((await runPresenceEventEndCloserOnce()).finalized).toEqual([]);
    await age();
    expect((await runPresenceEventEndCloserOnce()).finalized).toEqual([uid]);
  });
});

describe("food intolerance deletion audit (H53)", () => {
  it("records the deleted label", async () => {
    const manager = await createUserWithCapabilities([CAPABILITIES.INTOLERANCES_MANAGE]);
    const id = await createIntolerance(manager, { en: "Nuts", es: "Nueces", gl: "Noces" });
    const app = await getApp();
    const res = await app.inject({
      method: "DELETE",
      url: `/api/food-intolerances/${id}`,
      headers: asUser(manager),
    });
    expect(res.statusCode).toBe(204);
    const { rows } = await pool.query(
      `SELECT * FROM audit_log WHERE entity_type = 'food_intolerance' AND action = 'deleted'`,
    );
    expect(JSON.stringify(rows[0])).toContain("Nueces");
  });
});
