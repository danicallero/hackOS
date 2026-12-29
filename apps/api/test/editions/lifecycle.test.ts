import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS } from "@hackos/shared/events";
import { describe, expect, it, vi } from "vitest";
import { pool } from "../../src/db/pool.js";
import {
  assignRole,
  asUser,
  createRole,
  createUser,
  createUserWithCapabilities,
  makeCurrentEdition,
  useTestApp,
} from "../helpers.js";

/** docs/features/editions.md §3-§4, H53, H8 */
const getApp = useTestApp();

function idem(userId: number): Record<string, string> {
  return { ...asUser(userId), "idempotency-key": crypto.randomUUID() };
}

async function seedCurrentEdition(key = "e2026"): Promise<void> {
  await makeCurrentEdition(key, "HackUDC 2026");
}

async function createEdition(key: string, status: "draft" | "active" | "closed"): Promise<void> {
  await pool.query(
    `INSERT INTO editions (event_key, name, status, closed_at)
     VALUES ($1, $1, $2, CASE WHEN $2 = 'closed' THEN now() END)`,
    [key, status],
  );
}

async function superadmin(): Promise<number> {
  const userId = await createUser();
  const roleId = await createRole([CAPABILITIES.ADMIN_ALL], { isProtected: true });
  await assignRole(userId, roleId);
  return userId;
}

async function seedLiveEdition(key: string) {
  const owner = await createUser();
  const enterprise = await pool.query(
    "INSERT INTO enterprises (name, event_key) VALUES ('Acme', $1) RETURNING id",
    [key],
  );
  await pool.query("INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)", [
    enterprise.rows[0].id,
    owner,
  ]);
  const challenge = await pool.query(
    "INSERT INTO challenges (enterprise_id, title) VALUES ($1, 'Build') RETURNING id, event_key",
    [enterprise.rows[0].id],
  );
  const draft = await pool.query(
    `INSERT INTO repos (name, submission_status, event_key) VALUES ('Draft', 'draft', $1) RETURNING id`,
    [key],
  );
  const submitted = await pool.query(
    `INSERT INTO repos (name, submission_status, submitted_at, event_key)
     VALUES ('Done', 'submitted', now(), $1) RETURNING id`,
    [key],
  );
  const room = await pool.query(
    "INSERT INTO rooms (name, event_key) VALUES ('R1', $1) RETURNING id",
    [key],
  );
  await pool.query("UPDATE rooms SET is_paused = false WHERE id = $1", [room.rows[0].id]);
  const waiting = await pool.query(
    "INSERT INTO queue_entries (challenge_id, repo_id, status) VALUES ($1, $2, 'waiting') RETURNING id",
    [challenge.rows[0].id, draft.rows[0].id],
  );
  const presenting = await pool.query(
    `INSERT INTO queue_entries (challenge_id, repo_id, status, assigned_room_id)
     VALUES ($1, $2, 'presenting', $3) RETURNING id`,
    [challenge.rows[0].id, submitted.rows[0].id, room.rows[0].id],
  );
  const judge = await createUser();
  await pool.query(
    "INSERT INTO judging_session (judge_id, queue_entry_id, room_id) VALUES ($1, $2, $3)",
    [judge, presenting.rows[0].id, room.rows[0].id],
  );
  const requester = await createUser();
  const requester2 = await createUser();
  const helper = await createUser();
  const open = await pool.query(
    `INSERT INTO help_requests (requester_id, description, location, routing, event_key)
     VALUES ($1, 'Help', 'Table 1', 'none', $2) RETURNING id`,
    [requester, key],
  );
  const claimed = await pool.query(
    `INSERT INTO help_requests (requester_id, description, location, routing, status, claimed_by,
       claimed_at, meeting_mode, event_key)
     VALUES ($1, 'Help', 'Table 2', 'none', 'claimed', $2, now(), 'on_my_way', $3) RETURNING id`,
    [requester2, helper, key],
  );
  await pool.query(
    `INSERT INTO helpdesk_open_windows (starts_at, ends_at, event_key)
     VALUES (now() - interval '1 hour', now() + interval '1 hour', $1),
            (now() + interval '1 day', now() + interval '1 day 2 hours', $1)`,
    [key],
  );
  return {
    challengeEdition: challenge.rows[0].event_key as string,
    draftRepo: draft.rows[0].id as number,
    submittedRepo: submitted.rows[0].id as number,
    waitingEntry: waiting.rows[0].id as number,
    presentingEntry: presenting.rows[0].id as number,
    roomId: room.rows[0].id as number,
    requesters: [requester, requester2, helper],
    openRequest: open.rows[0].id as number,
    claimedRequest: claimed.rows[0].id as number,
  };
}

async function publishedEvents(
  run: () => Promise<unknown>,
): Promise<{ topic: string; type: string; data: Record<string, unknown> }[]> {
  const { valkey } = await import("../../src/lib/valkey.js");
  const { config } = await import("../../src/config.js");
  const prefix = `sse:${config.SSE_NAMESPACE}:`;
  const sub = valkey.duplicate({ enableOfflineQueue: true });
  const events: { topic: string; type: string; data: Record<string, unknown> }[] = [];
  sub.on("pmessage", (_pattern: string, channel: string, message: string) => {
    const line = message.split("\n").find((l) => l.startsWith("data: "));
    if (!line) return;
    const event = JSON.parse(line.slice("data: ".length));
    events.push({ topic: channel.slice(prefix.length), type: event.type, data: event.data });
  });
  await sub.psubscribe(`${prefix}*`);
  try {
    await run();
    // H53: already-published events arrive before this subscriber's PONG.
    await sub.ping();
  } finally {
    await sub.quit();
  }
  return events;
}

