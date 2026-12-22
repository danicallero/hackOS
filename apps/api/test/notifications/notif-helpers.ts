import { expect } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, truncateAll } from "../helpers.js";

/** H50-H53 */

/** Flushes only this suite's logical Valkey db (env.ts). */
export async function resetNotificationsState(): Promise<void> {
  await truncateAll();
  const { valkey } = await import("../../src/lib/valkey.js");
  await valkey.flushdb();
}

/** The path for siblings that insert outbox rows directly. */
export async function enqueueOutbox(
  userId: number,
  channel: string,
  payload: unknown,
  category = "test",
): Promise<number> {
  const { rows } = await pool.query(
    `INSERT INTO notification_outbox (user_id, category, channel, payload)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [userId, category, channel, JSON.stringify(payload)],
  );
  return rows[0].id;
}

export async function getOutboxRow(id: number): Promise<{
  status: string;
  attempts: number;
  last_error: string | null;
  next_attempt_at: Date;
  sent_at: Date | null;
  read_at: Date | null;
}> {
  const { rows } = await pool.query(`SELECT * FROM notification_outbox WHERE id = $1`, [id]);
  return rows[0];
}

export async function setUserLanguage(userId: number, language: string): Promise<void> {
  await pool.query(`UPDATE users SET language = $2 WHERE id = $1`, [userId, language]);
}

export async function makeDueNow(id: number): Promise<void> {
  await pool.query(`UPDATE notification_outbox SET next_attempt_at = now() WHERE id = $1`, [id]);
}

export async function expectDeniedWithoutCapability(app: App, url: string): Promise<void> {
  expect((await app.inject({ method: "GET", url })).statusCode).toBe(401);
  const forbidden = await app.inject({ method: "GET", url, headers: asUser(await createUser()) });
  expect(forbidden.statusCode).toBe(403);
}
