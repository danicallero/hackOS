import "./env.js";
import pg from "pg";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { pool } from "../../src/db/pool.js";
import { createRole, createUser } from "../helpers.js";
import { getMailpitMessage, mailpitRecipient, waitForMailpit } from "./mailpit-helpers.js";
import { resetNotificationsState } from "./notif-helpers.js";

/**
 * Activity reminder job (H51 "recordatorios de actividades concretas del
 * horario"; issue #80). Covers the due/retry/concurrent/expired/no-recipient
 * matrix the issue's AC calls out, mirroring
 * test/notifications/dispatcher.test.ts's style for the concurrency case.
 */

beforeEach(async () => {
  await resetNotificationsState();
});

afterAll(async () => {
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});

async function createScheduleItem(startsAt: Date, type: string | null = null): Promise<number> {
  const { rows } = await pool.query(
    // A shown item needs at least one audience — schedule_visibility_requires_audience
    // a reminder is something a participant opted into, so that's the tag.
    `INSERT INTO schedule (title, starts_at, ends_at, visibility, type, audiences)
     VALUES ($1, $2::timestamptz, $2::timestamptz + interval '1 hour', 'shown', $3, '{}')
     RETURNING id`,
    [`Activity ${crypto.randomUUID()}`, startsAt, type],
  );
  return rows[0].id;
}

/** Individual opt-in (H51 rework): membership marker, not a channel choice — see service.ts REMINDER_CHANNEL_CATEGORY. */
async function optIn(userId: number, scheduleId: number): Promise<void> {
  await pool.query(
    `INSERT INTO notification_preferences (user_id, category, channel, enabled)
     VALUES ($1, $2, 'in_app', true)`,
    [userId, `schedule:${scheduleId}`],
  );
}

/** Kind opt-in (H51 rework): "remind me for every activity of this type". */
async function optInKind(userId: number, type: string): Promise<void> {
  await pool.query(
    `INSERT INTO notification_preferences (user_id, category, channel, enabled)
     VALUES ($1, $2, 'in_app', true)`,
    [userId, `schedule:type:${type}`],
  );
}

/** Restricts the shared reminder channel config to exactly `channels` (H51 rework). */
async function setReminderChannels(userId: number, channels: string[]): Promise<void> {
  const allCandidates = ["in_app", "email", "push"];
  for (const channel of allCandidates) {
    await pool.query(
      `INSERT INTO notification_preferences (user_id, category, channel, enabled)
       VALUES ($1, 'schedule', $2, $3)`,
      [userId, channel, channels.includes(channel)],
    );
  }
}

async function outboxCount(scheduleId: number): Promise<number> {
  const { rows } = await pool.query(
    `SELECT count(*)::int AS n FROM notification_outbox WHERE category = $1`,
    [`schedule:${scheduleId}`],
  );
  return rows[0].n;
}

async function remindedAt(scheduleId: number): Promise<Date | null> {
  const { rows } = await pool.query(`SELECT reminded_at FROM schedule WHERE id = $1`, [scheduleId]);
  return rows[0].reminded_at;
}

