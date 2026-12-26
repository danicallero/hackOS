import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import { runAnnouncementsPublisherOnce } from "../../src/modules/notifications/announcements-publisher.js";
import {
  assignRole,
  asUser,
  buildTestApp,
  createRole,
  createUser,
  createUserWithCapabilities,
} from "../helpers.js";
import { expectDeniedWithoutCapability, resetNotificationsState } from "./notif-helpers.js";

/** H50, DELTA(H50) */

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

const iso = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();

async function outboxRowsFor(category = "announcements") {
  const { rows } = await pool.query(
    `SELECT user_id, channel FROM notification_outbox WHERE category = $1 ORDER BY user_id, channel`,
    [category],
  );
  return rows as { user_id: number; channel: string }[];
}

async function broadcastCount(topic: string): Promise<number> {
  const { valkey } = await import("../../src/lib/valkey.js");
  const value = await valkey.get(`sse:seq:${topic}`);
  return value ? Number(value) : 0;
}

describe("announcement CRUD (H50)", () => {
  it("is guarded by ANNOUNCEMENTS_MANAGE: 401 anon, 403 without capability", async () => {
    const anon = await app.inject({
      method: "POST",
      url: "/api/announcements",
      payload: { title: "t", body: "b" },
    });
    expect(anon.statusCode).toBe(401);

    const plebId = await createUser();
    const forbidden = await app.inject({
      method: "POST",
      url: "/api/announcements",
      headers: asUser(plebId),
      payload: { title: "t", body: "b" },
    });
    expect(forbidden.statusCode).toBe(403);
  });

  it("creates without notifying by default and audits (H53)", async () => {
    const adminId = await createUserWithCapabilities([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);
    await createUser();

    const res = await app.inject({
      method: "POST",
      url: "/api/announcements",
      headers: asUser(adminId),
      payload: { title: "Dinner is ready", body: "Go to the canteen" },
    });
    expect(res.statusCode).toBe(201);
    const announcement = res.json();
    expect(announcement.fanned_out_at).toBeNull();
    expect(announcement.notify_users).toBe(false);
    expect(announcement.screen_placement).toBe("none");

    expect(await outboxRowsFor()).toEqual([]);

    const { rows: auditRows } = await pool.query(
      `SELECT * FROM audit_log WHERE entity_type = 'announcement' AND action = 'create'`,
    );
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0].actor_id).toBe(adminId);
    expect(String(auditRows[0].entity_id)).toBe(String(announcement.id));
  });

  it("replays a timeout retry without another announcement, audit, outbox, or broadcast", async () => {
    const adminId = await createUserWithCapabilities([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);
    const key = "announcement-timeout-retry";
    const request = {
      method: "POST" as const,
      url: "/api/announcements",
      headers: { ...asUser(adminId), "idempotency-key": key },
      payload: { title: "One delivery", body: "Only once", notifyUsers: true },
    };
    const broadcastsBefore = await broadcastCount("content");

    const first = await app.inject(request);
    expect(first.statusCode).toBe(201);
    const replay = await app.inject(request);
    expect(replay.statusCode).toBe(201);
    expect(replay.headers["idempotency-replayed"]).toBe("true");
    expect(replay.json()).toEqual(first.json());

    const [announcements, audits, outbox] = await Promise.all([
      pool.query(`SELECT id FROM announcements`),
      pool.query(
        `SELECT id FROM audit_log WHERE entity_type = 'announcement' AND action = 'create'`,
      ),
      pool.query(`SELECT id FROM notification_outbox WHERE category = 'announcements'`),
    ]);
    expect(announcements.rowCount).toBe(1);
    expect(audits.rowCount).toBe(1);
    expect(outbox.rowCount).toBe(3);
    expect(await broadcastCount("content")).toBe(broadcastsBefore + 1);

    const mismatched = await app.inject({
      ...request,
      payload: { title: "Different", body: "body" },
    });
    expect(mismatched.statusCode).toBe(409);
  });

  it("notifies every account through inbox, email and push while respecting preferences (H51)", async () => {
    const adminId = await createUserWithCapabilities([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);
    const quietId = await createUser();
    await pool.query(
      `INSERT INTO notification_preferences (user_id, category, channel, enabled)
       VALUES ($1, 'announcements', 'push', false)`,
      [quietId],
    );
    await pool.query(`UPDATE users SET language = 'gl' WHERE id = $1`, [quietId]);

    const res = await app.inject({
      method: "POST",
      url: "/api/announcements",
      headers: asUser(adminId),
      payload: {
        title: "t",
        body: "b",
        notifyUsers: true,
        screenPlacement: "embedded",
        translations: {
          es: { title: "es", body: "cuerpo es" },
          gl: { title: "gl", body: "corpo gl" },
          en: { title: "en", body: "body en" },
        },
      },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().fanned_out_at).not.toBeNull();
    expect(res.json().screen_placement).toBe("embedded");

    const rows = await outboxRowsFor();
    const quietRows = rows.filter((r) => r.user_id === quietId);
    expect(quietRows).toEqual([
      { user_id: quietId, channel: "in_app" },
      { user_id: quietId, channel: "email" },
    ]);
    expect(rows.filter((r) => r.user_id === adminId)).toEqual([
      { user_id: adminId, channel: "in_app" },
      { user_id: adminId, channel: "email" },
      { user_id: adminId, channel: "push" },
    ]);

    const { rows: payloadRows } = await pool.query(
      `SELECT payload FROM notification_outbox WHERE user_id = $1 AND channel = 'in_app'`,
      [adminId],
    );
    expect(payloadRows[0].payload).toMatchObject({ subject: "en", body: "body en" });
    const { rows: galicianPayloadRows } = await pool.query(
      `SELECT payload FROM notification_outbox WHERE user_id = $1 AND channel = 'in_app'`,
      [quietId],
    );
    expect(galicianPayloadRows[0].payload).toMatchObject({ subject: "gl", body: "corpo gl" });
  });

  it("accepts one complete language and delivers it as the fallback", async () => {
    const adminId = await createUserWithCapabilities([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);
    const recipientId = await createUser();
    await pool.query(`UPDATE users SET language = 'en' WHERE id = $1`, [recipientId]);

    const res = await app.inject({
      method: "POST",
      url: "/api/announcements",
      headers: asUser(adminId),
      payload: {
        title: "unused canonical title",
        body: "unused canonical body",
        notifyUsers: true,
        recipientUserIds: [recipientId],
        translations: {
          gl: { title: "Aviso galego", body: "Mensaxe galega" },
        },
      },
    });

    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      title: "Aviso galego",
      body: "Mensaxe galega",
      translations: { gl: { title: "Aviso galego", body: "Mensaxe galega" } },
    });

    const { rows } = await pool.query(
      `SELECT payload FROM notification_outbox WHERE user_id = $1 AND channel = 'in_app'`,
      [recipientId],
    );
    expect(rows[0].payload).toMatchObject({ subject: "Aviso galego", body: "Mensaxe galega" });
  });

  it("update and delete are audited", async () => {
    const adminId = await createUserWithCapabilities([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);
    const created = (
      await app.inject({
        method: "POST",
        url: "/api/announcements",
        headers: asUser(adminId),
        payload: { title: "before", body: "b" },
      })
    ).json();

    const updated = await app.inject({
      method: "PUT",
      url: `/api/announcements/${created.id}`,
      headers: asUser(adminId),
      payload: { title: "after" },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().title).toBe("after");
    expect(updated.json().body).toBe("b");

    const contentBroadcasts = await broadcastCount("content");
    const del = await app.inject({
      method: "DELETE",
      url: `/api/announcements/${created.id}`,
      headers: asUser(adminId),
    });
    expect(del.statusCode).toBe(200);
    expect(await broadcastCount("content")).toBe(contentBroadcasts + 1);

    const { rows } = await pool.query(
      `SELECT action FROM audit_log WHERE entity_type = 'announcement' ORDER BY id`,
    );
    expect(rows.map((r) => r.action)).toEqual(["create", "update", "delete"]);

    const gone = await app.inject({
      method: "GET",
      url: `/api/announcements/${created.id}`,
      headers: asUser(adminId),
    });
    expect(gone.statusCode).toBe(404);
  });
});

describe("a partial update keeps what it leaves out (#2037)", () => {
  async function setup() {
    const adminId = await createUserWithCapabilities([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);
    const send = async (method: "POST" | "PUT", path: string, payload: object) =>
      app.inject({
        method,
        url: `/api/announcements${path}`,
        headers: asUser(adminId),
        payload,
      });
    const read = async (id: number) =>
      (
        await app.inject({
          method: "GET",
          url: `/api/announcements/${id}`,
          headers: asUser(adminId),
        })
      ).json();
    return { send, read };
  }

  const translations = {
    es: { title: "Cena", body: "En la carpa" },
    gl: { title: "Cea", body: "Na carpa" },
  };

  it("keeps notifications, audience, channels, screen, translations and dates", async () => {
    const { send, read } = await setup();
    const role = await createRole([]);
    const { rows } = await pool.query(
      `INSERT INTO food_intolerances (label) VALUES ('{"en":"Gluten"}') RETURNING id`,
    );
    const created = await send("POST", "", {
      title: "Cena",
      body: "En la carpa",
      translations,
      notifyUsers: true,
      screenPlacement: "fullscreen",
      publishAt: iso(3_600_000),
      expiresAt: iso(7_200_000),
      roleIds: [role],
      intoleranceIds: [rows[0].id],
      channels: ["push"],
    });
    expect(created.statusCode, created.body).toBe(201);
    const id = created.json().id;
    const before = await read(id);

    const updated = await send("PUT", `/${id}`, { expiresAt: iso(10_800_000) });
    expect(updated.statusCode, updated.body).toBe(200);
    const { expires_at: movedTo, updated_at: _touched, ...rest } = await read(id);
    const { expires_at: movedFrom, updated_at: _created, ...stored } = before;
    expect(rest).toEqual(stored);
    expect(movedTo).not.toBe(movedFrom);
  });

  it("keeps the chosen people", async () => {
    const { send, read } = await setup();
    const person = await createUser();
    const created = await send("POST", "", {
      title: "t",
      body: "b",
      notifyUsers: true,
      publishAt: iso(3_600_000),
      recipientUserIds: [person],
    });
    const id = created.json().id;
    expect((await send("PUT", `/${id}`, { title: "t2" })).statusCode).toBe(200);
    const stored = await read(id);
    expect(stored.recipients.map((r: { id: number }) => r.id)).toEqual([person]);
    expect(stored.notify_users).toBe(true);
  });

  it("replaces a value sent explicitly, null and empty lists included", async () => {
    const { send, read } = await setup();
    const role = await createRole([]);
    const created = await send("POST", "", {
      title: "t",
      body: "b",
      notifyUsers: true,
      screenPlacement: "embedded",
      publishAt: iso(3_600_000),
      expiresAt: iso(7_200_000),
      roleIds: [role],
    });
    const id = created.json().id;
    const cleared = await send("PUT", `/${id}`, {
      notifyUsers: false,
      publishAt: null,
      expiresAt: null,
      roleIds: [],
    });
    expect(cleared.statusCode, cleared.body).toBe(200);
    expect(await read(id)).toMatchObject({
      notify_users: false,
      publish_at: null,
      expires_at: null,
      role_ids: [],
      screen_placement: "embedded",
    });
  });

  it("checks the result against the stored values", async () => {
    const { send } = await setup();
    const created = await send("POST", "", {
      title: "t",
      body: "b",
      notifyUsers: true,
      publishAt: iso(3_600_000),
    });
    const res = await send("PUT", `/${created.json().id}`, { expiresAt: iso(7_200_000) });
    expect(res.statusCode).toBe(400);
  });

  it("still fills in the defaults when creating", async () => {
    const { send } = await setup();
    const created = await send("POST", "", { title: "t", body: "b" });
    expect(created.json()).toMatchObject({
      translations: {},
      notify_users: false,
      screen_placement: "none",
      publish_at: null,
      expires_at: null,
      role_ids: [],
      intolerance_ids: [],
      channels: ["in_app", "email", "push"],
    });
  });
});

describe("visibility window (H50 vigencia — DELTA expires_at)", () => {
  it("rejects a screen window ending at or before it starts (H50)", async () => {
    const adminId = await createUserWithCapabilities([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);
    const publishAt = iso(120_000);
    for (const expiresAt of [iso(60_000), publishAt]) {
      const response = await app.inject({
        method: "POST",
        url: "/api/announcements",
        headers: asUser(adminId),
        payload: {
          title: "Invalid window",
          body: "Body",
          screenPlacement: "fullscreen",
          publishAt,
          expiresAt,
        },
      });
      expect(response.statusCode, response.body).toBe(400);
      expect(response.json().error.message).toMatch(/expire after/);
    }

    const listing = await app.inject({
      method: "GET",
      url: "/api/announcements",
      headers: asUser(adminId),
    });
    expect(listing.statusCode, listing.body).toBe(200);
    expect(listing.json().items).toEqual([]);
  });

  it("public feed only returns announcements inside their window", async () => {
    const adminId = await createUserWithCapabilities([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);
    const make = (payload: Record<string, unknown>) =>
      app.inject({ method: "POST", url: "/api/announcements", headers: asUser(adminId), payload });

    await make({
      title: "active",
      body: "b",
      screenPlacement: "fullscreen",
      publishAt: iso(-60_000),
      expiresAt: iso(60_000),
    });
    await make({ title: "no-window", body: "b" });
    await make({ title: "future", body: "b", publishAt: iso(60_000) });
    await make({ title: "expired", body: "b", publishAt: iso(-120_000), expiresAt: iso(-60_000) });

    const publicRes = await app.inject({ method: "GET", url: "/api/announcements/public" });
    expect(publicRes.statusCode).toBe(200);
    const titles = publicRes.json().items.map((a: { title: string }) => a.title);
    expect(titles.sort()).toEqual(["active", "no-window"]);
    expect(publicRes.json().items[0]).toMatchObject({
      screenPlacement: expect.any(String),
      publishAt: expect.anything(),
      translations: {},
    });
    expect(publicRes.json().items[0]).not.toHaveProperty("author_id");
    expect(publicRes.json().items[0]).not.toHaveProperty("notify_users");
    expect(publicRes.json().items[0]).not.toHaveProperty("fanned_out_at");

    const adminRes = await app.inject({
      method: "GET",
      url: "/api/announcements",
      headers: asUser(adminId),
    });
    expect(adminRes.json().items).toHaveLength(4);
  });

  it("future publish_at defers fan-out to the publisher; it fans out exactly once", async () => {
    const adminId = await createUserWithCapabilities([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);
    await createUser();

    const created = (
      await app.inject({
        method: "POST",
        url: "/api/announcements",
        headers: asUser(adminId),
        payload: { title: "scheduled", body: "b", notifyUsers: true, publishAt: iso(60_000) },
      })
    ).json();

    expect(created.fanned_out_at).toBeNull();
    expect(await outboxRowsFor()).toHaveLength(0);

    expect((await runAnnouncementsPublisherOnce()).published).toBe(0);

    await pool.query(`UPDATE announcements SET publish_at = now() WHERE id = $1`, [created.id]);
    expect((await runAnnouncementsPublisherOnce()).published).toBe(1);
    const afterFirst = await outboxRowsFor();
    expect(afterFirst.length).toBeGreaterThan(0);

    expect((await runAnnouncementsPublisherOnce()).published).toBe(0);
    expect(await outboxRowsFor()).toHaveLength(afterFirst.length);
  });

  it("does not send an announcement again when it is edited after going out", async () => {
    const adminId = await createUserWithCapabilities([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);
    await createUser();
    const created = (
      await app.inject({
        method: "POST",
        url: "/api/announcements",
        headers: asUser(adminId),
        payload: { title: "sent", body: "b", notifyUsers: true },
      })
    ).json();
    const sent = await outboxRowsFor();
    expect(sent.length).toBeGreaterThan(0);

    const updated = await app.inject({
      method: "PUT",
      url: `/api/announcements/${created.id}`,
      headers: asUser(adminId),
      payload: { title: "typo fixed", body: "b", notifyUsers: true },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().title).toBe("typo fixed");
    expect((await runAnnouncementsPublisherOnce()).published).toBe(0);
    expect(await outboxRowsFor()).toEqual(sent);
  });

  it("an already-expired announcement never fans out", async () => {
    const adminId = await createUserWithCapabilities([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);
    const created = (
      await app.inject({
        method: "POST",
        url: "/api/announcements",
        headers: asUser(adminId),
        payload: {
          title: "too late",
          body: "b",
          // H50: a notify-only row cannot carry expires_at.
          screenPlacement: "fullscreen",
          publishAt: iso(-120_000),
          expiresAt: iso(-60_000),
          notifyUsers: true,
        },
      })
    ).json();

    expect(created.fanned_out_at).toBeNull();
    await runAnnouncementsPublisherOnce();
    expect(await outboxRowsFor()).toHaveLength(0);
  });
});

describe("announcement delivery controls", () => {
  it("does not accept a retired audience field and reaches every account when delivery is selected", async () => {
    const adminId = await createUserWithCapabilities([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);
    const firstUserId = await createUser();
    const secondUserId = await createUser();

    const obsoleteAudience = await app.inject({
      method: "POST",
      url: "/api/announcements",
      headers: asUser(adminId),
      payload: { title: "all accounts", body: "b", notifyUsers: true, targetRole: "participant" },
    });
    expect(obsoleteAudience.statusCode).toBe(400);

    const created = await app.inject({
      method: "POST",
      url: "/api/announcements",
      headers: asUser(adminId),
      payload: { title: "all accounts", body: "b", notifyUsers: true },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).not.toHaveProperty("target_role");

    const rows = await outboxRowsFor();
    const userIds = [...new Set(rows.map((r) => r.user_id))];
    expect(userIds).toEqual([adminId, firstUserId, secondUserId]);
  });
});

describe("role, dietary, and recipient targeting (H50, DELTA 0601)", () => {
  it("reaches current holders of selected roles, narrowed by declared food intolerances", async () => {
    const adminId = await createUserWithCapabilities([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);
    const roleId = await createRole([], { name: "Meal crew" });
    const matchingId = await createUser();
    const noIntoleranceId = await createUser();
    const differentRoleId = await createUser();
    await assignRole(matchingId, roleId);
    await assignRole(noIntoleranceId, roleId);
    const otherRoleId = await createRole([], { name: "Other crew" });
    await assignRole(differentRoleId, otherRoleId);
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO food_intolerances (label) VALUES ('{"es":"Gluten","gl":"Gluten","en":"Gluten"}') RETURNING id`,
    );
    const intoleranceId = rows[0]?.id;
    expect(intoleranceId).toBeDefined();
    await pool.query(`UPDATE users SET food_intolerances = ARRAY[$2::int] WHERE id = $1`, [
      matchingId,
      intoleranceId,
    ]);

    const res = await app.inject({
      method: "POST",
      url: "/api/announcements",
      headers: asUser(adminId),
      payload: {
        title: "meal change",
        body: "b",
        notifyUsers: true,
        roleIds: [roleId],
        intoleranceIds: [intoleranceId],
      },
    });
    expect(res.statusCode).toBe(201);

    const userIds = [...new Set((await outboxRowsFor()).map((r) => r.user_id))];
    expect(userIds).toEqual([matchingId]);
  });

  it("a specific-recipient announcement only reaches the listed accounts", async () => {
    const adminId = await createUserWithCapabilities([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);
    const targetId = await createUser();
    await createUser();

    const res = await app.inject({
      method: "POST",
      url: "/api/announcements",
      headers: asUser(adminId),
      payload: {
        title: "just you",
        body: "b",
        notifyUsers: true,
        recipientUserIds: [targetId],
      },
    });
    expect(res.statusCode).toBe(201);

    const userIds = [...new Set((await outboxRowsFor()).map((r) => r.user_id))];
    expect(userIds).toEqual([targetId]);
  });

  it("rejects role or dietary targeting together with specific recipients", async () => {
    const adminId = await createUserWithCapabilities([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);
    const targetId = await createUser();

    const res = await app.inject({
      method: "POST",
      url: "/api/announcements",
      headers: asUser(adminId),
      payload: {
        title: "both",
        body: "b",
        notifyUsers: true,
        roleIds: [await createRole([], { name: "Target" })],
        recipientUserIds: [targetId],
      },
    });
    expect(res.statusCode).toBe(400);
  });

  it("rejects expiresAt on a notify-only announcement", async () => {
    const adminId = await createUserWithCapabilities([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);
    const res = await app.inject({
      method: "POST",
      url: "/api/announcements",
      headers: asUser(adminId),
      payload: {
        title: "no window",
        body: "b",
        notifyUsers: true,
        screenPlacement: "none",
        expiresAt: iso(60_000),
      },
    });
    expect(res.statusCode).toBe(400);
  });

  it("rejects specific recipients on a screen-placed announcement", async () => {
    const adminId = await createUserWithCapabilities([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);
    const targetId = await createUser();
    const res = await app.inject({
      method: "POST",
      url: "/api/announcements",
      headers: asUser(adminId),
      payload: {
        title: "on screen",
        body: "b",
        screenPlacement: "embedded",
        recipientUserIds: [targetId],
      },
    });
    expect(res.statusCode).toBe(400);
  });

  it("filters candidate channels through each recipient's own preferences, never bypassing them", async () => {
    const adminId = await createUserWithCapabilities([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);
    const pushOffId = await createUser();
    await pool.query(
      `INSERT INTO notification_preferences (user_id, category, channel, enabled)
       VALUES ($1, 'announcements', 'push', false)`,
      [pushOffId],
    );

    const res = await app.inject({
      method: "POST",
      url: "/api/announcements",
      headers: asUser(adminId),
      payload: {
        title: "push only",
        body: "b",
        notifyUsers: true,
        channels: ["push"],
        recipientUserIds: [pushOffId],
      },
    });
    expect(res.statusCode).toBe(201);
    expect(await outboxRowsFor()).toEqual([]);
  });

  it("recipient-candidates search is scoped to ANNOUNCEMENTS_MANAGE, not the broader USERS_READ", async () => {
    const adminId = await createUserWithCapabilities([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);
    const targetId = await createUser({ name: "Findable Person" });
    await createUser({ name: "Someone Else" });

    const url = "/api/announcements/recipient-candidates?q=Findable";
    await expectDeniedWithoutCapability(app, url);

    const res = await app.inject({
      method: "GET",
      url,
      headers: asUser(adminId),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().users.map((u: { id: number }) => u.id)).toEqual([targetId]);
  });

  it("a screen+notify announcement fans out exactly once and keeps its screen window independent of the fan-out", async () => {
    const adminId = await createUserWithCapabilities([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);
    await createUser();

    const created = (
      await app.inject({
        method: "POST",
        url: "/api/announcements",
        headers: asUser(adminId),
        payload: {
          title: "screen + notify",
          body: "b",
          screenPlacement: "embedded",
          notifyUsers: true,
          publishAt: iso(60_000),
          expiresAt: iso(120_000),
        },
      })
    ).json();
    expect(created.fanned_out_at).toBeNull();

    expect((await runAnnouncementsPublisherOnce()).published).toBe(0);

    await pool.query(
      `UPDATE announcements SET publish_at = now() - interval '1 second' WHERE id = $1`,
      [created.id],
    );
    expect((await runAnnouncementsPublisherOnce()).published).toBe(1);
    const afterFirst = await outboxRowsFor();
    expect(afterFirst.length).toBeGreaterThan(0);

    // still on-screen (window hasn't expired) but must not fan out again
    expect((await runAnnouncementsPublisherOnce()).published).toBe(0);
    expect(await outboxRowsFor()).toHaveLength(afterFirst.length);

    const publicRes = await app.inject({ method: "GET", url: "/api/announcements/public" });
    expect(publicRes.json().items.map((a: { id: number }) => a.id)).toContain(created.id);
  });
});

describe("read markers (announcement_reads)", () => {
  it("marks read idempotently and 404s on unknown announcements", async () => {
    const adminId = await createUserWithCapabilities([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);
    const userId = await createUser();
    const created = (
      await app.inject({
        method: "POST",
        url: "/api/announcements",
        headers: asUser(adminId),
        payload: { title: "t", body: "b" },
      })
    ).json();

    const first = await app.inject({
      method: "POST",
      url: `/api/announcements/${created.id}/read`,
      headers: asUser(userId),
    });
    expect(first.statusCode).toBe(200);

    const again = await app.inject({
      method: "POST",
      url: `/api/announcements/${created.id}/read`,
      headers: asUser(userId),
    });
    expect(again.statusCode).toBe(200);

    const { rows } = await pool.query(
      `SELECT count(*)::int AS n FROM announcement_reads WHERE announcement_id = $1 AND user_id = $2`,
      [created.id, userId],
    );
    expect(rows[0].n).toBe(1);

    const missing = await app.inject({
      method: "POST",
      url: "/api/announcements/999999/read",
      headers: asUser(userId),
    });
    expect(missing.statusCode).toBe(404);
  });
});

describe("private targeting and read markers (H50, H54)", () => {
  async function makeAdmin() {
    return createUserWithCapabilities([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);
  }

  it("never lists recipient- or dietary-targeted notices on the anonymous feed", async () => {
    const adminId = await makeAdmin();
    const userId = await createUser();
    const { rows } = await pool.query(
      `INSERT INTO food_intolerances (label) VALUES ('{"en": "Test"}'::jsonb) RETURNING id`,
    );
    const make = async (payload: Record<string, unknown>) => {
      const res = await app.inject({
        method: "POST",
        url: "/api/announcements",
        headers: asUser(adminId),
        payload: { body: "b", notifyUsers: true, ...payload },
      });
      expect(res.statusCode).toBeLessThan(300);
    };
    await make({ title: "to-one-person", recipientUserIds: [userId] });
    await make({ title: "to-dietary-group", intoleranceIds: [rows[0].id] });
    await make({ title: "to-everyone" });

    const res = await app.inject({ method: "GET", url: "/api/announcements/public" });
    expect(res.json().items.map((a: { title: string }) => a.title)).toEqual(["to-everyone"]);
  });

  it("holds the account lock until the read marker is stored", async () => {
    const adminId = await makeAdmin();
    const userId = await createUser();
    const created = (
      await app.inject({
        method: "POST",
        url: "/api/announcements",
        headers: asUser(adminId),
        payload: { title: "t", body: "b" },
      })
    ).json();

    const blocker = await pool.connect();
    const probe = await pool.connect();
    try {
      await blocker.query("BEGIN");
      await blocker.query("LOCK TABLE announcement_reads IN EXCLUSIVE MODE");
      const request = app
        .inject({
          method: "POST",
          url: `/api/announcements/${created.id}/read`,
          headers: asUser(userId),
        })
        .then((res) => res.statusCode);
      await expect
        .poll(
          async () => {
            const { rows } = await probe.query(
              `SELECT 1 FROM pg_locks WHERE relation = 'announcement_reads'::regclass AND NOT granted`,
            );
            return rows.length;
          },
          { timeout: 5000 },
        )
        .toBe(1);
      await expect(
        probe.query(`SELECT 1 FROM users WHERE id = $1 FOR UPDATE NOWAIT`, [userId]),
      ).rejects.toThrow(/could not obtain lock/);
      await blocker.query("COMMIT");
      expect(await request).toBe(200);
    } finally {
      await blocker.query("ROLLBACK").catch(() => {});
      blocker.release();
      probe.release();
    }
  });
});
