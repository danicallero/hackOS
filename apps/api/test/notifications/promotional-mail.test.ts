import "./env.js";
import { createEmailVerificationToken } from "better-auth/api";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { App } from "../../src/app.js";
import { config } from "../../src/config.js";
import { pool } from "../../src/db/pool.js";
import { buildExportBundle } from "../../src/modules/exports/bundle.js";
import {
  promotionalMailRecipients,
  stopPromotionalMail,
} from "../../src/modules/notifications/promotional-consent.js";
import { notify } from "../../src/modules/notifications/service.js";
import {
  promotionalMailHeaders,
  signUnsubscribeToken,
} from "../../src/modules/notifications/unsubscribe-link.js";
import { asUser, buildTestApp, createUser } from "../helpers.js";
import { resetNotificationsState } from "./notif-helpers.js";

/** H51, #1420 */

let app: App;

beforeAll(async () => {
  app = await buildTestApp();
});

beforeEach(async () => {
  await resetNotificationsState();
});

afterAll(async () => {
  await app?.close();
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});

function choose(userId: number, enabled: boolean, channel = "email") {
  return app.inject({
    method: "PUT",
    url: "/api/me/notification-preferences",
    headers: asUser(userId),
    payload: { preferences: [{ category: "promotional", channel, enabled }] },
  });
}

function fromLink(path: "" | "/undo", token: string) {
  return app.inject({ method: "POST", url: `/api/unsubscribe${path}`, payload: { token } });
}

function oneClick(
  token: string,
  payload = "List-Unsubscribe=One-Click",
  type = "application/x-www-form-urlencoded",
) {
  return app.inject({
    method: "POST",
    url: `/api/unsubscribe/${token}`,
    headers: { "content-type": type },
    payload,
  });
}

async function canGetMail(userId: number): Promise<boolean> {
  return (await promotionalMailRecipients(pool, [userId])).has(userId);
}

async function storedChoice(userId: number) {
  const { rows } = await pool.query(
    `SELECT enabled, decided_at, decided_via, consented_at FROM notification_preferences
      WHERE user_id = $1 AND category = 'promotional'`,
    [userId],
  );
  return rows[0];
}

async function history(userId: number) {
  const { rows } = await pool.query(
    `SELECT actor_id, subject_user_id, actor_kind, source, action, before, after FROM audit_log
      WHERE action LIKE 'promotional_mail.%' AND entity_id = $1::text ORDER BY id`,
    [userId],
  );
  return rows;
}

async function consentingUser(): Promise<number> {
  const userId = await createUser();
  expect((await choose(userId, true)).statusCode).toBe(200);
  return userId;
}

