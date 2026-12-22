import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import {
  assignBadge,
  createActivity,
  createMeal,
  issueTicket,
  replaceLostBadge,
} from "./fixtures.js";

const getApp = useTestApp();
let app: App;
let scanner: number;

beforeEach(async () => {
  app = await getApp();
  scanner = await createUserWithCapabilities([CAPABILITIES.ACTIVITY_SCAN]);
});

describe("offline accreditation replay (H22, H25, H54)", () => {
  async function accredit(userId: number, badgeId: string, assignedAt?: Date) {
    const staff = await createUserWithCapabilities([CAPABILITIES.ACCREDIT_SCAN]);
    return app.inject({
      method: "POST",
      url: "/api/accreditation/check-in-user",
      headers: asUser(staff),
      payload: { userId, badgeId, method: "manual", assignedAt: assignedAt?.toISOString() },
    });
  }

  it("accepts a scan taken after an offline accreditation but before it synced", async () => {
    const meal = await createMeal();
    const uid = await createUser();
    await issueTicket(uid);
    const assignedAt = new Date(Date.now() - 60 * 60_000);
    expect((await accredit(uid, "OFF-ACC-1", assignedAt)).statusCode).toBe(200);

    const scan = await app.inject({
      method: "POST",
      url: `/api/activities/${meal}/scan`,
      headers: asUser(scanner),
      payload: {
        badgeId: "OFF-ACC-1",
        expectedUserId: uid,
        scannedAt: new Date(Date.now() - 30 * 60_000).toISOString(),
      },
    });
    expect(scan.statusCode).toBe(200);

    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query<{ badge_assigned_at: Date }>(
      `SELECT badge_assigned_at FROM users WHERE id = $1`,
      [uid],
    );
    expect(
      Math.abs((rows[0]?.badge_assigned_at.getTime() ?? 0) - assignedAt.getTime()),
    ).toBeLessThan(1000);
  });

  it("still rejects a scan that predates the recorded assignment", async () => {
    const meal = await createMeal();
    const uid = await createUser();
    await issueTicket(uid);
    expect((await accredit(uid, "OFF-ACC-2", new Date(Date.now() - 10 * 60_000))).statusCode).toBe(
      200,
    );
    const scan = await app.inject({
      method: "POST",
      url: `/api/activities/${meal}/scan`,
      headers: asUser(scanner),
      payload: {
        badgeId: "OFF-ACC-2",
        scannedAt: new Date(Date.now() - 20 * 60_000).toISOString(),
      },
    });
    expect(scan.statusCode).toBe(409);
    expect(scan.json().error.code).toBe("badge_scan_before_assignment");
  });

  it("rejects an implausible assignment time", async () => {
    const uid = await createUser();
    await issueTicket(uid);
    const future = await accredit(uid, "OFF-ACC-3", new Date(Date.now() + 60 * 60_000));
    expect(future.statusCode).toBe(400);
    const ancient = await accredit(uid, "OFF-ACC-3", new Date(Date.now() - 5 * 24 * 60 * 60_000));
    expect(ancient.statusCode).toBe(400);
    const { pool } = await import("../../src/db/pool.js");
    expect(
      (await pool.query(`SELECT 1 FROM users WHERE id = $1 AND badge_id IS NOT NULL`, [uid]))
        .rowCount,
    ).toBe(0);
  });

  it("rejects a scan whose badge ended up with someone else", async () => {
    const meal = await createMeal();
    const intended = await createUser({ name: "Intended" });
    const owner = await createUser({ name: "Real owner" });
    await assignBadge(owner, "OFF-ACC-4");
    await issueTicket(intended);
    expect((await accredit(intended, "OFF-ACC-4")).statusCode).toBe(409);
    const scan = await app.inject({
      method: "POST",
      url: `/api/activities/${meal}/scan`,
      headers: asUser(scanner),
      payload: { badgeId: "OFF-ACC-4", expectedUserId: intended },
    });
    expect(scan.statusCode).toBe(409);
    expect(scan.json().error.code).toBe("badge_owner_mismatch");
    const { pool } = await import("../../src/db/pool.js");
    expect(
      (await pool.query(`SELECT 1 FROM activity_logs WHERE user_id = $1`, [owner])).rowCount,
    ).toBe(0);
  });
});

