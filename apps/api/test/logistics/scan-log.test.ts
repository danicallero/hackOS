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
import { assignBadge, createActivity, issueTicket } from "./fixtures.js";

let app: App;
let operatorA: number;
let operatorB: number;
let statsStaff: number;

beforeEach(async () => {
  await truncateAll();
  const { valkey } = await import("../../src/lib/valkey.js");
  await valkey.flushdb();
  operatorA = await createUserWithCapabilities([CAPABILITIES.ACCREDIT_SCAN]);
  operatorB = await createUserWithCapabilities([CAPABILITIES.ACCREDIT_SCAN]);
  statsStaff = await createUserWithCapabilities([CAPABILITIES.LOGISTICS_STATS]);
  app ??= await buildTestApp();
});

afterAll(async () => {
  await app?.close();
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  const { pool } = await import("../../src/db/pool.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});

async function checkIn(staffId: number, badgeId: string, syntheticSubject = false) {
  const uid = await createUser();
  if (syntheticSubject) {
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [uid]);
  }
  const token = await issueTicket(uid);
  const res = await app.inject({
    method: "POST",
    url: "/api/accreditation/check-in",
    headers: asUser(staffId),
    payload: { ticketToken: token, badgeId, method: "qr" },
  });
  expect(res.statusCode).toBe(200);
  return uid;
}

describe("staff scan stats and scan-log (extends H22-H27)", () => {
  it("GET /api/me/logistics/stats counts only the caller's own scans", async () => {
    await checkIn(operatorA, "S-A1");
    await checkIn(operatorA, "S-A2");
    await checkIn(operatorB, "S-B1");

    const resA = await app.inject({
      method: "GET",
      url: "/api/me/logistics/stats",
      headers: asUser(operatorA),
    });
    expect(resA.statusCode).toBe(200);
    expect(resA.json()).toMatchObject({
      accreditationCount: 2,
      presenceCount: 0,
      activityCount: 0,
      totalCount: 2,
      uniquePeopleCount: 2,
    });
    expect(resA.json().lastScanAt).toEqual(expect.any(String));

    const resB = await app.inject({
      method: "GET",
      url: "/api/me/logistics/stats",
      headers: asUser(operatorB),
    });
    expect(resB.json().accreditationCount).toBe(1);
  });

  it("GET /api/me/logistics/stats reports hourly buckets, busiest hour, first scan and night scans", async () => {
    await pool.query(
      `INSERT INTO event_config (id, event_key, timezone) VALUES (1, 'default', 'Europe/Madrid')`,
    );
    const subjects = [await checkIn(operatorA, "S-H1"), await checkIn(operatorA, "S-H2")];
    subjects.push(await checkIn(operatorA, "S-H3"), await checkIn(operatorA, "S-H4"));
    // Madrid is UTC+1 in winter: 23:10Z and 23:50Z are night there (00:10, 00:50), 05:15Z is
    // not (06:15) although it would be in UTC.
    const times = [
      "2026-02-26T23:10:00Z",
      "2026-02-26T23:50:00Z",
      "2026-02-27T05:15:00Z",
      "2026-02-27T09:05:00Z",
    ];
    for (const [i, subject] of subjects.entries()) {
      await pool.query(`UPDATE check_in_logs SET checked_in_at = $1 WHERE user_id = $2`, [
        times[i],
        subject,
      ]);
    }

    const res = await app.inject({
      method: "GET",
      url: "/api/me/logistics/stats",
      headers: asUser(operatorA),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      totalCount: 4,
      firstScanAt: "2026-02-26T23:10:00.000Z",
      lastScanAt: "2026-02-27T09:05:00.000Z",
      hourly: [
        { hour: "2026-02-26T23:00:00.000Z", count: 2 },
        { hour: "2026-02-27T05:00:00.000Z", count: 1 },
        { hour: "2026-02-27T09:00:00.000Z", count: 1 },
      ],
      busiestHour: { hour: "2026-02-26T23:00:00.000Z", count: 2 },
      nightScans: 2,
      rank: 1,
      staffCount: 1,
    });
  });

  it("GET /api/me/logistics/stats keeps the earliest hour on a busiest-hour tie", async () => {
    const early = await checkIn(operatorA, "S-T1");
    const late = await checkIn(operatorA, "S-T2");
    await pool.query(`UPDATE check_in_logs SET checked_in_at = $1 WHERE user_id = $2`, [
      "2026-02-27T15:30:00Z",
      late,
    ]);
    await pool.query(`UPDATE check_in_logs SET checked_in_at = $1 WHERE user_id = $2`, [
      "2026-02-27T11:30:00Z",
      early,
    ]);

    const res = await app.inject({
      method: "GET",
      url: "/api/me/logistics/stats",
      headers: asUser(operatorA),
    });
    expect(res.json().busiestHour).toEqual({ hour: "2026-02-27T11:00:00.000Z", count: 1 });
  });

  it("GET /api/me/logistics/stats returns empty facts for an operator with no scans", async () => {
    await checkIn(operatorB, "S-B1");

    const res = await app.inject({
      method: "GET",
      url: "/api/me/logistics/stats",
      headers: asUser(operatorA),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      totalCount: 0,
      firstScanAt: null,
      lastScanAt: null,
      hourly: [],
      busiestHour: null,
      nightScans: 0,
      rank: null,
      staffCount: 1,
    });
  });

  it("GET /api/me/logistics/stats ranks the caller among scanning staff by total", async () => {
    await checkIn(operatorA, "S-A1");
    await checkIn(operatorB, "S-B1");
    await checkIn(operatorB, "S-B2");

    const [resA, resB] = await Promise.all(
      [operatorA, operatorB].map((id) =>
        app.inject({ method: "GET", url: "/api/me/logistics/stats", headers: asUser(id) }),
      ),
    );
    expect(resA?.json()).toMatchObject({ rank: 2, staffCount: 2 });
    expect(resB?.json()).toMatchObject({ rank: 1, staffCount: 2 });
    expect(Object.keys(resA?.json() ?? {})).not.toContain("items");
  });

  it("GET /api/logistics/stats/by-staff ranks every staff member with at least one scan", async () => {
    await checkIn(operatorA, "S-A1");
    await checkIn(operatorA, "S-A2");
    await checkIn(operatorB, "S-B1");

    const res = await app.inject({
      method: "GET",
      url: "/api/logistics/stats/by-staff",
      headers: asUser(statsStaff),
    });
    expect(res.statusCode).toBe(200);
    const items = res.json().items as Array<{ staffId: number; total: number }>;
    const a = items.find((i) => i.staffId === operatorA);
    const b = items.find((i) => i.staffId === operatorB);
    expect(a?.total).toBe(2);
    expect(b?.total).toBe(1);
    // busiest first
    expect(items[0]?.staffId).toBe(operatorA);
  });

  it("GET /api/logistics/stats/by-staff requires LOGISTICS_STATS, not just a scan capability", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/logistics/stats/by-staff",
      headers: asUser(operatorA),
    });
    expect(res.statusCode).toBe(403);
  });

  it("GET /api/logistics/scan-log defaults to the caller's own scans, most recent first", async () => {
    await checkIn(operatorA, "S-A1");
    await checkIn(operatorA, "S-A2");

    const res = await app.inject({
      method: "GET",
      url: "/api/logistics/scan-log",
      headers: asUser(operatorA),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.total).toBe(2);
    expect(body.items).toHaveLength(2);
    expect(body.items[0].source).toBe("accreditation");
    expect(body.items[0].badgeId).toBe("S-A2");
    expect(body.items[0].method).toBe("qr");
    expect(body.items[0].activityId).toBeNull();
    expect(body.items[0].doorKind).toBeNull();
    // createUser() never sets a surname (NULL in the DB) — must come back as
    // "", never the literal string "null" (a past bug: String(null) === "null").
    expect(body.items[0].subjectSurname).toBe("");
  });

  it("includes enough context to reconcile accreditation, door, and activity scans", async () => {
    const allScanner = await createUserWithCapabilities([
      CAPABILITIES.ACCREDIT_SCAN,
      CAPABILITIES.PRESENCE_SCAN,
      CAPABILITIES.ACTIVITY_SCAN,
    ]);
    const subject = await createUser();
    await assignBadge(subject, "S-CONTEXT");
    const door = await app.inject({
      method: "POST",
      url: "/api/presence/scan",
      headers: asUser(allScanner),
      payload: { badgeId: "S-CONTEXT", kind: "in" },
    });
    expect(door.statusCode).toBe(200);

    const activityId = await createActivity({
      category: "meal",
      name: "Lunch",
      requiresScan: true,
    });
    await pool.query(
      `INSERT INTO activity_logs (user_id, activity_id, notes, logged_by)
       VALUES ($1, $2, $3, $4)`,
      [subject, activityId, "Manual correction", allScanner],
    );
    await checkIn(allScanner, "S-CONTEXT-ACCREDITATION");

    const res = await app.inject({
      method: "GET",
      url: "/api/logistics/scan-log",
      headers: asUser(allScanner),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "door",
          subjectUserId: subject,
          doorKind: "in",
          doorLocation: null,
        }),
        expect.objectContaining({
          source: "activity",
          subjectUserId: subject,
          activityId,
          activityName: "Lunch",
          activityCategory: "meal",
          notes: "Manual correction",
        }),
        expect.objectContaining({
          source: "accreditation",
          badgeId: "S-CONTEXT-ACCREDITATION",
          method: "qr",
        }),
      ]),
    );
  });

  it("GET /api/logistics/scan-log rejects viewing another staff member's scans without LOGISTICS_STATS", async () => {
    await checkIn(operatorB, "S-B1");

    const res = await app.inject({
      method: "GET",
      url: `/api/logistics/scan-log?staffId=${operatorB}`,
      headers: asUser(operatorA),
    });
    expect(res.statusCode).toBe(403);
  });

  it("GET /api/logistics/scan-log allows LOGISTICS_STATS holders to view another staff member's scans", async () => {
    await checkIn(operatorB, "S-B1");

    const res = await app.inject({
      method: "GET",
      url: `/api/logistics/scan-log?staffId=${operatorB}`,
      headers: asUser(statsStaff),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().total).toBe(1);
  });

  it("keeps scan-log target and subject rows inside the reader's fixture boundary", async () => {
    const fixtureOperator = await createUserWithCapabilities([
      CAPABILITIES.ACCREDIT_SCAN,
      CAPABILITIES.LOGISTICS_STATS,
    ]);
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [fixtureOperator]);
    const fixtureSubject = await checkIn(fixtureOperator, "S-F1", true);
    await checkIn(operatorB, "S-B1");

    const realReaderView = await app.inject({
      method: "GET",
      url: `/api/logistics/scan-log?staffId=${fixtureOperator}`,
      headers: asUser(statsStaff),
    });
    expect(realReaderView.statusCode).toBe(404);

    const fixtureOwnView = await app.inject({
      method: "GET",
      url: "/api/logistics/scan-log",
      headers: asUser(fixtureOperator),
    });
    expect(fixtureOwnView.statusCode).toBe(200);
    expect(fixtureOwnView.json().items).toEqual([
      expect.objectContaining({ subjectUserId: fixtureSubject }),
    ]);

    const fixtureRealTargetView = await app.inject({
      method: "GET",
      url: `/api/logistics/scan-log?staffId=${operatorB}`,
      headers: asUser(fixtureOperator),
    });
    expect(fixtureRealTargetView.statusCode).toBe(403);
  });

  it("requires a scan or stats capability at all", async () => {
    const noCaps = await createUser();
    const res = await app.inject({
      method: "GET",
      url: "/api/logistics/scan-log",
      headers: asUser(noCaps),
    });
    expect(res.statusCode).toBe(403);
  });
});