describe("consent to promotional email", () => {
  it("is off until the person turns it on, and records who, when and where", async () => {
    const userId = await createUser();
    expect(await canGetMail(userId)).toBe(false);

    const saved = await choose(userId, true);
    expect(saved.json().overrides).toEqual([
      { category: "promotional", channel: "email", enabled: true },
    ]);
    expect(await canGetMail(userId)).toBe(true);
    const choice = await storedChoice(userId);
    expect(choice).toMatchObject({ enabled: true, decided_via: "settings" });
    expect(choice.consented_at).toEqual(choice.decided_at);

    await choose(userId, false);
    expect(await canGetMail(userId)).toBe(false);
    expect(await history(userId)).toEqual([
      {
        actor_id: userId,
        subject_user_id: userId,
        actor_kind: "user",
        source: "web",
        action: "promotional_mail.allowed",
        before: { promotionalMail: null },
        after: { promotionalMail: true, method: "settings" },
      },
      expect.objectContaining({
        action: "promotional_mail.stopped",
        before: { promotionalMail: true },
        after: { promotionalMail: false, method: "settings" },
      }),
    ]);
  });

  it("keeps the first date and one history entry when the same choice is repeated", async () => {
    const userId = await consentingUser();
    const first = await storedChoice(userId);
    await choose(userId, true);
    expect(await storedChoice(userId)).toEqual(first);
    expect(await history(userId)).toHaveLength(1);
  });

  it("only exists for email and is not asked for in the first-run prompt", async () => {
    const userId = await createUser();
    expect((await choose(userId, true, "push")).statusCode).toBe(400);
    const prompt = await app.inject({
      method: "POST",
      url: "/api/me/notification-preferences/onboarding",
      headers: asUser(userId),
      payload: { preferences: [{ category: "promotional", channel: "email", enabled: true }] },
    });
    expect(prompt.statusCode).toBe(400);
    expect(await canGetMail(userId)).toBe(false);
  });

  it("is in the person's data export with its history (H54)", async () => {
    const userId = await consentingUser();
    await fromLink("", signUnsubscribeToken(userId));
    const bundle = (await buildExportBundle(userId)) as {
      notifications: { preferences: unknown[] };
      audit: { action: string }[];
    };
    expect(bundle.notifications.preferences).toEqual([
      {
        category: "promotional",
        channel: "email",
        enabled: false,
        decided_at: expect.any(Date),
        decided_via: "email_link",
        consented_at: expect.any(Date),
        address_failed_at: null,
      },
    ]);
    expect(bundle.audit.map((entry) => entry.action)).toEqual([
      "promotional_mail.allowed",
      "promotional_mail.stopped",
    ]);
  });

  it("cannot be stored without its evidence", async () => {
    const userId = await createUser();
    await expect(
      pool.query(
        `INSERT INTO notification_preferences (user_id, category, channel, enabled)
         VALUES ($1, 'promotional', 'email', true)`,
        [userId],
      ),
    ).rejects.toThrow(/notification_preferences_promotional_evidence/);
  });

  it("answers for many people at once and leaves out accounts that cannot be written to", async () => {
    const [ready, unverified, closing, neverAsked] = [
      await consentingUser(),
      await consentingUser(),
      await consentingUser(),
      await createUser(),
    ];
    await pool.query(`UPDATE users SET email_verified = false WHERE id = $1`, [unverified]);
    await pool.query(
      `UPDATE users SET account_state = 'removal_pending', removal_started_at = now() WHERE id = $1`,
      [closing],
    );
    expect(await promotionalMailRecipients(pool, [ready, unverified, closing, neverAsked])).toEqual(
      new Set([ready]),
    );
    expect(await promotionalMailRecipients(pool, [])).toEqual(new Set());
  });

  it("decides a promotional notice and never an operational one", async () => {
    const channelsOf = async (userId: number, category: string) => {
      const ids = await notify(pool, { userId, category, payload: { subject: "s", body: "b" } });
      const { rows } = await pool.query(
        `SELECT channel FROM notification_outbox WHERE id = ANY($1::int[]) ORDER BY channel`,
        [ids],
      );
      return rows.map((row) => row.channel);
    };
    const userId = await createUser();
    expect(await channelsOf(userId, "promotional")).toEqual([]);
    await choose(userId, true);
    expect(await channelsOf(userId, "promotional")).toEqual(["email"]);
    await fromLink("", signUnsubscribeToken(userId));
    expect(await channelsOf(userId, "promotional")).toEqual([]);
    for (const category of ["application", "announcements", "schedule", "auth"]) {
      expect(await channelsOf(userId, category)).toEqual(["in_app", "email", "push"]);
    }
  });
});

describe("unsubscribing from the email link", () => {
  it("works signed out, once, and records the link as the origin", async () => {
    const userId = await consentingUser();
    const token = signUnsubscribeToken(userId);
    for (let i = 0; i < 2; i += 1) {
      const res = await fromLink("", token);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ subscribed: false });
    }
    expect(await canGetMail(userId)).toBe(false);
    const entries = await history(userId);
    expect(entries).toHaveLength(2);
    expect(entries[1]).toMatchObject({
      actor_id: userId,
      actor_kind: "token",
      source: "email_link",
      action: "promotional_mail.stopped",
      after: { promotionalMail: false, method: "email_link" },
    });
  });

  it("records one withdrawal when two requests race", async () => {
    const userId = await consentingUser();
    const first = await pool.connect();
    try {
      await first.query("BEGIN");
      expect(await stopPromotionalMail(first, userId, "one_click")).toBe(true);
      const second = fromLink("", signUnsubscribeToken(userId));
      await vi.waitFor(async () => {
        const { rowCount } = await pool.query(
          `SELECT 1 FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'`,
        );
        expect(rowCount).toBe(1);
      });
      await first.query("COMMIT");
      expect((await second).json()).toEqual({ subscribed: false });
    } finally {
      first.release();
    }
    expect(await history(userId)).toHaveLength(2);
    expect(await storedChoice(userId)).toMatchObject({ decided_via: "one_click" });
  });

  it("changes nothing when the link is only opened", async () => {
    const userId = await consentingUser();
    const token = signUnsubscribeToken(userId);
    const res = await app.inject({ method: "GET", url: `/api/unsubscribe/${token}` });
    expect(res.statusCode).toBe(302);
    expect(new URL(res.headers.location as string)).toMatchObject({
      pathname: "/unsubscribe",
      search: "",
      hash: `#token=${token}`,
    });
    expect(await canGetMail(userId)).toBe(true);
  });

  it("gives the same answer for a closed account and refuses every token it did not sign", async () => {
    const userId = await consentingUser();
    const token = signUnsubscribeToken(userId);
    const missing = signUnsubscribeToken(2_000_000_000);
    expect((await fromLink("", missing)).json()).toEqual((await fromLink("", token)).json());
    expect((await fromLink("/undo", missing)).json()).toEqual({ subscribed: false });

    const [, mac] = token.split(".");
    for (const forged of [`${userId + 1}.${mac}`, `${userId}.`, `${userId}`, "x", `.${mac}`]) {
      const res = await fromLink("", forged);
      expect(res.statusCode).toBe(404);
      expect(res.json().error.details.code).toBe("unsubscribe_link_invalid");
    }
  });

  it("does not carry the address", async () => {
    const userId = await createUser({ email: "someone@example.com" });
    const token = signUnsubscribeToken(userId);
    expect(token).not.toMatch(/someone|example/);
    expect(Buffer.from(token, "base64url").toString()).not.toMatch(/someone|example/);
  });

  it("stops one address from trying links without end", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 31; i += 1) statuses.push((await fromLink("", "x")).statusCode);
    expect(statuses.filter((status) => status === 404)).toHaveLength(30);
    expect(statuses.at(-1)).toBe(429);
  });
});