describe("H25 meals", () => {
  it("accepts an entry ticket without an assigned badge and confirms repeats", async () => {
    const meal = await createMeal();
    const uid = await createUser({ name: "Ticket participant" });
    const ticketToken = await issueTicket(uid);
    const scan = (allowRepeat = false) =>
      app.inject({
        method: "POST",
        url: `/api/activities/${meal}/scan`,
        headers: asUser(scanner),
        payload: { ticketToken, allowRepeat },
      });
    expect((await scan()).statusCode).toBe(200);
    expect((await scan()).statusCode).toBe(409);
    expect((await scan(true)).json().timesEaten).toBe(2);
  });

  it("rejects revoked ticket credentials without creating activity logs", async () => {
    const meal = await createMeal();
    const uid = await createUser();
    const ticketToken = await issueTicket(uid);
    const { pool } = await import("../../src/db/pool.js");
    const { scannerCredentialDigest } = await import(
      "../../src/modules/logistics/credential-tombstones.js"
    );
    await pool.query(`INSERT INTO scanner_revoked_tickets (credential_digest) VALUES ($1)`, [
      scannerCredentialDigest("ticket", ticketToken),
    ]);
    const res = await app.inject({
      method: "POST",
      url: `/api/activities/${meal}/scan`,
      headers: asUser(scanner),
      payload: { ticketToken },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("ticket_revoked");
    expect(
      (await pool.query(`SELECT 1 FROM activity_logs WHERE user_id = $1`, [uid])).rowCount,
    ).toBe(0);
  });

  it("rejects unknown and ambiguous activity credentials", async () => {
    const meal = await createMeal();
    for (const payload of [
      { ticketToken: "unknown-ticket" },
      { ticketToken: "ticket", badgeId: "badge" },
      {},
    ]) {
      const res = await app.inject({
        method: "POST",
        url: `/api/activities/${meal}/scan`,
        headers: asUser(scanner),
        payload,
      });
      expect(res.statusCode).toBe(payload.ticketToken === "unknown-ticket" ? 404 : 400);
    }
  });

  it("first scan auto-registers, reports firstTime + card", async () => {
    const meal = await createMeal();
    const uid = await createUser({ name: "Mel" });
    await assignBadge(uid, "MB-1");

    const res = await app.inject({
      method: "POST",
      url: `/api/activities/${meal}/scan`,
      headers: asUser(scanner),
      payload: { badgeId: "MB-1" },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.registered).toBe(true);
    expect(body.firstTime).toBe(true);
    expect(body.timesEaten).toBe(1);
    expect(body.card.name).toBe("Mel");
  });

  it("rejects an offline activity scan recorded before a badge replacement", async () => {
    const meal = await createMeal();
    const uid = await createUser();
    await assignBadge(uid, "MB-REPLACED-OLD");
    const assignment = await replaceLostBadge(scanner, uid, "MB-REPLACED-NEW");
    const { pool } = await import("../../src/db/pool.js");

    const stale = await app.inject({
      method: "POST",
      url: `/api/activities/${meal}/scan`,
      headers: asUser(scanner),
      payload: {
        badgeId: "MB-REPLACED-NEW",
        scannedAt: new Date(assignment.getTime() - 1_000).toISOString(),
      },
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().error.code).toBe("badge_scan_before_assignment");
    expect(
      (await pool.query(`SELECT 1 FROM activity_logs WHERE user_id = $1`, [uid])).rowCount,
    ).toBe(0);
  });

  it("requires confirmation before recording repeated meal scans", async () => {
    const meal = await createMeal();
    const uid = await createUser();
    await assignBadge(uid, "MB-3");
    const { pool } = await import("../../src/db/pool.js");

    const first = await app.inject({
      method: "POST",
      url: `/api/activities/${meal}/scan`,
      headers: asUser(scanner),
      payload: { badgeId: "MB-3" },
    });
    expect(first.statusCode).toBe(200);

    const repeat = await app.inject({
      method: "POST",
      url: `/api/activities/${meal}/scan`,
      headers: asUser(scanner),
      payload: { badgeId: "MB-3" },
    });
    expect(repeat.statusCode).toBe(409);
    expect(repeat.json().repeat).toBe(true);
    expect(repeat.json().registered).toBe(false);
    const confirmed = await app.inject({
      method: "POST",
      url: `/api/activities/${meal}/scan`,
      headers: asUser(scanner),
      payload: { badgeId: "MB-3", allowRepeat: true },
    });
    expect(confirmed.statusCode).toBe(200);
    expect(confirmed.json().timesEaten).toBe(2);
    const logs = await pool.query(`SELECT * FROM activity_logs WHERE user_id = $1`, [uid]);
    expect(logs.rows).toHaveLength(2);
    const audits = await pool.query(
      `SELECT * FROM audit_log WHERE entity_type = 'meal' AND action = 'repeat_override' AND entity_id = $1`,
      [String(uid)],
    );
    expect(audits.rows).toHaveLength(1);
  });

  it("records simultaneous meal scans as separate attendance events", async () => {
    const meal = await createMeal();
    const uid = await createUser();
    await assignBadge(uid, "MB-RACE");

    const [a, b] = await Promise.all([
      app.inject({
        method: "POST",
        url: `/api/activities/${meal}/scan`,
        headers: asUser(scanner),
        payload: { badgeId: "MB-RACE" },
      }),
      app.inject({
        method: "POST",
        url: `/api/activities/${meal}/scan`,
        headers: asUser(scanner),
        payload: { badgeId: "MB-RACE" },
      }),
    ]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([200, 409]);

    const { pool } = await import("../../src/db/pool.js");
    const logs = await pool.query(`SELECT * FROM activity_logs WHERE user_id = $1`, [uid]);
    expect(logs.rows).toHaveLength(1);
  });

  it("idempotency-key replays a meal scan without double-registering", async () => {
    const meal = await createMeal();
    const uid = await createUser();
    await assignBadge(uid, "MB-IDEM");
    const headers = { ...asUser(scanner), "idempotency-key": "meal-scan-1" };

    const first = await app.inject({
      method: "POST",
      url: `/api/activities/${meal}/scan`,
      headers,
      payload: { badgeId: "MB-IDEM" },
    });
    const replay = await app.inject({
      method: "POST",
      url: `/api/activities/${meal}/scan`,
      headers,
      payload: { badgeId: "MB-IDEM" },
    });
    expect(first.statusCode).toBe(200);
    expect(replay.headers["idempotency-replayed"]).toBe("true");

    const { pool } = await import("../../src/db/pool.js");
    const logs = await pool.query(`SELECT * FROM activity_logs WHERE user_id = $1`, [uid]);
    expect(logs.rows).toHaveLength(1);
  });
});

describe("scans taken offline on several devices (H25, H26, #1399)", () => {
  async function post(actor: number, activityId: number, key: string, payload: object) {
    return app.inject({
      method: "POST",
      url: `/api/activities/${activityId}/scan`,
      headers: { ...asUser(actor), "idempotency-key": key },
      payload,
    });
  }

  async function logCount(userId: number): Promise<number> {
    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(
      `SELECT count(*)::int AS n FROM activity_logs WHERE user_id = $1`,
      [userId],
    );
    return rows[0].n;
  }

  async function repeatAudits(userId: number) {
    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(
      `SELECT after FROM audit_log WHERE action = 'repeat_override' AND entity_id = $1`,
      [String(userId)],
    );
    return rows.map((row) => row.after);
  }

  it("repeats the stored refusal for the same key and records the serving under a new one", async () => {
    const meal = await createMeal();
    const uid = await createUser();
    await assignBadge(uid, "OFF-TWO");
    const other = await createUserWithCapabilities([CAPABILITIES.ACTIVITY_SCAN]);
    const scan = { badgeId: "OFF-TWO", deviceId: "phone-b", clientScanId: "b-1" };
    expect((await post(other, meal, "a-1", { badgeId: "OFF-TWO" })).statusCode).toBe(200);

    const refused = await post(scanner, meal, "b-1", scan);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.details.code).toBe("scan_repeat_unconfirmed");
    const again = await post(scanner, meal, "b-1", scan);
    expect(again.statusCode).toBe(409);
    expect(again.headers["idempotency-replayed"]).toBe("true");
    expect(await logCount(uid)).toBe(1);

    const recorded = await post(scanner, meal, "b-1:1", {
      ...scan,
      allowRepeat: true,
      takenOffline: true,
    });
    expect(recorded.statusCode).toBe(200);
    expect(recorded.json()).toMatchObject({ registered: true, repeat: true, timesEaten: 2 });
    expect(await repeatAudits(uid)).toEqual([
      { activityId: meal, timesEaten: 2, takenOffline: true },
    ]);
  });

  it("audits a repeat the operator confirmed without the offline mark", async () => {
    const meal = await createMeal();
    const uid = await createUser();
    await assignBadge(uid, "OFF-CONFIRMED");
    await post(scanner, meal, "c-1", { badgeId: "OFF-CONFIRMED" });
    await post(scanner, meal, "c-2", { badgeId: "OFF-CONFIRMED", allowRepeat: true });
    expect(await repeatAudits(uid)).toEqual([{ activityId: meal, timesEaten: 2 }]);
  });

  it("records one device scan once when two operators send it at the same time", async () => {
    const meal = await createMeal();
    const uid = await createUser();
    await assignBadge(uid, "OFF-RELAY");
    const other = await createUserWithCapabilities([CAPABILITIES.ACTIVITY_SCAN]);
    const scan = {
      badgeId: "OFF-RELAY",
      allowRepeat: true,
      deviceId: "phone-a",
      clientScanId: "relay-1",
    };
    const sent = await Promise.all([
      post(scanner, meal, "relay-1", scan),
      post(other, meal, "relay-1", scan),
    ]);
    expect(sent.map((res) => res.statusCode)).toEqual([200, 200]);
    expect(await logCount(uid)).toBe(1);
    expect(await repeatAudits(uid)).toEqual([]);
  });

  it("refuses a device scan already recorded for someone else", async () => {
    const meal = await createMeal();
    const [first, second] = [await createUser(), await createUser()];
    await assignBadge(first, "OFF-SRC-1");
    await assignBadge(second, "OFF-SRC-2");
    const source = { deviceId: "phone-a", clientScanId: "src-1" };
    await post(scanner, meal, "src-1", { badgeId: "OFF-SRC-1", ...source });
    const reused = await post(scanner, meal, "src-2", { badgeId: "OFF-SRC-2", ...source });
    expect(reused.statusCode).toBe(409);
    expect(reused.json().error.details.code).toBe("idempotency_payload_mismatch");
    expect(await logCount(second)).toBe(0);
  });

  it("refuses half of a device scan identity", async () => {
    const meal = await createMeal();
    const half = await post(scanner, meal, "half", { badgeId: "X", deviceId: "phone-a" });
    expect(half.statusCode).toBe(400);
  });
});

describe("H26 registrable (non-meal) activities", () => {
  it("requires confirmation before recording repeated scans", async () => {
    const workshop = await createActivity({ requiresScan: true, name: "Workshop" });
    const uid = await createUser();
    await assignBadge(uid, "WB-1");

    const first = await app.inject({
      method: "POST",
      url: `/api/activities/${workshop}/scan`,
      headers: asUser(scanner),
      payload: { badgeId: "WB-1" },
    });
    expect(first.json().firstTime).toBe(true);

    const second = await app.inject({
      method: "POST",
      url: `/api/activities/${workshop}/scan`,
      headers: asUser(scanner),
      payload: { badgeId: "WB-1" },
    });
    expect(second.statusCode).toBe(409);
    expect(second.json().registered).toBe(false);
    expect(second.json().repeat).toBe(true);

    const confirmed = await app.inject({
      method: "POST",
      url: `/api/activities/${workshop}/scan`,
      headers: asUser(scanner),
      payload: { badgeId: "WB-1", allowRepeat: true },
    });
    expect(confirmed.statusCode).toBe(200);

    const { pool } = await import("../../src/db/pool.js");
    const logs = await pool.query(`SELECT * FROM activity_logs WHERE user_id = $1`, [uid]);
    expect(logs.rows).toHaveLength(2);
    const audits = await pool.query(
      `SELECT * FROM audit_log
        WHERE entity_type = 'activity' AND action = 'repeat_override' AND entity_id = $1`,
      [String(uid)],
    );
    expect(audits.rows).toHaveLength(1);
  });

  it("rejects scanning an activity that is neither a meal nor requires_scan", async () => {
    const plain = await createActivity({ requiresScan: false, name: "Plain" });
    const uid = await createUser();
    await assignBadge(uid, "PB-1");
    const res = await app.inject({
      method: "POST",
      url: `/api/activities/${plain}/scan`,
      headers: asUser(scanner),
      payload: { badgeId: "PB-1" },
    });
    expect(res.statusCode).toBe(400);
  });
});
