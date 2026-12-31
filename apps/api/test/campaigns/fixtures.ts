import { CAPABILITIES } from "@hackos/shared/capabilities";
import { expect } from "vitest";
import { pool } from "../../src/db/pool.js";
import { createUserWithCapabilities, type useTestApp } from "../helpers.js";

export const createEditor = () =>
  createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_READ, CAPABILITIES.CAMPAIGNS_WRITE]);

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export function campaignRequests(getApp: ReturnType<typeof useTestApp>) {
  async function call(
    headers: Record<string, string>,
    method: Method,
    path = "",
    payload?: Record<string, unknown>,
  ) {
    const app = await getApp();
    return app.inject({
      method,
      url: `/api/campaigns${path}`,
      headers,
      ...(payload ? { payload } : {}),
    });
  }

  async function createCampaign(headers: Record<string, string>, name = "Applications open") {
    const res = await call(headers, "POST", "", { name, objective: "Reach new hackers" });
    expect(res.statusCode).toBe(201);
    return res.json() as { id: number; updatedAt: string };
  }

  return { call, createCampaign };
}

export async function auditRows(id: number | string, entityType = "campaign") {
  const { rows } = await pool.query(
    `SELECT actor_id, action, before, after, changed_fields FROM audit_log
      WHERE entity_type = $2 AND entity_id = $1 ORDER BY id`,
    [String(id), entityType],
  );
  return rows;
}

export const reason = (res: { json: () => { error: { details?: { code?: string } } } }) =>
  res.json().error.details?.code;

export const untilCampaignRequestsWait = (count: number) =>
  expect
    .poll(async () => {
      const { rows } = await pool.query(
        `SELECT count(*)::int AS n FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'
            AND query LIKE '%campaigns c%'`,
      );
      return rows[0].n;
    })
    .toBe(count);

/** Holds the campaign's row until `count` requests wait for it, so they really overlap. */
export async function whileCampaignIsLocked<T>(
  id: number,
  count: number,
  start: () => Promise<T>,
): Promise<T> {
  const holder = await pool.connect();
  try {
    await holder.query("BEGIN");
    await holder.query("SELECT 1 FROM campaigns WHERE id = $1 FOR UPDATE", [id]);
    const requests = start();
    await untilCampaignRequestsWait(count);
    await holder.query("COMMIT");
    return await requests;
  } finally {
    // Closing the connection also drops the lock when the wait above fails.
    holder.release(true);
  }
}

/** What a person does in their settings (H51). */
export const agree = (userIds: number[], enabled = true) =>
  pool.query(
    `INSERT INTO notification_preferences
       (user_id, category, channel, enabled, decided_at, decided_via, consented_at)
     SELECT id, 'promotional', 'email', $2, now(), 'settings', now()
       FROM unnest($1::int[]) AS person(id)
     ON CONFLICT (user_id, category, channel) DO UPDATE SET enabled = $2`,
    [userIds, enabled],
  );