describe("schedule reminders (H51, issue #80)", () => {
  it("handles several activities with one audience and notification batch", async () => {
    const { runScheduleRemindersOnce } = await import(
      "../../src/modules/notifications/schedule-reminders.js"
    );
    const first = await createScheduleItem(new Date(Date.now() + 10 * 60_000), "meal");
    const second = await createScheduleItem(new Date(Date.now() + 15 * 60_000), "meal");
    const user = await createUser();
    await optInKind(user, "meal");
    await setReminderChannels(user, ["push"]);
    const querySpy = vi.spyOn(pg.Client.prototype, "query");
    try {
      expect(await runScheduleRemindersOnce()).toMatchObject({ reminded: 2, notified: 2 });
      expect(await outboxCount(first)).toBe(1);
      expect(await outboxCount(second)).toBe(1);
      expect(
        querySpy.mock.calls.filter(([query]) => String(query).includes("WITH due AS")),
      ).toHaveLength(1);
      expect(
        querySpy.mock.calls.filter(([query]) =>
          String(query).includes("UPDATE schedule SET reminded_at"),
        ),
      ).toHaveLength(1);
    } finally {
      querySpy.mockRestore();
    }
  });

  it("due: opted-in user gets exactly one reminder on the channels the shared reminder config chose", async () => {
    const { runScheduleRemindersOnce } = await import(
      "../../src/modules/notifications/schedule-reminders.js"
    );
    const scheduleId = await createScheduleItem(new Date(Date.now() + 10 * 60_000));
    const userId = await createUser();
    await optIn(userId, scheduleId);
    await setReminderChannels(userId, ["push"]);

    const result = await runScheduleRemindersOnce();
    expect(result.reminded).toBe(1);
    expect(result.notified).toBe(1);

    const { rows } = await pool.query(
      `SELECT user_id, channel FROM notification_outbox WHERE category = $1`,
      [`schedule:${scheduleId}`],
    );
    expect(rows).toEqual([{ user_id: userId, channel: "push" }]);
    expect(await remindedAt(scheduleId)).not.toBeNull();
  });

  it("kind: a user opted into a whole activity kind is reminded without an individual opt-in", async () => {
    const { runScheduleRemindersOnce } = await import(
      "../../src/modules/notifications/schedule-reminders.js"
    );
    const scheduleId = await createScheduleItem(new Date(Date.now() + 10 * 60_000), "meal");
    const userId = await createUser();
    await optInKind(userId, "meal");
    await setReminderChannels(userId, ["push"]);

    const result = await runScheduleRemindersOnce();
    expect(result.notified).toBe(1);

    const { rows } = await pool.query(
      `SELECT user_id, channel FROM notification_outbox WHERE category = $1`,
      [`schedule:${scheduleId}`],
    );
    expect(rows).toEqual([{ user_id: userId, channel: "push" }]);
  });

  it("shared channels: disabling a channel on the shared reminder config suppresses it for both individual and kind opt-ins", async () => {
    const { runScheduleRemindersOnce } = await import(
      "../../src/modules/notifications/schedule-reminders.js"
    );
    const individualId = await createScheduleItem(new Date(Date.now() + 10 * 60_000));
    const kindId = await createScheduleItem(new Date(Date.now() + 10 * 60_000), "meal");
    const userId = await createUser();
    await optIn(userId, individualId);
    await optInKind(userId, "meal");
    await setReminderChannels(userId, ["push"]); // email/in_app explicitly off

    await runScheduleRemindersOnce();

    const { rows } = await pool.query(
      `SELECT category, channel FROM notification_outbox WHERE user_id = $1 ORDER BY category`,
      [userId],
    );
    expect(rows).toEqual([
      { category: `schedule:${individualId}`, channel: "push" },
      { category: `schedule:${kindId}`, channel: "push" },
    ]);
  });

  it("retry: re-polling after a successful run never double-sends", async () => {
    const { runScheduleRemindersOnce } = await import(
      "../../src/modules/notifications/schedule-reminders.js"
    );
    const scheduleId = await createScheduleItem(new Date(Date.now() + 10 * 60_000));
    const userId = await createUser();
    await optIn(userId, scheduleId);
    await setReminderChannels(userId, ["email"]);

    await runScheduleRemindersOnce();
    expect(await outboxCount(scheduleId)).toBe(1);

    const again = await runScheduleRemindersOnce();
    expect(again.reminded).toBe(0);
    expect(await outboxCount(scheduleId)).toBe(1);
  });

  it("concurrent: two simultaneous runs never double-send (FOR UPDATE SKIP LOCKED)", async () => {
    const { runScheduleRemindersOnce } = await import(
      "../../src/modules/notifications/schedule-reminders.js"
    );
    const scheduleIds: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const scheduleId = await createScheduleItem(new Date(Date.now() + 10 * 60_000));
      const userId = await createUser();
      await optIn(userId, scheduleId);
      await setReminderChannels(userId, ["in_app"]);
      scheduleIds.push(scheduleId);
    }

    const [a, b] = await Promise.all([runScheduleRemindersOnce(), runScheduleRemindersOnce()]);
    expect(a.reminded + b.reminded).toBe(5);

    const { rows } = await pool.query(
      `SELECT count(*)::int AS n FROM notification_outbox WHERE category LIKE 'schedule:%'`,
    );
    expect(rows[0].n).toBe(5);
    for (const id of scheduleIds) {
      expect(await remindedAt(id)).not.toBeNull();
    }
  });

  it("expired: an item whose start already passed is never reminded", async () => {
    const { runScheduleRemindersOnce } = await import(
      "../../src/modules/notifications/schedule-reminders.js"
    );
    const scheduleId = await createScheduleItem(new Date(Date.now() - 60 * 60_000));
    const userId = await createUser();
    await optIn(userId, scheduleId);

    const result = await runScheduleRemindersOnce();
    expect(result.reminded).toBe(0);
    expect(await outboxCount(scheduleId)).toBe(0);
    expect(await remindedAt(scheduleId)).toBeNull();
  });

  it("delivers a real email through the dispatcher with a human-readable time, not raw ISO", async () => {
    const { runScheduleRemindersOnce } = await import(
      "../../src/modules/notifications/schedule-reminders.js"
    );
    const { drainOutboxOnce } = await import("../../src/modules/notifications/dispatcher.js");

    const startsAt = new Date(Date.now() + 10 * 60_000);
    const { rows } = await pool.query(
      `INSERT INTO schedule (title, starts_at, ends_at, visibility, location, audiences)
       VALUES ($1, $2::timestamptz, $2::timestamptz + interval '1 hour', 'shown', $3, '{}')
       RETURNING id`,
      [`Desayuno ${crypto.randomUUID()}`, startsAt, "Planta 1"],
    );
    const scheduleId = rows[0].id;
    const recipient = mailpitRecipient();
    const userId = await createUser({ email: recipient });
    await optIn(userId, scheduleId);
    await setReminderChannels(userId, ["email"]);

    const result = await runScheduleRemindersOnce();
    expect(result.notified).toBe(1);

    const drain = await drainOutboxOnce();
    expect(drain.sent).toBe(1);

    const message = await waitForMailpit(recipient);
    expect(message.To[0]!.Address).toBe(recipient);
    const detail = await getMailpitMessage(message.ID);
    expect(detail.Text).toContain("Planta 1");
    expect(detail.Text).not.toMatch(/\d{4}-\d{2}-\d{2}T/); // no raw ISO instant leaking into the copy
  });

  it("in-app: opting in also lands a rendered, readable row in the inbox", async () => {
    const { runScheduleRemindersOnce } = await import(
      "../../src/modules/notifications/schedule-reminders.js"
    );

    const startsAt = new Date(Date.now() + 10 * 60_000);
    const { rows } = await pool.query(
      `INSERT INTO schedule (title, starts_at, ends_at, visibility, location, audiences)
       VALUES ($1, $2::timestamptz, $2::timestamptz + interval '1 hour', 'shown', $3, '{}')
       RETURNING id`,
      ["Desayuno Sábado", startsAt, "Planta 1"],
    );
    const scheduleId = rows[0].id;
    const userId = await createUser();
    await optIn(userId, scheduleId);
    await setReminderChannels(userId, ["in_app"]);

    const result = await runScheduleRemindersOnce();
    expect(result.notified).toBe(1);

    const { rows: outboxRows } = await pool.query(
      `SELECT channel, payload FROM notification_outbox WHERE category = $1`,
      [`schedule:${scheduleId}`],
    );
    expect(outboxRows).toHaveLength(1);
    expect(outboxRows[0].channel).toBe("in_app");
    const payload = outboxRows[0].payload as { subject: string; body: string };
    expect(payload.subject).toBe("Reminder: Desayuno Sábado");
    expect(payload.body).toContain("Planta 1");
    expect(payload.body).not.toMatch(/\d{4}-\d{2}-\d{2}T/); // human time, not the raw ISO instant
  });

  it("mute override: an item-level opt-out suppresses the reminder even though its kind is subscribed", async () => {
    const { runScheduleRemindersOnce } = await import(
      "../../src/modules/notifications/schedule-reminders.js"
    );
    const mutedId = await createScheduleItem(new Date(Date.now() + 10 * 60_000), "meal");
    const siblingId = await createScheduleItem(new Date(Date.now() + 10 * 60_000), "meal");
    const userId = await createUser();
    await optInKind(userId, "meal");
    await pool.query(
      `INSERT INTO notification_preferences (user_id, category, channel, enabled)
       VALUES ($1, $2, 'push', false)`,
      [userId, `schedule:${mutedId}`],
    );
    await setReminderChannels(userId, ["push"]);

    const result = await runScheduleRemindersOnce();
    expect(result.notified).toBe(1);

    expect(await outboxCount(mutedId)).toBe(0);
    expect(await outboxCount(siblingId)).toBe(1);
  });

  it("mute override: an item-level opt-in still fires even though the kind was never subscribed", async () => {
    const { runScheduleRemindersOnce } = await import(
      "../../src/modules/notifications/schedule-reminders.js"
    );
    const scheduleId = await createScheduleItem(new Date(Date.now() + 10 * 60_000), "meal");
    const userId = await createUser();
    await optIn(userId, scheduleId);
    await setReminderChannels(userId, ["push"]);

    const result = await runScheduleRemindersOnce();
    expect(result.notified).toBe(1);
    expect(await outboxCount(scheduleId)).toBe(1);
  });

  it("no-recipient: a due item with nobody opted in sends nothing but is still marked reminded", async () => {
    const { runScheduleRemindersOnce } = await import(
      "../../src/modules/notifications/schedule-reminders.js"
    );
    const scheduleId = await createScheduleItem(new Date(Date.now() + 10 * 60_000));

    const result = await runScheduleRemindersOnce();
    expect(result.reminded).toBe(1);
    expect(result.notified).toBe(0);
    expect(await outboxCount(scheduleId)).toBe(0);
    expect(await remindedAt(scheduleId)).not.toBeNull();
  });
});

