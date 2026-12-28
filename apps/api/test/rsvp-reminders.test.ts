import { describe, expect, it } from "vitest";
import { pool } from "../src/db/pool.js";
import { renderEmailTemplate, renderPushTemplate } from "../src/modules/notifications/templates.js";
import { runRsvpRemindersOnce } from "../src/modules/reminders/rsvp-reminders.js";
import { assignRole, createRole, createUser, useTestApp } from "./helpers.js";

const getApp = useTestApp();

async function activity(name: string, close: string, kinds = ["staff"]) {
  const { rows: schedules } = await pool.query(
    `INSERT INTO schedule (title, starts_at, ends_at, visibility, audiences)
     VALUES ($1, now() + interval '3 days', now() + interval '4 days', 'shown', '{}') RETURNING id`,
    [name],
  );
  const { rows } = await pool.query(
    `INSERT INTO activities (name, category, schedule_id) VALUES ($1, 'activity', $2) RETURNING id`,
    [name, schedules[0].id],
  );
  await pool.query(
    `INSERT INTO activity_rsvp_settings (activity_id, event_key, enabled, kinds, closes_at)
     VALUES ($1, 'default', true, $2, now() + $3::interval)`,
    [rows[0].id, kinds, close],
  );
  return rows[0].id as number;
}

async function staff() {
  const id = await createUser();
  await assignRole(id, await createRole());
  return id;
}

describe("RSVP self reminders", () => {
  it("only includes each person's due, offered, unanswered items and never repeats", async () => {
    await getApp();
    await pool.query("UPDATE editions SET timezone = 'Europe/Madrid' WHERE is_current");
    const alice = await staff();
    const bob = await staff();
    const participant = await createUser();
    await assignRole(participant, await createRole([], { name: "Hacker", seedKey: "participant" }));
    const due = await activity("Due", "1 hour");
    const also = await activity("Also due", "2 hours");
    const unsure = await activity("Unsure", "3 hours");
    const yes = await activity("Answered", "3 hours");
    await activity("Closed", "-1 hour");
    await activity("Later", "2 days");
    await activity("Not offered", "1 hour", ["mentor"]);
    await pool.query(
      `INSERT INTO activity_rsvps (user_id, activity_id, event_key, attending)
      VALUES ($1,$2,'default',NULL), ($1,$3,'default',true), ($4,$5,'default',false)`,
      [alice, unsure, yes, bob, also],
    );
    const testAccount = await staff();
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [testAccount]);
    expect(await runRsvpRemindersOnce()).toBe(2);
    expect(await runRsvpRemindersOnce()).toBe(0);
    const { rows } = await pool.query(
      `SELECT user_id, payload FROM notification_outbox WHERE category = 'schedule' AND channel = 'email'`,
    );
    expect(rows).toHaveLength(2);
    rows.sort((a, b) => a.user_id - b.user_id);
    expect(rows[0].user_id).toBe(alice);
    expect(rows[1].user_id).toBe(bob);
    expect(rows[1].payload.vars.items).toContain("Unsure");
    expect(rows[1].payload.vars.items).not.toContain("Also due");
    expect(rows[0].payload.vars.items).toContain("Due");
    expect(rows[0].payload.vars.items).toContain("Also due");
    expect(rows[0].payload.vars.items).not.toMatch(/Unsure|Answered|Closed|Later|Not offered/);
    expect(rows[0].payload.vars.items).toMatch(/• Due: .+ \(.+ CES?T\)/);
    // The names, and the deadline of the first one to close.
    expect(renderPushTemplate(rows[0].payload, "en").body).toMatch(
      /^Due and Also due\. Answer before \d+ \w+ at \d\d:\d\d\.$/,
    );
    expect(rows[0].payload.vars.url).toContain("/settings/profile?tab=attendance");
    expect(
      (
        await pool.query(
          `SELECT activity_id FROM activity_rsvp_reminders WHERE user_id = $1 ORDER BY activity_id`,
          [alice],
        )
      ).rows.map((r) => r.activity_id),
    ).toEqual([due, also]);
  });

  it("claims once across concurrent ticks and respects channel preferences", async () => {
    await getApp();
    const user = await staff();
    await activity("Workshop", "1 hour");
    await pool.query(
      `INSERT INTO notification_preferences (user_id, category, channel, enabled) VALUES ($1, 'schedule', 'email', false)`,
      [user],
    );
    const results = await Promise.all([runRsvpRemindersOnce(), runRsvpRemindersOnce()]);
    expect(results.reduce((a, b) => a + b, 0)).toBe(1);
    const { rows } = await pool.query(
      `SELECT channel FROM notification_outbox WHERE user_id=$1 AND category='schedule'`,
      [user],
    );
    expect(rows.map((r) => r.channel).sort()).toEqual(["in_app", "push"]);
  });

  it("renders the digest and response link in all three languages", () => {
    const payload = {
      template: "rsvp.reminder",
      vars: {
        items: "Workshop — 27 Feb (26 Feb Europe/Madrid)",
        url: "https://example.com/settings/profile?tab=attendance",
      },
    };
    for (const language of ["es", "gl", "en"] as const) {
      const rendered = renderEmailTemplate(payload, language);
      expect(rendered.text).toContain("Workshop — 27 Feb (26 Feb Europe/Madrid)");
      expect(rendered.text).toContain(payload.vars.url);
      expect(rendered.text).not.toContain("{{");
      expect(rendered.html).toContain(`href="${payload.vars.url}"`);
    }
  });

  it("does not run while the edition is closed", async () => {
    await getApp();
    await staff();
    await activity("Workshop", "1 hour");
    await pool.query(
      "UPDATE editions SET status='closed', closed_at=now() WHERE event_key='default'",
    );
    expect(await runRsvpRemindersOnce()).toBe(0);
  });
});