describe("one-click unsubscribe (RFC 8058)", () => {
  it("accepts the request the headers announce", async () => {
    const userId = await consentingUser();
    const headers = promotionalMailHeaders(userId);
    expect(headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    const url = new URL(/^<(.+)>$/.exec(headers["List-Unsubscribe"] as string)?.[1] as string);
    const res = await app.inject({
      method: "POST",
      url: url.pathname,
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: headers["List-Unsubscribe-Post"],
    });
    expect(res.statusCode).toBe(200);
    expect(await storedChoice(userId)).toMatchObject({ enabled: false, decided_via: "one_click" });
  });

  it("accepts a multipart body and refuses a request without the field", async () => {
    const userId = await consentingUser();
    const token = signUnsubscribeToken(userId);
    expect((await oneClick(token, "other=1")).statusCode).toBe(400);
    expect(
      (await app.inject({ method: "POST", url: `/api/unsubscribe/${token}` })).statusCode,
    ).toBe(400);
    expect(await canGetMail(userId)).toBe(true);

    const multipart =
      '--b\r\nContent-Disposition: form-data; name="List-Unsubscribe"\r\n\r\nOne-Click\r\n--b--\r\n';
    expect((await oneClick(token, multipart, "multipart/form-data; boundary=b")).statusCode).toBe(
      200,
    );
    expect(await canGetMail(userId)).toBe(false);
  });

  it("limits each link, not the mail provider that sends many", async () => {
    const people = await Promise.all(Array.from({ length: 12 }, () => createUser()));
    const tokens = people.map(signUnsubscribeToken);
    for (const token of tokens) expect((await oneClick(token)).statusCode).toBe(200);
    for (let i = 0; i < 9; i += 1) await oneClick(tokens[0] as string);
    expect((await oneClick(tokens[0] as string)).statusCode).toBe(429);
    expect((await oneClick(tokens[1] as string)).statusCode).toBe(200);
  });
});

describe("undoing an unsubscribe", () => {
  it("restores the consent given in the settings, with its date", async () => {
    const userId = await consentingUser();
    const { consented_at } = await storedChoice(userId);
    const token = signUnsubscribeToken(userId);
    await oneClick(token);
    expect((await fromLink("/undo", token)).json()).toEqual({ subscribed: true });
    expect(await canGetMail(userId)).toBe(true);
    expect(await storedChoice(userId)).toMatchObject({ consented_at, decided_via: "email_link" });
    expect((await history(userId)).map((entry) => entry.action)).toEqual([
      "promotional_mail.allowed",
      "promotional_mail.stopped",
      "promotional_mail.allowed",
    ]);
    expect((await fromLink("/undo", token)).json()).toEqual({ subscribed: false });
  });

  it("never creates consent the person did not give", async () => {
    const userId = await createUser();
    const token = signUnsubscribeToken(userId);
    expect((await fromLink("/undo", token)).json()).toEqual({ subscribed: false });
    await fromLink("", token);
    expect(await storedChoice(userId)).toMatchObject({ enabled: false, consented_at: null });
    expect((await fromLink("/undo", token)).json()).toEqual({ subscribed: false });
    expect(await canGetMail(userId)).toBe(false);
  });

  it("does not reverse a choice made in the settings", async () => {
    const userId = await consentingUser();
    await choose(userId, false);
    const token = signUnsubscribeToken(userId);
    await fromLink("", token);
    expect((await fromLink("/undo", token)).json()).toEqual({ subscribed: false });
    expect(await canGetMail(userId)).toBe(false);
  });

  it("closes after an hour", async () => {
    const userId = await consentingUser();
    await stopPromotionalMail(pool, userId, "email_link");
    await pool.query(
      `UPDATE notification_preferences SET decided_at = now() - interval '61 minutes'
        WHERE user_id = $1`,
      [userId],
    );
    const res = await fromLink("/undo", signUnsubscribeToken(userId));
    expect(res.json()).toEqual({ subscribed: false });
    expect(await canGetMail(userId)).toBe(false);
  });
});

describe("consent at sign-up (H1, H51)", () => {
  const email = "ada@example.com";

  async function signUp(promotionalMail?: unknown) {
    const res = await app.inject({
      method: "POST",
      url: "/api/auth/sign-up/email",
      payload: {
        email,
        password: "correct-horse-9",
        name: "Ada",
        surname: "Example",
        promotionalMail,
      },
    });
    expect(res.statusCode).toBe(200);
    const { rows } = await pool.query<{ id: number }>(`SELECT id FROM users WHERE email = $1`, [
      email,
    ]);
    expect(rows).toHaveLength(1);
    return (rows[0] as { id: number }).id;
  }

  async function verify() {
    const token = await createEmailVerificationToken(config.BETTER_AUTH_SECRET, email);
    const res = await app.inject({
      method: "POST",
      url: "/api/auth/verify-email/confirm",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: new URL(config.WEB_URL).origin,
      },
      payload: new URLSearchParams({ token, callback: "/verify-email?verified=1" }).toString(),
    });
    expect(res.statusCode).toBeLessThan(400);
  }

  it("becomes consent, with its origin, when the address is verified", async () => {
    const userId = await signUp(true);
    expect(await storedChoice(userId)).toBeUndefined();
    expect(await history(userId)).toEqual([]);
    await verify();
    const choice = await storedChoice(userId);
    expect(choice).toMatchObject({ enabled: true, decided_via: "sign_up" });
    expect(choice.consented_at).toEqual(choice.decided_at);
    expect(await canGetMail(userId)).toBe(true);
    expect(await history(userId)).toEqual([
      expect.objectContaining({
        actor_id: userId,
        action: "promotional_mail.allowed",
        after: { promotionalMail: true, method: "sign_up" },
      }),
    ]);
  });

  it.each([undefined, false, "true", 1])("takes %j as no answer", async (answer) => {
    const userId = await signUp(answer);
    await verify();
    expect(await storedChoice(userId)).toBeUndefined();
  });

  it.each([
    ["marked and then empty", true, false],
    ["empty and then marked", false, true],
  ])("is not consent when the address signs up twice, %s", async (_case, first, second) => {
    const userId = await signUp(first);
    await signUp(second);
    await verify();
    expect(await storedChoice(userId)).toBeUndefined();
  });

  it("does not change the choice of someone who verified the address", async () => {
    const userId = await signUp(true);
    await verify();
    const allowed = await storedChoice(userId);
    await signUp(false);
    expect(await storedChoice(userId)).toEqual(allowed);
  });

  it("keeps what the person chose in the settings before verifying", async () => {
    const userId = await signUp(true);
    await choose(userId, false);
    const refused = await storedChoice(userId);
    await verify();
    expect(await storedChoice(userId)).toEqual(refused);
  });

  it("creates the account and verifies the address even if the consent cannot be saved", async () => {
    const userId = await signUp(true);
    await pool.query(
      "ALTER TABLE notification_preferences ADD CONSTRAINT broken CHECK (category <> 'promotional') NOT VALID",
    );
    try {
      await verify();
    } finally {
      await pool.query("ALTER TABLE notification_preferences DROP CONSTRAINT broken");
    }
    const { rows } = await pool.query("SELECT email_verified FROM users WHERE id = $1", [userId]);
    expect(rows).toEqual([{ email_verified: true }]);
    expect(await canGetMail(userId)).toBe(false);
  });

  it("lets the undo of a link restore it", async () => {
    const userId = await signUp(true);
    await verify();
    const token = signUnsubscribeToken(userId);
    await fromLink("", token);
    expect((await storedChoice(userId)).enabled).toBe(false);
    await fromLink("/undo", token);
    expect((await storedChoice(userId)).enabled).toBe(true);
  });
});