describe("schedule reminder audience and language (H51, H59)", () => {
  async function run() {
    const { runScheduleRemindersOnce } = await import(
      "../../src/modules/notifications/schedule-reminders.js"
    );
    return runScheduleRemindersOnce();
  }

  it("waits for publication and skips people outside the item's audience", async () => {
    const scheduleId = await createScheduleItem(new Date(Date.now() + 10 * 60_000));
    const otherRole = await createRole([], { name: "Guests" });
    await pool.query(
      `UPDATE schedule SET audiences = ARRAY['role:' || $2::text], publish_at = now() + interval '5 minutes'
        WHERE id = $1`,
      [scheduleId, otherRole],
    );
    const userId = await createUser();
    await optIn(userId, scheduleId);

    expect(await run()).toEqual({ reminded: 0, notified: 0 });

    await pool.query(`UPDATE schedule SET publish_at = NULL WHERE id = $1`, [scheduleId]);
    expect(await run()).toEqual({ reminded: 1, notified: 0 });
    expect(await outboxCount(scheduleId)).toBe(0);
  });

  it("renders title, weekday and labels in each recipient's language", async () => {
    const startsAt = new Date(Date.now() + 10 * 60_000);
    const scheduleId = await createScheduleItem(startsAt);
    await pool.query(
      `UPDATE schedule SET location = 'Aula 1', title_i18n = '{"es":"Cena","gl":"Cea"}'
        WHERE id = $1`,
      [scheduleId],
    );
    const users: Record<string, number> = {};
    for (const language of ["es", "gl"]) {
      users[language] = await createUser();
      await pool.query(`UPDATE users SET language = $2 WHERE id = $1`, [users[language], language]);
      await optIn(users[language], scheduleId);
    }

    expect((await run()).notified).toBe(2);

    for (const [language, title] of [
      ["es", "Cena"],
      ["gl", "Cea"],
    ] as const) {
      const { rows } = await pool.query(
        `SELECT payload->'vars' AS vars FROM notification_outbox
          WHERE user_id = $1 AND channel = 'email'`,
        [users[language]],
      );
      const weekday = new Intl.DateTimeFormat(`${language}-ES`, {
        weekday: "short",
        timeZone: "UTC",
      }).format(startsAt);
      expect(rows[0].vars.title).toBe(title);
      expect(rows[0].vars.locationLine).toBe("\n\nLugar: Aula 1");
      expect(rows[0].vars.startsAtLabel).toContain(weekday);
    }
  });
});