describe("edition lifecycle (H8, H53)", () => {
  it("broadcasts the queue, room and help request changes its closing effects cause (H29-H40, H64-H66)", async () => {
    const app = await getApp();
    await seedCurrentEdition();
    const seeded = await seedLiveEdition("e2026");
    const admin = await superadmin();

    const events = await publishedEvents(() =>
      app.inject({ method: "POST", url: "/api/editions/e2026/close", headers: idem(admin) }),
    );

    const entryIds = events
      .filter((e) => e.topic === "queue" && e.type === EVENTS.QUEUE_ENTRY_CHANGED)
      .map((e) => (e.data as { id: number; status: string }).id);
    expect(entryIds.sort()).toEqual([seeded.waitingEntry, seeded.presentingEntry].sort());
    expect(
      events
        .filter((e) => e.type === EVENTS.QUEUE_ENTRY_CHANGED)
        .every((e) => e.data.status === "cancelled"),
    ).toBe(true);
    expect(events.filter((e) => e.type === EVENTS.QUEUE_ROOM_CHANGED).map((e) => e.data)).toEqual([
      { roomId: seeded.roomId, isPaused: true },
    ]);
    const helpEvents = events.filter((e) => e.type === EVENTS.HELPDESK_REQUEST_CHANGED);
    expect(helpEvents.map((e) => e.topic).sort()).toEqual(
      seeded.requesters.map((id) => `user:${id}`).sort(),
    );
    expect(helpEvents.every((e) => e.data.status === "cancelled")).toBe(true);
  });

  it("lets a current-edition organizer edit a draft while the current edition is closed", async () => {
    const app = await getApp();
    await seedCurrentEdition();
    await createEdition("e2027", "draft");
    const organizer = await createUser();
    const roleId = await createRole([CAPABILITIES.EVENT_MANAGE]);
    await assignRole(organizer, roleId);
    await pool.query(
      "UPDATE editions SET status = 'closed', closed_at = now() WHERE event_key = 'e2026'",
    );

    const res = await app.inject({
      method: "PATCH",
      url: "/api/editions/e2027",
      headers: idem(organizer),
      payload: { name: "Renamed draft" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ eventKey: "e2027", name: "Renamed draft" });
  });

  it("answers 401 to an anonymous write while the edition is closed, not edition_closed", async () => {
    const app = await getApp();
    await seedCurrentEdition();
    await pool.query(
      "UPDATE editions SET status = 'closed', closed_at = now() WHERE event_key = 'e2026'",
    );
    const res = await app.inject({
      method: "POST",
      url: "/api/editions",
      payload: { eventKey: "e2030", name: "Nope" },
    });
    expect(res.statusCode).toBe(401);
    const roles = await app.inject({
      method: "POST",
      url: "/api/roles",
      payload: { name: "x", position: 1 },
    });
    expect(roles.statusCode).toBe(401);
  });

  it("lets a signed-in non-participant read a past edition but not write to it", async () => {
    const app = await getApp();
    await seedCurrentEdition();
    await createEdition("old", "closed");
    const outsider = await createUser();
    const read = await app.inject({
      method: "GET",
      url: "/api/public/event",
      headers: { ...asUser(outsider), "x-edition": "old" },
    });
    expect(read.statusCode).toBe(200);
    const write = await app.inject({
      method: "POST",
      url: "/api/editions",
      headers: { ...idem(outsider), "x-edition": "old" },
      payload: { eventKey: "e2031", name: "Nope" },
    });
    expect(write.statusCode).toBe(403);
    const me = await app.inject({
      method: "GET",
      url: "/api/editions",
      headers: { ...asUser(outsider), "x-edition": "old" },
    });
    expect(me.statusCode).toBe(403);
  });

  it("creates a draft edition, rejects a duplicate key and requires event:manage", async () => {
    const app = await getApp();
    await seedCurrentEdition();
    const manager = await createUserWithCapabilities([CAPABILITIES.EVENT_MANAGE]);
    const outsider = await createUser();

    const created = await app.inject({
      method: "POST",
      url: "/api/editions",
      headers: idem(manager),
      payload: { eventKey: "e2027", name: "HackUDC 2027" },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ eventKey: "e2027", status: "draft", isCurrent: false });

    const duplicate = await app.inject({
      method: "POST",
      url: "/api/editions",
      headers: idem(manager),
      payload: { eventKey: "e2027", name: "Again" },
    });
    expect(duplicate.statusCode).toBe(409);

    const denied = await app.inject({
      method: "POST",
      url: "/api/editions",
      headers: idem(outsider),
      payload: { eventKey: "e2028", name: "Nope" },
    });
    expect(denied.statusCode).toBe(403);

    const { rows } = await pool.query(
      "SELECT action FROM audit_log WHERE entity_type = 'edition' AND entity_id = 'e2027'",
    );
    expect(rows.map((row) => row.action)).toEqual(["created"]);
  });

  it("activates an edition: the previous one keeps its settings, fresh windows, idempotent", async () => {
    const app = await getApp();
    await seedCurrentEdition();
    await pool.query(
      `UPDATE editions SET hacking_starts_at = now(), hacking_ends_at = now() + interval '1 day',
         onboarding_config = '{"steps":["welcome"]}', wifi_password = 'secret' WHERE is_current`,
    );
    await createEdition("e2027", "draft");
    const manager = await createUserWithCapabilities([CAPABILITIES.EVENT_MANAGE]);

    const res = await app.inject({
      method: "POST",
      url: "/api/editions/e2027/activate",
      headers: idem(manager),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ eventKey: "e2027", status: "active", isCurrent: true });

    const config = await pool.query(
      "SELECT event_key, hacking_starts_at, onboarding_config FROM edition_settings WHERE is_current",
    );
    expect(config.rows[0]).toMatchObject({
      event_key: "e2027",
      hacking_starts_at: null,
      onboarding_config: {},
    });
    const previous = await pool.query(
      "SELECT status, onboarding_config, wifi_password FROM editions WHERE event_key = 'e2026'",
    );
    expect(previous.rows[0]).toEqual({
      status: "active",
      onboarding_config: { steps: ["welcome"] },
      wifi_password: null,
    });

    // The manager's role belonged to e2026; the global superadmin can repeat it.
    const admin = await superadmin();
    const again = await app.inject({
      method: "POST",
      url: "/api/editions/e2027/activate",
      headers: idem(admin),
    });
    expect(again.statusCode).toBe(200);
    const audits = await pool.query(
      "SELECT count(*)::int AS n FROM audit_log WHERE entity_type = 'edition' AND action = 'activated'",
    );
    expect(audits.rows[0].n).toBe(1);
  });

  it("gives each edition its own settings when switching and coming back (H45, H53)", async () => {
    const app = await getApp();
    await seedCurrentEdition();
    const admin = await superadmin();
    const settings = (day: string, own: Record<string, unknown>) => ({
      eventStartsAt: `${day}T08:00:00.000Z`,
      eventEndsAt: `${day}T20:00:00.000Z`,
      hackingStartsAt: `${day}T09:00:00.000Z`,
      hackingEndsAt: `${day}T19:00:00.000Z`,
      projectDraftsOpenAt: `${day}T09:30:00.000Z`,
      projectSubmissionsCloseAt: `${day}T18:00:00.000Z`,
      helpersStartAt: `${day}T10:00:00.000Z`,
      helpersEndAt: `${day}T17:00:00.000Z`,
      projectGalleryOpensAt: `${day}T19:30:00.000Z`,
      presenceAutoEntryAt: `${day}T08:30:00.000Z`,
      ...own,
    });
    const first = settings("2026-02-27", {
      name: "First",
      taglineI18n: { en: "One", es: "Uno", gl: "Un" },
      timezone: "Europe/Madrid",
      showStartCountdown: true,
      projectDraftVisibility: "attendees",
      projectGalleryAudience: "public",
      projectMaxTeamSize: 4,
      projectGithubRequired: true,
      presenceCertaintyWindowMinutes: 600,
      venueName: "Hall A",
      venueLatitude: 43.3,
      venueLongitude: -8.4,
      wifiSsid: "net-a",
      passFrontFields: [{ label: "A", value: "front" }],
      passBackFields: [{ label: "A", value: "back" }],
      requireSponsorShirtSize: true,
      requireSponsorDietary: true,
      requireStaffShirtSize: true,
      requireStaffDietary: true,
      mealPlanCutoffHours: 12,
      shirtSizes: ["S", "M"],
    });
    const second = settings("2027-02-26", {
      name: "Second",
      taglineI18n: { en: "Two", es: "Dos", gl: "Dous" },
      timezone: "Atlantic/Canary",
      showStartCountdown: false,
      projectDraftVisibility: "public",
      projectGalleryAudience: "attendees",
      projectMaxTeamSize: 6,
      projectGithubRequired: false,
      presenceCertaintyWindowMinutes: 800,
      venueName: "Hall B",
      venueLatitude: 42.9,
      venueLongitude: -8.5,
      wifiSsid: "net-b",
      passFrontFields: [{ label: "B", value: "front" }],
      passBackFields: [{ label: "B", value: "back" }],
      requireSponsorShirtSize: false,
      requireSponsorDietary: false,
      requireStaffShirtSize: false,
      requireStaffDietary: false,
      mealPlanCutoffHours: 48,
      shirtSizes: ["L", "XL"],
    });
    const call = async (method: "GET" | "PUT" | "POST", url: string, payload?: object) => {
      const response = await app.inject({ method, url, headers: idem(admin), payload });
      expect(response.statusCode, response.body).toBeLessThan(300);
      return response.json();
    };
    const publicName = async () => (await call("GET", "/api/public/event")).name;

    await call("PUT", "/api/event", { ...first, wifiPassword: "secret" });
    await pool.query("UPDATE editions SET tv_language = 'gl' WHERE is_current");
    await call("POST", "/api/editions", { eventKey: "e2027", name: "Second" });
    expect(await publicName()).toBe("First");

    await call("POST", "/api/editions/e2027/activate");
    expect(await publicName()).toBe("Second");
    // Rules are copied from the current edition; what describes one event starts empty.
    expect(await call("GET", "/api/event")).toMatchObject({
      name: "Second",
      projectMaxTeamSize: 4,
      shirtSizes: ["S", "M"],
      mealPlanCutoffHours: 12,
      venueName: null,
      wifiSsid: null,
      wifiPassword: null,
      tagline: null,
      passFrontFields: [],
      passBackFields: [],
      eventStartsAt: null,
      hackingStartsAt: null,
      helpersStartAt: null,
      helpersEndAt: null,
      showStartCountdown: false,
    });
    await call("PUT", "/api/event", second);
    await pool.query("UPDATE editions SET tv_language = 'en' WHERE is_current");

    await call("POST", "/api/editions/e2026/activate");
    expect(await publicName()).toBe("First");
    expect(await call("GET", "/api/event")).toMatchObject({ ...first, wifiPassword: null });
    await call("POST", "/api/editions/e2027/activate");
    expect(await call("GET", "/api/event")).toMatchObject(second);
    const { rows } = await pool.query(
      "SELECT event_key, tv_language FROM editions WHERE tv_language IS NOT NULL ORDER BY 1",
    );
    expect(rows).toEqual([
      { event_key: "e2026", tv_language: "gl" },
      { event_key: "e2027", tv_language: "en" },
    ]);
  });

  it("judges a past project by its own edition's team size (H20, H21)", async () => {
    await seedCurrentEdition();
    await pool.query("UPDATE editions SET project_max_team_size = 2 WHERE is_current");
    const { rows } = await pool.query(
      `INSERT INTO repos (name, submission_status, submitted_at, event_key)
       VALUES ('Past', 'submitted', now(), 'e2026') RETURNING id`,
    );
    for (let member = 0; member < 2; member++) {
      await pool.query(
        "INSERT INTO submissions (repo_id, user_id, status) VALUES ($1, $2, 'active')",
        [rows[0].id, await createUser()],
      );
    }
    await makeCurrentEdition("e2027");
    await pool.query("UPDATE editions SET project_max_team_size = 1 WHERE is_current");
    const eligible = async () =>
      (
        await pool.query("SELECT eligible FROM project_eligibility WHERE repo_id = $1", [
          rows[0].id,
        ])
      ).rows[0].eligible;
    expect(await eligible()).toBe(true);
    await pool.query("UPDATE editions SET project_max_team_size = 1 WHERE event_key = 'e2026'");
    expect(await eligible()).toBe(false);
  });

  it("renders a past edition's pass with that edition's settings (H28, H45)", async () => {
    await seedCurrentEdition();
    await pool.query("UPDATE editions SET venue_name = 'Old hall' WHERE is_current");
    const { rows } = await pool.query(
      `INSERT INTO wallet_passes (user_id, purpose, platform, serial_number, authentication_token, status)
       VALUES ($1, 'ticket', 'apple', 'past', 'token', 'voided') RETURNING *`,
      [await createUser()],
    );
    await makeCurrentEdition("e2027", "Another event");
    await pool.query("UPDATE editions SET venue_name = 'New hall' WHERE is_current");
    const { passPayload } = await import("../../src/modules/wallet/wallet-apple-payload.js");
    const payload = JSON.stringify(await passPayload(rows[0]));
    expect(payload).toContain("Old hall");
    expect(payload).not.toContain("New hall");
  });

  it("closes an edition with its effects, notifies nobody and becomes read-only", async () => {
    const app = await getApp();
    await seedCurrentEdition();
    const seeded = await seedLiveEdition("e2026");
    expect(seeded.challengeEdition).toBe("e2026");
    const manager = await createUserWithCapabilities([
      CAPABILITIES.EVENT_MANAGE,
      CAPABILITIES.ACCREDIT_SCAN,
      CAPABILITIES.USERS_READ,
    ]);
    const outboxBefore = await pool.query("SELECT count(*)::int AS n FROM notification_outbox");

    const res = await app.inject({
      method: "POST",
      url: "/api/editions/e2026/close",
      headers: idem(manager),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      edition: { eventKey: "e2026", status: "closed" },
      effects: {
        projectsNotSubmitted: 1,
        queueEntriesCancelled: 2,
        judgingSessionsEnded: 1,
        roomsPaused: 1,
        helpRequestsCancelled: 2,
        helpWindowsClosed: 2,
      },
    });

    const repos = await pool.query("SELECT id, submission_status FROM repos ORDER BY id");
    expect(repos.rows.map((row) => row.submission_status)).toEqual(["not_submitted", "submitted"]);
    const entries = await pool.query("SELECT status FROM queue_entries ORDER BY id");
    expect(entries.rows.map((row) => row.status)).toEqual(["cancelled", "cancelled"]);
    const history = await pool.query(
      "SELECT previous_status FROM queue_history WHERE action = 'edition_close' ORDER BY queue_entry_id",
    );
    expect(history.rows.map((row) => row.previous_status)).toEqual(["waiting", "presenting"]);
    const sessions = await pool.query("SELECT ended_at FROM judging_session");
    expect(sessions.rows[0].ended_at).not.toBeNull();
    const requests = await pool.query("SELECT status FROM help_requests ORDER BY id");
    expect(requests.rows.map((row) => row.status)).toEqual(["cancelled", "cancelled"]);
    const windows = await pool.query(
      "SELECT count(*)::int AS n, bool_and(ends_at <= now()) AS ended FROM helpdesk_open_windows",
    );
    expect(windows.rows[0]).toEqual({ n: 1, ended: true });
    const outboxAfter = await pool.query("SELECT count(*)::int AS n FROM notification_outbox");
    expect(outboxAfter.rows[0].n).toBe(outboxBefore.rows[0].n);

    const again = await app.inject({
      method: "POST",
      url: "/api/editions/e2026/close",
      headers: idem(manager),
    });
    expect(again.json()).toMatchObject({ edition: { status: "closed" }, effects: null });

    const me = await app.inject({ method: "GET", url: "/api/me", headers: asUser(manager) });
    const capabilities = me.json().capabilities as string[];
    expect(capabilities).toContain(CAPABILITIES.USERS_READ);
    expect(capabilities).not.toContain(CAPABILITIES.ACCREDIT_SCAN);
    const write = await app.inject({
      method: "PATCH",
      url: "/api/editions/e2026",
      headers: idem(manager),
      payload: { name: "Renamed" },
    });
    expect(write.statusCode).toBe(409);
    expect(write.json().error.code).toBe("edition_closed");

    // The database guard backs the route guard for any direct write.
    await expect(
      pool.query("UPDATE repos SET name = 'x' WHERE id = $1", [seeded.submittedRepo]),
    ).rejects.toMatchObject({ code: "HKE01" });

    const audit = await pool.query(
      "SELECT after FROM audit_log WHERE entity_type = 'edition' AND action = 'closed'",
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0].after.effects.queueEntriesCancelled).toBe(2);
  });

  it("never sends what was scheduled when the edition closed, even after a reopen (H50, H52)", async () => {
    const app = await getApp();
    await seedCurrentEdition();
    const recipient = await createUser();
    await pool.query(
      `INSERT INTO announcements (title, body, notify_users, screen_placement, publish_at, channels)
       VALUES ('Prizes', 'Soon', true, 'embedded', now() + interval '1 day', ARRAY['in_app'])`,
    );
    await pool.query(
      "INSERT INTO event_email_reminders (scheduled_at) VALUES (now() + interval '1 day')",
    );
    const admin = await superadmin();
    const closed = await app.inject({
      method: "POST",
      url: "/api/editions/e2026/close",
      headers: idem(admin),
    });
    expect(closed.json().effects).toMatchObject({
      announcementNotificationsCancelled: 1,
      eventRemindersCancelled: 1,
    });
    await app.inject({ method: "POST", url: "/api/editions/e2026/reopen", headers: idem(admin) });
    await pool.query("UPDATE announcements SET publish_at = now() - interval '1 minute'");

    const { runAnnouncementsPublisherOnce } = await import(
      "../../src/modules/notifications/announcements-publisher.js"
    );
    expect(await runAnnouncementsPublisherOnce()).toEqual({ published: 0 });
    const outbox = await pool.query(
      "SELECT 1 FROM notification_outbox WHERE user_id = $1 AND category = 'announcements'",
      [recipient],
    );
    expect(outbox.rowCount).toBe(0);
    const reminder = await pool.query("SELECT status FROM event_email_reminders");
    expect(reminder.rows).toEqual([{ status: "cancelled" }]);
    const audits = await pool.query(
      "SELECT action FROM audit_log WHERE entity_type = 'event_email_reminder'",
    );
    expect(audits.rows).toEqual([{ action: "cancelled" }]);
  });

  it("asks for a Live Activity sync when an edition closes (H19, H38)", async () => {
    const app = await getApp();
    await seedCurrentEdition();
    const { getQueue } = await import("../../src/lib/queues.js");
    const { LIVE_ACTIVITIES_KICK_JOB, LIVE_ACTIVITIES_QUEUE } = await import(
      "../../src/lib/live-activities-kick.js"
    );
    const queue = getQueue(LIVE_ACTIVITIES_QUEUE);
    await queue.obliterate({ force: true });
    const admin = await superadmin();
    await app.inject({ method: "POST", url: "/api/editions/e2026/close", headers: idem(admin) });
    const jobs = await queue.getJobs(["delayed", "waiting"]);
    expect(jobs.map((job) => job.name)).toContain(LIVE_ACTIVITIES_KICK_JOB);
  });

  it("applies a current-edition PATCH like an event settings edit (H28, H45, H53)", async () => {
    const app = await getApp();
    await seedCurrentEdition();
    const admin = await superadmin();
    await pool.query(
      `INSERT INTO wallet_passes (user_id, purpose, platform, serial_number, authentication_token, update_tag)
       VALUES ($1, 'ticket', 'apple', 'serial-1', 'token', '1')`,
      [admin],
    );
    const patch = (payload: object) =>
      app.inject({
        method: "PATCH",
        url: "/api/editions/e2026",
        headers: idem(admin),
        payload,
      });

    const inverted = await patch({
      startsAt: "2026-11-02T10:00:00Z",
      endsAt: "2026-11-01T10:00:00Z",
    });
    expect(inverted.statusCode).toBe(400);

    const renamed = await patch({ name: "HackUDC renamed" });
    expect(renamed.statusCode).toBe(200);
    const pass = await pool.query("SELECT update_tag FROM wallet_passes");
    expect(pass.rows[0].update_tag).not.toBe("1");
    const audits = await pool.query("SELECT 1 FROM audit_log WHERE entity_type = 'event_config'");
    expect(audits.rowCount).toBe(1);
  });

  it("refuses to create an edition that ends before it starts (H45)", async () => {
    const app = await getApp();
    await seedCurrentEdition();
    const admin = await superadmin();
    const create = (payload: object) =>
      app.inject({ method: "POST", url: "/api/editions", headers: idem(admin), payload });

    const inverted = await create({
      eventKey: "e2031",
      name: "Backwards",
      startsAt: "2031-11-02T10:00:00Z",
      endsAt: "2031-11-01T10:00:00Z",
    });
    expect(inverted.statusCode).toBe(400);
    const valid = await create({
      eventKey: "e2031",
      name: "Forwards",
      startsAt: "2031-11-01T10:00:00Z",
      endsAt: "2031-11-02T10:00:00Z",
    });
    expect(valid.statusCode).toBe(201);
  });

  it("waits for the event settings lock before editing an edition (H45)", async () => {
    const app = await getApp();
    await seedCurrentEdition();
    const admin = await superadmin();
    const holder = await pool.connect();
    let done = false;
    try {
      await holder.query("BEGIN");
      await holder.query("SELECT pg_advisory_xact_lock(603, 1)");
      const patching = app
        .inject({
          method: "PATCH",
          url: "/api/editions/e2026",
          headers: idem(admin),
          payload: { name: "Later" },
        })
        .then((res) => {
          done = true;
          return res;
        });
      await vi.waitFor(async () => {
        const waiting = await pool.query(
          "SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND classid = 603 AND NOT granted",
        );
        expect(waiting.rowCount).toBe(1);
      });
      expect(done).toBe(false);
      await holder.query("COMMIT");
      expect((await patching).statusCode).toBe(200);
    } finally {
      holder.release();
    }
  });

  it("serializes concurrent closes so the effects apply exactly once", async () => {
    const app = await getApp();
    await seedCurrentEdition();
    await seedLiveEdition("e2026");
    const manager = await createUserWithCapabilities([CAPABILITIES.EVENT_MANAGE]);
    const results = await Promise.all(
      [0, 1, 2].map(() =>
        app.inject({ method: "POST", url: "/api/editions/e2026/close", headers: idem(manager) }),
      ),
    );
    expect(results.map((res) => res.statusCode)).toEqual([200, 200, 200]);
    expect(results.filter((res) => res.json().effects !== null)).toHaveLength(1);
    const history = await pool.query(
      "SELECT count(*)::int AS n FROM queue_history WHERE action = 'edition_close'",
    );
    expect(history.rows[0].n).toBe(2);
  });

  it("reopens a closed edition: editing returns, final states stay", async () => {
    const app = await getApp();
    await seedCurrentEdition();
    const seeded = await seedLiveEdition("e2026");
    const manager = await createUserWithCapabilities([CAPABILITIES.EVENT_MANAGE]);
    await app.inject({ method: "POST", url: "/api/editions/e2026/close", headers: idem(manager) });

    // event:manage counts as a read capability in a closed edition, and lifecycle routes are
    // global.
    const reopened = await app.inject({
      method: "POST",
      url: "/api/editions/e2026/reopen",
      headers: { ...idem(manager), "x-edition": "e2026" },
    });
    expect(reopened.statusCode).toBe(200);
    expect(reopened.json()).toMatchObject({ status: "active" });

    await pool.query("UPDATE repos SET name = 'Editable' WHERE id = $1", [seeded.submittedRepo]);
    const requests = await pool.query("SELECT status FROM help_requests ORDER BY id");
    expect(requests.rows.map((row) => row.status)).toEqual(["cancelled", "cancelled"]);
    const repo = await pool.query("SELECT submission_status FROM repos WHERE id = $1", [
      seeded.draftRepo,
    ]);
    expect(repo.rows[0].submission_status).toBe("not_submitted");

    const noop = await app.inject({
      method: "POST",
      url: "/api/editions/e2026/reopen",
      headers: idem(manager),
    });
    expect(noop.statusCode).toBe(200);
    const audits = await pool.query(
      "SELECT action FROM audit_log WHERE entity_type = 'edition' ORDER BY id",
    );
    expect(audits.rows.map((row) => row.action)).toEqual(["closed", "reopened"]);
  });

  it("refuses to activate a closed edition or to close a draft", async () => {
    const app = await getApp();
    await seedCurrentEdition();
    await createEdition("e2025", "closed");
    await createEdition("e2027", "draft");
    const admin = await superadmin();
    const activate = await app.inject({
      method: "POST",
      url: "/api/editions/e2025/activate",
      headers: idem(admin),
    });
    expect(activate.statusCode).toBe(409);
    const close = await app.inject({
      method: "POST",
      url: "/api/editions/e2027/close",
      headers: idem(admin),
    });
    expect(close.statusCode).toBe(409);
    const missing = await app.inject({
      method: "POST",
      url: "/api/editions/nope/close",
      headers: idem(admin),
    });
    expect(missing.statusCode).toBe(404);
  });

  it("lets the global superadmin write into a closed edition", async () => {
    const app = await getApp();
    await seedCurrentEdition();
    await createEdition("e2025", "closed");
    const admin = await superadmin();
    const res = await app.inject({
      method: "PUT",
      url: "/api/me/notification-preferences",
      headers: { ...idem(admin), "x-edition": "e2025" },
      payload: {},
    });
    expect(res.statusCode).not.toBe(409);
    const scoped = await app.inject({
      method: "POST",
      url: "/api/editions",
      headers: { ...idem(admin), "x-edition": "e2025" },
      payload: { eventKey: "e2029", name: "Next" },
    });
    expect(scoped.statusCode).toBe(201);
  });

  it("adopts the legacy default key through PUT /api/event (cascading every row)", async () => {
    const app = await getApp();
    const userId = await createUser();
    const roleId = await createRole([]);
    await assignRole(userId, roleId);
    await pool.query("INSERT INTO applications (name, template) VALUES ('Apply', '[]'::jsonb)");
    const manager = await createUserWithCapabilities([CAPABILITIES.EVENT_MANAGE]);
    const res = await app.inject({
      method: "PUT",
      url: "/api/event",
      headers: idem(manager),
      payload: { eventKey: "hackudc-2027" },
    });
    expect(res.statusCode).toBe(200);
    const editions = await pool.query("SELECT event_key FROM editions ORDER BY event_key");
    expect(editions.rows.map((row) => row.event_key)).toEqual(["hackudc-2027"]);
    const roles = await pool.query("SELECT DISTINCT event_key FROM user_roles");
    expect(roles.rows.map((row) => row.event_key)).toEqual(["hackudc-2027"]);
    const applications = await pool.query("SELECT event_key FROM applications");
    expect(applications.rows).toEqual([{ event_key: "hackudc-2027" }]);
  });
});

