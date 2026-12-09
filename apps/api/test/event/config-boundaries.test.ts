import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

/** H45/H53: event settings are validated on entry and audited with their previous values. */

const getApp = useTestApp();

async function put(payload: Record<string, unknown>) {
  const app = await getApp();
  const manager = await createUserWithCapabilities([CAPABILITIES.EVENT_MANAGE]);
  return app.inject({ method: "PUT", url: "/api/event", headers: asUser(manager), payload });
}

describe("event settings boundaries (H45)", () => {
  it("refuses a timezone no clock knows, which would break every formatted date", async () => {
    expect((await put({ timezone: "Mars/Olympus_Mons" })).statusCode).toBe(400);
    expect((await put({ timezone: "Atlantic/Canary" })).statusCode).toBe(200);
  });

  it("audits the reminder that was scheduled before the save, not the new one (H53)", async () => {
    await pool.query(
      "INSERT INTO event_config (id, name, event_starts_at) VALUES (1, 'HackUDC', now() + interval '30 days')",
    );
    const first = new Date(Date.now() + 86_400_000).toISOString();
    const second = new Date(Date.now() + 2 * 86_400_000).toISOString();
    expect((await put({ eventReminderScheduledAt: first })).statusCode).toBe(200);
    expect((await put({ eventReminderScheduledAt: second })).statusCode).toBe(200);

    const { rows } = await pool.query(
      "SELECT before, after FROM audit_log WHERE entity_type = 'event_config' ORDER BY id DESC LIMIT 1",
    );
    expect(rows[0].before.eventReminder.scheduled_at).toBe(first);
    expect(rows[0].after.eventReminder.scheduled_at).toBe(second);
  });
});
