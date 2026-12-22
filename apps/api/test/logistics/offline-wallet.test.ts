import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { assignBadge, createMeal, replaceLostBadge } from "./fixtures.js";

const getApp = useTestApp();
let app: App;
let scanner: number;

beforeEach(async () => {
  app = await getApp();
  scanner = await createUserWithCapabilities([CAPABILITIES.ACTIVITY_SCAN]);
});

describe("H25 offline meal scan queue", () => {
  it("accepts a local scanner batch and the worker processes each scan once", async () => {
    const meal = await createMeal();
    const uid = await createUser();
    await assignBadge(uid, "OFF-1");

    const res = await app.inject({
      method: "POST",
      url: `/api/activities/${meal}/meal-scans/batch`,
      headers: asUser(scanner),
      payload: {
        deviceId: "scanner-a",
        scans: [{ clientScanId: "scan-1", badgeId: "OFF-1" }],
      },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().accepted).toBe(1);

    const { processMealScanBatch } = await import("../../src/modules/logistics/offline-meals.js");
    await processMealScanBatch({ data: { batchId: res.json().batchId } } as never);

    const { pool } = await import("../../src/db/pool.js");
    const logs = await pool.query(
      `SELECT source_device_id, source_scan_id FROM activity_logs WHERE user_id = $1`,
      [uid],
    );
    expect(logs.rows).toHaveLength(1);
    expect(logs.rows[0].source_device_id).toBe("scanner-a");

    const inbox = await pool.query(
      `SELECT badge_id, result FROM meal_scan_batch_items WHERE batch_id = $1`,
      [res.json().batchId],
    );
    expect(inbox.rows[0].badge_id).toBeNull();
    expect(inbox.rows[0].result).toMatchObject({ registered: true, timesEaten: 1 });
    expect(inbox.rows[0].result.card).toBeUndefined();
    expect(JSON.stringify(inbox.rows[0].result)).not.toContain("Test User");

    await processMealScanBatch({ data: { batchId: res.json().batchId } } as never);
    const after = await pool.query(
      `SELECT count(*)::int AS n FROM activity_logs WHERE user_id = $1`,
      [uid],
    );
    expect(after.rows[0].n).toBe(1);
  });

  it("rejects a queued meal scan recorded before a badge replacement", async () => {
    const meal = await createMeal();
    const uid = await createUser();
    await assignBadge(uid, "OFF-REPLACED-OLD");
    const assignment = await replaceLostBadge(scanner, uid, "OFF-REPLACED-NEW");
    const { pool } = await import("../../src/db/pool.js");

    const stale = await app.inject({
      method: "POST",
      url: `/api/activities/${meal}/meal-scans/batch`,
      headers: asUser(scanner),
      payload: {
        deviceId: "scanner-replaced",
        scans: [
          {
            clientScanId: "stale-replacement-scan",
            badgeId: "OFF-REPLACED-NEW",
            allowRepeat: false,
            scannedAt: new Date(assignment.getTime() - 1_000).toISOString(),
          },
        ],
      },
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().error.code).toBe("badge_scan_before_assignment");
    expect((await pool.query(`SELECT 1 FROM meal_scan_batches`)).rowCount).toBe(0);
  });

  it("processes a queued batch after its submitting staff account is gone", async () => {
    const meal = await createMeal();
    const uid = await createUser();
    await assignBadge(uid, "OFF-NULL-ACTOR");

    const res = await app.inject({
      method: "POST",
      url: `/api/activities/${meal}/meal-scans/batch`,
      headers: asUser(scanner),
      payload: {
        deviceId: "scanner-null-actor",
        scans: [{ clientScanId: "scan-null-actor", badgeId: "OFF-NULL-ACTOR" }],
      },
    });
    expect(res.statusCode).toBe(200);

    const { pool } = await import("../../src/db/pool.js");
    await pool.query(`UPDATE meal_scan_batches SET submitted_by = NULL WHERE id = $1`, [
      res.json().batchId,
    ]);

    const { processMealScanBatch } = await import("../../src/modules/logistics/offline-meals.js");
    await expect(
      processMealScanBatch({ data: { batchId: res.json().batchId } } as never),
    ).resolves.toMatchObject({ processed: 1, failed: 0 });
    expect(
      (await pool.query(`SELECT logged_by FROM activity_logs WHERE user_id = $1`, [uid])).rows[0]
        .logged_by,
    ).toBeNull();
  });

  async function enqueue(meal: number, badges: string[]) {
    const res = await app.inject({
      method: "POST",
      url: `/api/activities/${meal}/meal-scans/batch`,
      headers: asUser(scanner),
      payload: {
        deviceId: "scanner-outcome",
        scans: badges.map((badgeId, i) => ({ clientScanId: `outcome-${i}`, badgeId })),
      },
    });
    expect(res.statusCode, res.body).toBe(200);
    return res.json().batchId as number;
  }

  async function process(batchId: number) {
    const { processMealScanBatch } = await import("../../src/modules/logistics/offline-meals.js");
    return processMealScanBatch({ data: { batchId } } as never);
  }

  it("marks a batch partial and drops the raw badge of a scan whose badge was revoked meanwhile", async () => {
    const meal = await createMeal();
    const [kept, revoked] = [await createUser(), await createUser()];
    await assignBadge(kept, "OUT-KEPT");
    await assignBadge(revoked, "OUT-REVOKED");
    const batchId = await enqueue(meal, ["OUT-KEPT", "OUT-REVOKED"]);
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(`UPDATE users SET badge_id = NULL WHERE id = $1`, [revoked]);

    expect(await process(batchId)).toMatchObject({ status: "partial", processed: 1, failed: 1 });
    const items = await pool.query(
      `SELECT status, badge_id FROM meal_scan_batch_items WHERE batch_id = $1`,
      [batchId],
    );
    expect(items.rows).toEqual([{ status: "processed", badge_id: null }]);
    expect(
      (await pool.query(`SELECT status FROM meal_scan_batches WHERE id = $1`, [batchId])).rows[0]
        .status,
    ).toBe("partial");
  });

  it("marks a batch failed when every scan lost its badge", async () => {
    const meal = await createMeal();
    const uid = await createUser();
    await assignBadge(uid, "OUT-ALL-GONE");
    const batchId = await enqueue(meal, ["OUT-ALL-GONE"]);
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(`UPDATE users SET badge_id = NULL WHERE id = $1`, [uid]);

    expect(await process(batchId)).toMatchObject({ status: "failed", processed: 0, failed: 1 });
    expect(
      (await pool.query(`SELECT 1 FROM meal_scan_batch_items WHERE batch_id = $1`, [batchId]))
        .rowCount,
    ).toBe(0);
  });

  it("drops a queued scan that predates a badge reassigned before the worker ran", async () => {
    const meal = await createMeal();
    const uid = await createUser();
    await assignBadge(uid, "OUT-REASSIGNED");
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(
      `UPDATE users SET badge_assigned_at = now() - interval '2 hours' WHERE id = $1`,
      [uid],
    );
    const queued = await app.inject({
      method: "POST",
      url: `/api/activities/${meal}/meal-scans/batch`,
      headers: asUser(scanner),
      payload: {
        deviceId: "scanner-stale",
        scans: [
          {
            clientScanId: "stale-1",
            badgeId: "OUT-REASSIGNED",
            scannedAt: new Date(Date.now() - 3_600_000).toISOString(),
          },
        ],
      },
    });
    expect(queued.statusCode, queued.body).toBe(200);
    await pool.query(`UPDATE users SET badge_assigned_at = now() WHERE id = $1`, [uid]);

    expect(await process(queued.json().batchId)).toMatchObject({ status: "failed", failed: 1 });
    expect(
      (
        await pool.query(`SELECT 1 FROM meal_scan_batch_items WHERE batch_id = $1`, [
          queued.json().batchId,
        ])
      ).rowCount,
    ).toBe(0);
    expect(
      (await pool.query(`SELECT 1 FROM activity_logs WHERE user_id = $1`, [uid])).rowCount,
    ).toBe(0);
  });

  it("keeps the error but scrubs the badge of a scan the server rejects", async () => {
    const meal = await createMeal();
    const uid = await createUser();
    await assignBadge(uid, "OUT-REJECTED");
    const batchId = await enqueue(meal, ["OUT-REJECTED"]);
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(
      `UPDATE activities SET category = 'talk', requires_scan = false WHERE id = $1`,
      [meal],
    );

    expect(await process(batchId)).toMatchObject({ status: "failed", processed: 0, failed: 1 });
    const item = await pool.query(
      `SELECT status, badge_id, error FROM meal_scan_batch_items WHERE batch_id = $1`,
      [batchId],
    );
    expect(item.rows[0]).toMatchObject({ status: "failed", badge_id: null });
    expect(item.rows[0].error).toMatchObject({ message: "Activity is not scannable" });
  });

  it("records a repeat nobody could confirm and audits it", async () => {
    const meal = await createMeal();
    const uid = await createUser();
    await assignBadge(uid, "OUT-REPEAT");
    const batchId = await enqueue(meal, ["OUT-REPEAT", "OUT-REPEAT"]);
    expect(await process(batchId)).toMatchObject({ status: "processed", processed: 2 });
    const { pool } = await import("../../src/db/pool.js");
    expect(
      (await pool.query(`SELECT 1 FROM activity_logs WHERE user_id = $1`, [uid])).rowCount,
    ).toBe(2);
    const audits = await pool.query(
      `SELECT after FROM audit_log WHERE action = 'repeat_override' AND entity_id = $1`,
      [String(uid)],
    );
    expect(audits.rows).toEqual([
      { after: { activityId: meal, timesEaten: 2, takenOffline: true } },
    ]);
  });

  it("deduplicates client scan ids from the same device", async () => {
    const meal = await createMeal();
    const uid = await createUser();
    await assignBadge(uid, "OFF-2");

    const payload = {
      deviceId: "scanner-b",
      scans: [{ clientScanId: "same", badgeId: "OFF-2" }],
    };
    const first = await app.inject({
      method: "POST",
      url: `/api/activities/${meal}/meal-scans/batch`,
      headers: asUser(scanner),
      payload,
    });
    const second = await app.inject({
      method: "POST",
      url: `/api/activities/${meal}/meal-scans/batch`,
      headers: asUser(scanner),
      payload,
    });
    expect(first.json().accepted).toBe(1);
    expect(second.json().accepted).toBe(0);
    expect(second.json().duplicate).toBe(1);
  });
});