describe("GET /api/me/editions and X-Edition (H8)", () => {
  it("lists the current edition and the published editions the user took part in", async () => {
    const app = await getApp();
    await seedCurrentEdition("e2027");
    await createEdition("e2026", "active");
    await createEdition("e2025", "closed");
    await createEdition("e2028", "draft");
    const userId = await createUser();
    const roleId = await createRole([CAPABILITIES.USERS_READ]);
    await pool.query(
      "INSERT INTO user_roles (user_id, role_id, event_key) VALUES ($1, $2, 'e2026')",
      [userId, roleId],
    );
    await pool.query(
      "UPDATE editions SET status = 'closed', closed_at = now() WHERE event_key = 'e2026'",
    );

    const res = await app.inject({
      method: "GET",
      url: "/api/me/editions",
      headers: asUser(userId),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().current).toBe("e2027");
    expect(
      res
        .json()
        .editions.map((e: { eventKey: string }) => e.eventKey)
        .sort(),
    ).toEqual(["e2026", "e2027"]);

    const admin = await superadmin();
    const all = await app.inject({
      method: "GET",
      url: "/api/me/editions",
      headers: asUser(admin),
    });
    const total = await pool.query("SELECT count(*)::int AS n FROM editions");
    expect(all.json().editions).toHaveLength(total.rows[0].n);
  });

  it("validates the header: format, existence, participation and drafts", async () => {
    const app = await getApp();
    await seedCurrentEdition("e2027");
    await createEdition("e2026", "closed");
    await createEdition("e2028", "draft");
    const userId = await createUser();
    const url = "/api/me/editions";
    const bad = await app.inject({
      method: "GET",
      url,
      headers: { ...asUser(userId), "x-edition": "Bad Key" },
    });
    expect(bad.statusCode).toBe(400);
    const unknown = await app.inject({
      method: "GET",
      url,
      headers: { ...asUser(userId), "x-edition": "e1999" },
    });
    expect(unknown.statusCode).toBe(404);
    const foreign = await app.inject({
      method: "GET",
      url,
      headers: { ...asUser(userId), "x-edition": "e2026" },
    });
    expect(foreign.statusCode).toBe(200);
    const draft = await app.inject({
      method: "GET",
      url,
      headers: { ...asUser(userId), "x-edition": "e2028" },
    });
    expect(draft.statusCode).toBe(403);
    const current = await app.inject({
      method: "GET",
      url,
      headers: { ...asUser(userId), "x-edition": "e2027" },
    });
    expect(current.statusCode).toBe(200);
  });

  it("resolves capabilities from the viewed edition's roles only", async () => {
    const { createAuthorizationContext, getEffectiveCapabilities } = await import(
      "../../src/lib/capabilities.js"
    );
    const { runWithRequestContext } = await import("../../src/runtime/request-context.js");
    await seedCurrentEdition("e2027");
    await createEdition("e2026", "active");
    const userId = await createUser();
    const roleId = await createRole([CAPABILITIES.QUEUE_OPERATE]);
    await pool.query(
      "INSERT INTO user_roles (user_id, role_id, event_key) VALUES ($1, $2, 'e2026')",
      [userId, roleId],
    );
    const current = await getEffectiveCapabilities(createAuthorizationContext(userId));
    expect(current.has(CAPABILITIES.QUEUE_OPERATE)).toBe(false);
    const viewed = await runWithRequestContext({ edition: "e2026" }, () =>
      getEffectiveCapabilities(createAuthorizationContext(userId)),
    );
    expect(viewed.has(CAPABILITIES.QUEUE_OPERATE)).toBe(true);
  });

  it("keeps queue, wallet, certificate, live activity, automation and sponsor FAQ settings per edition (#2079)", async () => {
    const app = await getApp();
    await seedCurrentEdition("e2026");
    const admin = await superadmin();
    const call = async (
      method: "GET" | "PUT" | "POST" | "PATCH",
      url: string,
      payload?: object,
    ) => {
      const res = await app.inject({ method, url, headers: idem(admin), payload });
      expect(res.statusCode, res.body).toBeLessThan(300);
      return res.json();
    };

    await pool.query(
      `UPDATE queue_settings
          SET handoff_buffer_minutes = 12,
              pre_call_notification_eta_minutes = 15,
              called_too_long_threshold_minutes = 20,
              schedule_start_at = '2026-03-01T10:00:00Z',
              schedule_end_at = '2026-03-01T14:00:00Z',
              wish_opens_at = '2026-02-28T10:00:00Z'
        WHERE event_key = 'e2026'`,
    );
    await pool.query(
      `UPDATE wallet_settings SET background_color = '#112233' WHERE event_key = 'e2026'`,
    );
    await pool.query(
      `UPDATE certificate_settings SET min_hours = 8, issuer_name = 'Org 2026' WHERE event_key = 'e2026'`,
    );
    await pool.query(
      `UPDATE live_activity_settings SET max_concurrent = 4, lead_minutes = 25 WHERE event_key = 'e2026'`,
    );
    await pool.query(
      `UPDATE notification_automation_settings
          SET schedule_reminders_enabled = false, schedule_reminder_lead_minutes = 45
        WHERE event_key = 'e2026'`,
    );
    await pool.query(`UPDATE sponsor_faq SET items = $1::jsonb WHERE event_key = 'e2026'`, [
      JSON.stringify([{ kind: "qa", heading: { en: "Q26" }, body: { en: "A26" } }]),
    ]);

    await call("POST", "/api/editions", { eventKey: "e2027", name: "HackUDC 2027" });
    await call("POST", "/api/editions/e2027/activate");

    // Non-date operational rules are copied; judging dates, wallet overrides and FAQ start fresh.
    const queue27 = await call("GET", "/api/queue/settings");
    expect(queue27).toMatchObject({
      handoff_buffer_minutes: 12,
      pre_call_notification_eta_minutes: 15,
      called_too_long_threshold_minutes: 20,
      schedule_start_at: null,
      schedule_end_at: null,
      wish_opens_at: null,
    });
    expect(await call("GET", "/api/event/wallet")).not.toMatchObject({
      backgroundColor: "#112233",
    });
    const cert27 = (
      await pool.query(
        "SELECT min_hours, issuer_name FROM certificate_settings WHERE event_key = 'e2027'",
      )
    ).rows[0];
    expect(Number(cert27.min_hours)).toBe(8);
    expect(cert27.issuer_name).toBe("Org 2026");
    const la27 = (
      await pool.query(
        "SELECT max_concurrent, lead_minutes FROM live_activity_settings WHERE event_key = 'e2027'",
      )
    ).rows[0];
    expect(la27).toEqual({ max_concurrent: 4, lead_minutes: 25 });
    const auto27 = (
      await pool.query(
        `SELECT schedule_reminders_enabled, schedule_reminder_lead_minutes
           FROM notification_automation_settings WHERE event_key = 'e2027'`,
      )
    ).rows[0];
    expect(auto27).toEqual({
      schedule_reminders_enabled: false,
      schedule_reminder_lead_minutes: 45,
    });
    expect(
      (await pool.query("SELECT items FROM sponsor_faq WHERE event_key = 'e2027'")).rows[0].items,
    ).toEqual([]);

    // Rolling-deploy compatibility: id = 1 always points at the current edition, including ON CONFLICT (id).
    await pool.query(
      `INSERT INTO sponsor_faq (id, items) VALUES (1, $1::jsonb)
       ON CONFLICT (id) DO UPDATE SET items = EXCLUDED.items`,
      [JSON.stringify([{ kind: "qa", heading: { en: "Q27" }, body: { en: "A27" } }])],
    );
    await pool.query(
      `UPDATE queue_settings SET schedule_start_at = '2027-03-01T10:00:00Z' WHERE id = 1`,
    );
    await pool.query(`UPDATE wallet_settings SET background_color = '#445566' WHERE id = 1`);

    // Switching back restores 2026's exact values without disturbing 2027's.
    await call("POST", "/api/editions/e2026/activate");
    const queue26 = await call("GET", "/api/queue/settings");
    expect(queue26.schedule_start_at).toBe("2026-03-01T10:00:00.000Z");
    expect((await call("GET", "/api/event/wallet")).backgroundColor).toBe("#112233");
    expect(
      (await pool.query("SELECT items FROM sponsor_faq WHERE id = 1")).rows[0].items[0].heading.en,
    ).toBe("Q26");
    expect(
      (
        await pool.query("SELECT schedule_start_at FROM queue_settings WHERE event_key = 'e2027'")
      ).rows[0].schedule_start_at.toISOString(),
    ).toBe("2027-03-01T10:00:00.000Z");
    expect(
      (await pool.query("SELECT background_color FROM wallet_settings WHERE event_key = 'e2027'"))
        .rows[0].background_color,
    ).toBe("#445566");
  });

  it("deletes only non-current unused editions and cascades their default settings rows (#2079)", async () => {
    const app = await getApp();
    // truncateAll() starts with an unused `default` edition; once e2026 is current, `default`
    // stays behind as an unused active edition (matching the stray-default case from #2079).
    await seedCurrentEdition("e2026");
    const admin = await superadmin();
    await createEdition("e2025", "active");
    await pool.query("INSERT INTO enterprises (name, event_key) VALUES ('UsedCo', 'e2025')");
    await pool.query(
      "UPDATE editions SET status = 'closed', closed_at = now() WHERE event_key = 'e2025'",
    );

    const list = await app.inject({ method: "GET", url: "/api/editions", headers: asUser(admin) });
    expect(list.statusCode).toBe(200);
    const byKey = new Map(
      (list.json().items as { eventKey: string; deletable: boolean }[]).map((e) => [
        e.eventKey,
        e.deletable,
      ]),
    );
    expect(byKey.get("e2026")).toBe(false);
    expect(byKey.get("e2025")).toBe(false);
    expect(byKey.get("default")).toBe(true);

    const current = await app.inject({
      method: "DELETE",
      url: "/api/editions/e2026",
      headers: idem(admin),
    });
    expect(current.statusCode).toBe(409);

    const used = await app.inject({
      method: "DELETE",
      url: "/api/editions/e2025",
      headers: idem(admin),
    });
    expect(used.statusCode).toBe(409);

    await pool.query(
      "INSERT INTO user_role_removals (user_id, role_id, event_key) VALUES ($1, $2, 'default')",
      [admin, await createRole([])],
    );
    const headers = idem(admin);
    const remove = () => app.inject({ method: "DELETE", url: "/api/editions/default", headers });
    const unused = await remove();
    expect(unused.statusCode).toBe(200);
    expect(unused.json()).toEqual({ deleted: true, eventKey: "default" });
    const replay = await remove();
    expect([replay.statusCode, replay.json()]).toEqual([200, unused.json()]);
    expect(
      (await pool.query("SELECT 1 FROM user_role_removals WHERE event_key = 'default'")).rowCount,
    ).toBe(0);

    expect((await pool.query("SELECT 1 FROM editions WHERE event_key = 'default'")).rowCount).toBe(
      0,
    );
    expect(
      (await pool.query("SELECT 1 FROM queue_settings WHERE event_key = 'default'")).rowCount,
    ).toBe(0);
    expect(
      (
        await pool.query(
          "SELECT action FROM audit_log WHERE entity_type = 'edition' AND entity_id = 'default'",
        )
      ).rows.map((r) => r.action),
    ).toEqual(["deleted"]);
  });

  it("renders a past edition's Apple pass with that edition's wallet settings too (H28, #2079)", async () => {
    await seedCurrentEdition("e2026");
    await pool.query(
      "UPDATE wallet_settings SET background_color = '#123456' WHERE event_key = 'e2026'",
    );
    const { rows } = await pool.query(
      `INSERT INTO wallet_passes (user_id, purpose, platform, serial_number, authentication_token, status)
       VALUES ($1, 'ticket', 'apple', 'past-wallet', 'token-wallet', 'voided') RETURNING *`,
      [await createUser()],
    );
    await makeCurrentEdition("e2027", "Another event");
    await pool.query(
      "UPDATE wallet_settings SET background_color = '#abcdef' WHERE event_key = 'e2027'",
    );
    const { passPayload } = await import("../../src/modules/wallet/wallet-apple-payload.js");
    const payload = (await passPayload(rows[0])) as unknown as { backgroundColor: string };
    expect(payload.backgroundColor).toBe("rgb(18,52,86)");
  });
});
