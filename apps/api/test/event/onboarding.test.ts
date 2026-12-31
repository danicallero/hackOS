import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { attendanceKind } from "../../src/modules/access/attendance.js";
import { createApplication, createResponse, sampleTemplate } from "../applications/fixtures.js";
import {
  assignRole,
  asUser,
  createRole,
  createUser,
  createUserWithCapabilities,
  grantAttendeeRole,
  makeCurrentEdition,
  useTestApp,
} from "../helpers.js";

const getApp = useTestApp();

async function attendee() {
  return createUserWithCapabilities([]);
}

describe("HackUDC 2027 onboarding", () => {
  it("offers the helper step by effective capability without attendance classification", async () => {
    const app = await getApp();
    const userId = await createUser();
    const roleId = await createRole(["helpdesk:offer"], { eventAccess: false });
    await assignRole(userId, roleId);
    expect(await attendanceKind(pool, userId)).toBeNull();
    const response = await app.inject({
      method: "GET",
      url: "/api/me/onboarding",
      headers: asUser(userId),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().steps.map((step: { step: string }) => step.step)).toEqual([
      "mentor_profile",
    ]);
  });

  it("names the companies a sponsor representative comes with, and none for others (H73)", async () => {
    const app = await getApp();
    const rep = await attendee();
    const other = await createUser();
    const names = ["Zeta Labs", "Alfa Systems"];
    for (const name of names) {
      await pool.query(
        `WITH created AS (INSERT INTO enterprises (name) VALUES ($1) RETURNING id)
         INSERT INTO sponsors (enterprise_id, user_id) SELECT id, $2 FROM created`,
        [name, rep],
      );
    }
    const read = async (userId: number) =>
      (
        await app.inject({ method: "GET", url: "/api/me/onboarding", headers: asUser(userId) })
      ).json().companies;
    expect((await read(rep)).map((company: { name: string }) => company.name)).toEqual([
      "Alfa Systems",
      "Zeta Labs",
    ]);
    expect(await read(other)).toEqual([]);
  });

  it("never asks again after somebody says they are not a technical profile (H61)", async () => {
    const app = await getApp();
    const userId = await createUser();
    await assignRole(userId, await createRole(["helpdesk:offer"], { eventAccess: false }));
    const declined = await app.inject({
      method: "PUT",
      url: "/api/me/onboarding/mentor_profile",
      headers: asUser(userId),
      payload: { action: "decline" },
    });
    expect(declined.statusCode, declined.body).toBe(200);
    await pool.query(
      "INSERT INTO editions (event_key, name) VALUES ('earlier', 'Earlier') ON CONFLICT DO NOTHING",
    );
    await pool.query("UPDATE onboarding_step_states SET event_key='earlier' WHERE user_id=$1", [
      userId,
    ]);
    const later = await app.inject({
      method: "GET",
      url: "/api/me/onboarding",
      headers: asUser(userId),
    });
    expect(later.json().steps).toEqual([]);
  });

  it("lets an accepted mentor turn mentoring down (H61)", async () => {
    const app = await getApp();
    const userId = await attendee();
    await grantAttendeeRole(userId, "mentor");
    await assignRole(userId, await createRole(["helpdesk:offer"], { eventAccess: false }));
    const mentorStep = async () =>
      (await app.inject({ method: "GET", url: "/api/me/onboarding", headers: asUser(userId) }))
        .json()
        .steps.find((s: { step: string }) => s.step === "mentor_profile");
    const decide = (action: string, deferUntil?: string) =>
      app.inject({
        method: "PUT",
        url: "/api/me/onboarding/mentor_profile",
        headers: asUser(userId),
        payload: { action, ...(deferUntil ? { deferUntil } : {}) },
      });

    expect((await mentorStep()).actions).toEqual(["complete", "defer", "skip", "decline"]);
    // Settings saved while organizers could still forbid it have no say any more.
    await pool.query(
      `UPDATE editions SET onboarding_config = '{"mentor_profile":{"optOutKinds":[]}}' WHERE is_current`,
    );
    expect(
      (await decide("defer", new Date(Date.now() + 86_400_000).toISOString())).statusCode,
    ).toBe(200);
    expect((await decide("decline")).statusCode).toBe(200);
    expect((await mentorStep()).status).toBe("declined");

    // Said in an earlier edition: being accepted as a mentor since then is the newer answer.
    await pool.query(
      "INSERT INTO editions (event_key, name) VALUES ('earlier', 'Earlier') ON CONFLICT DO NOTHING",
    );
    await pool.query("UPDATE onboarding_step_states SET event_key='earlier' WHERE user_id=$1", [
      userId,
    ]);
    expect((await mentorStep()).status).toBe("pending");
    await grantAttendeeRole(userId, "participant");
    expect(await mentorStep()).toBeUndefined();
  });

  it("resolves current-edition steps and reasks after a config revision", async () => {
    const app = await getApp();
    const userId = await attendee();
    const before = await app.inject({
      method: "GET",
      url: "/api/me/onboarding",
      headers: asUser(userId),
    });
    expect(before.statusCode).toBe(200);
    expect(before.json().steps.find((s: { step: string }) => s.step === "welcome")?.status).toBe(
      "pending",
    );
    const decided = await app.inject({
      method: "PUT",
      url: "/api/me/onboarding/welcome",
      headers: asUser(userId),
      payload: { action: "skip" },
    });
    expect(decided.statusCode).toBe(200);
    const manager = await createUserWithCapabilities(["event:manage"]);
    const changed = await app.inject({
      method: "PUT",
      url: "/api/event/onboarding",
      headers: asUser(manager),
      payload: {
        welcome: {
          enabled: true,
          required: false,
          kinds: ["participant", "mentor", "sponsor", "staff"],
          reaskOnChange: false,
        },
      },
    });
    expect(changed.statusCode).toBe(200);
    expect(changed.json().revision).toBe(2);
    const after = await app.inject({
      method: "GET",
      url: "/api/me/onboarding",
      headers: asUser(userId),
    });
    expect(after.json().steps.find((s: { step: string }) => s.step === "welcome")?.status).toBe(
      "pending",
    );
  });

  it("serves the organizer's welcome message to attendees, null when none is set", async () => {
    const app = await getApp();
    const userId = await attendee();
    const read = async () =>
      (
        await app.inject({ method: "GET", url: "/api/me/onboarding", headers: asUser(userId) })
      ).json().welcomeMessage;
    expect(await read()).toBeNull();
    const manager = await createUserWithCapabilities(["event:manage"]);
    const saved = await app.inject({
      method: "PUT",
      url: "/api/event/onboarding",
      headers: asUser(manager),
      payload: {
        welcome: {
          enabled: true,
          required: false,
          kinds: ["participant", "mentor", "sponsor", "staff"],
          reaskOnChange: false,
          message: { es: "Hola", gl: "Ola", en: "Hello" },
        },
      },
    });
    expect(saved.statusCode).toBe(200);
    expect(await read()).toEqual({ es: "Hola", gl: "Ola", en: "Hello" });
  });

  it("lists the RSVP step while any answer can still change, done once all are given", async () => {
    const app = await getApp();
    const userId = await attendee();
    await grantAttendeeRole(userId, "participant");
    await pool.query("UPDATE users SET dietary_confirmed_at=now() WHERE id=$1", [userId]);
    const start = new Date(Date.now() + 72 * 3600_000);
    const { rows: schedule } = await pool.query(
      "INSERT INTO schedule (title,starts_at,ends_at,visibility,audiences) VALUES ('Workshop',$1,$2,'shown','{}') RETURNING id",
      [start, new Date(start.getTime() + 3600_000)],
    );
    const { rows: activity } = await pool.query(
      "INSERT INTO activities (name,category,schedule_id) VALUES ('Workshop','activity',$1) RETURNING id",
      [schedule[0].id],
    );
    await pool.query(
      "INSERT INTO activity_rsvp_settings (activity_id,event_key,enabled,kinds) VALUES ($1,'default',false,ARRAY['staff'])",
      [activity[0].id],
    );
    const get = () =>
      app.inject({ method: "GET", url: "/api/me/onboarding", headers: asUser(userId) });
    const rsvpStep = (body: { steps: { step: string; status: string }[] }) =>
      body.steps.find((step) => step.step === "rsvp");
    const firstResponse = await get();
    expect(firstResponse.statusCode, firstResponse.body).toBe(200);
    expect(
      firstResponse.json().steps.find((step: { step: string }) => step.step === "dietary")?.status,
    ).toBe("completed");
    expect(rsvpStep(firstResponse.json())).toBeUndefined();

    await pool.query(
      "UPDATE activity_rsvp_settings SET enabled=true,kinds=ARRAY['participant'] WHERE activity_id=$1",
      [activity[0].id],
    );
    expect(rsvpStep((await get()).json())?.status).toBe("pending");

    await pool.query(
      "INSERT INTO activity_rsvps (user_id,activity_id,event_key,attending) VALUES ($1,$2,'default',NULL)",
      [userId, activity[0].id],
    );
    expect(rsvpStep((await get()).json())).toMatchObject({ status: "completed", decided: false });
    const me = await app.inject({ method: "GET", url: "/api/me", headers: asUser(userId) });
    expect(me.json().pendingRsvps).toBe(false);

    await pool.query(
      "UPDATE activity_rsvp_settings SET closes_at=now()-interval '1 hour' WHERE activity_id=$1",
      [activity[0].id],
    );
    expect(rsvpStep((await get()).json())).toBeUndefined();
  });

  it("serializes competing decisions and replays one idempotency key once", async () => {
    const app = await getApp();
    const userId = await attendee();
    const headers = { ...asUser(userId), "idempotency-key": "onboarding-decision-1" };
    const request = () =>
      app.inject({
        method: "PUT",
        url: "/api/me/onboarding/welcome",
        headers,
        payload: { action: "skip" },
      });
    const first = await request();
    const replay = await request();
    expect(first.statusCode).toBe(200);
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toEqual(first.json());
    const competing = await attendee();
    const one = app.inject({
      method: "PUT",
      url: "/api/me/onboarding/welcome",
      headers: { ...asUser(competing), "idempotency-key": "one" },
      payload: { action: "skip" },
    });
    const two = app.inject({
      method: "PUT",
      url: "/api/me/onboarding/welcome",
      headers: { ...asUser(competing), "idempotency-key": "two" },
      payload: { action: "skip" },
    });
    const responses = await Promise.all([one, two]);
    expect(responses.map((r) => r.statusCode).sort()).toEqual([200, 409]);
  });

  it("lets a step put off with Later be answered or put off again, but not a decided one", async () => {
    const app = await getApp();
    const userId = await attendee();
    const put = (payload: Record<string, unknown>) =>
      app.inject({
        method: "PUT",
        url: "/api/me/onboarding/welcome",
        headers: asUser(userId),
        payload,
      });
    const later = () => ({
      action: "defer",
      deferUntil: new Date(Date.now() + 3_600_000).toISOString(),
    });
    expect((await put(later())).statusCode).toBe(200);
    expect((await put(later())).statusCode).toBe(200);
    expect((await put({ action: "skip" })).statusCode).toBe(200);
    expect((await put(later())).statusCode).toBe(409);
  });

  it("records a deferral without a date and keeps it put off, replaying a repeated request", async () => {
    const app = await getApp();
    const userId = await attendee();
    const later = () =>
      app.inject({
        method: "PUT",
        url: "/api/me/onboarding/dietary",
        headers: { ...asUser(userId), "idempotency-key": "later" },
        payload: { action: "defer" },
      });
    const first = await later();
    expect(first.statusCode, first.body).toBe(200);
    const replay = await later();
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toEqual(first.json());
    const read = await app.inject({
      method: "GET",
      url: "/api/me/onboarding",
      headers: asUser(userId),
    });
    expect(read.json().steps).toContainEqual(
      expect.objectContaining({ step: "dietary", status: "deferred", deferredUntil: null }),
    );
  });

  it("still honours the date released app versions send", async () => {
    const app = await getApp();
    const userId = await attendee();
    const deferUntil = new Date(Date.now() + 3_600_000).toISOString();
    const dietary = async () =>
      (await app.inject({ method: "GET", url: "/api/me/onboarding", headers: asUser(userId) }))
        .json()
        .steps.find((s: { step: string }) => s.step === "dietary");
    const response = await app.inject({
      method: "PUT",
      url: "/api/me/onboarding/dietary",
      headers: asUser(userId),
      payload: { action: "defer", deferUntil },
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(await dietary()).toMatchObject({ status: "deferred", deferredUntil: deferUntil });
    await pool.query(
      "UPDATE onboarding_step_states SET deferred_until=now() - interval '1 minute' WHERE user_id=$1",
      [userId],
    );
    expect(await dietary()).toMatchObject({ status: "pending" });
  });

  it("reads a step put off as done once its task is done elsewhere, and records the answer", async () => {
    const app = await getApp();
    const userId = await attendee();
    const decide = (payload: Record<string, unknown>) =>
      app.inject({
        method: "PUT",
        url: "/api/me/onboarding/dietary",
        headers: asUser(userId),
        payload,
      });
    const dietary = async () =>
      (await app.inject({ method: "GET", url: "/api/me/onboarding", headers: asUser(userId) }))
        .json()
        .steps.find((s: { step: string }) => s.step === "dietary");
    const deferUntil = new Date(Date.now() + 3_600_000).toISOString();
    expect((await decide({ action: "defer", deferUntil })).statusCode).toBe(200);
    expect(await dietary()).toMatchObject({ status: "deferred", decided: true });
    await pool.query("UPDATE users SET dietary_confirmed_at=now() WHERE id=$1", [userId]);
    expect(await dietary()).toMatchObject({
      status: "completed",
      deferredUntil: null,
      actions: [],
    });
    expect((await decide({ action: "complete" })).statusCode).toBe(200);
    expect((await decide({ action: "complete" })).statusCode).toBe(409);
  });

  it("does not ask for dietary data that acceptance already locked (H7)", async () => {
    const app = await getApp();
    const userId = await attendee();
    const applicationId = await createApplication();
    await createResponse(userId, applicationId, { status: "confirmed" });
    await pool.query(
      "UPDATE users SET dietary_data_state='present', dietary_confirmed_at=NULL WHERE id=$1",
      [userId],
    );
    const read = await app.inject({
      method: "GET",
      url: "/api/me/onboarding",
      headers: asUser(userId),
    });
    expect(read.json().steps.find((s: { step: string }) => s.step === "dietary")).toMatchObject({
      status: "completed",
      decided: false,
    });
    const confirmed = await app.inject({
      method: "PUT",
      url: "/api/me/onboarding/dietary",
      headers: asUser(userId),
      payload: { action: "complete" },
    });
    expect(confirmed.statusCode, confirmed.body).toBe(200);
  });

  it("lets somebody who turned a step down do it later, only once its task is done", async () => {
    const app = await getApp();
    const userId = await attendee();
    const decide = (action: string) =>
      app.inject({
        method: "PUT",
        url: "/api/me/onboarding/networking",
        headers: asUser(userId),
        payload: { action },
      });
    expect((await decide("decline")).statusCode).toBe(200);
    expect((await decide("complete")).statusCode).toBe(400);
    await pool.query(
      `INSERT INTO user_public_profiles (user_id,directory_visible,consented_at) VALUES ($1,true,now())
       ON CONFLICT (user_id) DO UPDATE SET directory_visible=true, consented_at=now()`,
      [userId],
    );
    expect((await decide("complete")).statusCode).toBe(200);
  });

  it("audits a person's own step decisions only when declining withdraws directory consent (H53)", async () => {
    const app = await getApp();
    const userId = await attendee();
    const put = (step: string, action: string) =>
      app.inject({
        method: "PUT",
        url: `/api/me/onboarding/${step}`,
        headers: asUser(userId),
        payload: { action },
      });
    expect((await put("welcome", "skip")).statusCode).toBe(200);
    await pool.query(
      `INSERT INTO user_public_profiles (user_id,directory_visible,consented_at) VALUES ($1,true,now())
       ON CONFLICT (user_id) DO UPDATE SET directory_visible=true, consented_at=now()`,
      [userId],
    );
    expect((await put("networking", "decline")).statusCode).toBe(200);
    const { rows } = await pool.query(
      "SELECT entity_type, action, actor_id, subject_user_id, before, after FROM audit_log",
    );
    expect(rows).toEqual([
      {
        entity_type: "user_public_profile",
        action: "public_profile.updated",
        actor_id: userId,
        subject_user_id: userId,
        before: { directoryVisible: true },
        after: { directoryVisible: false, changedFields: ["directoryVisible"] },
      },
    ]);
  });

  it("keeps participant precedence in the adopted edition and records a repeated role grant in a new edition", async () => {
    const app = await getApp();
    const participant = await attendee();
    await grantAttendeeRole(participant, "participant");
    expect(await attendanceKind(pool, participant)).toBe("participant");
    const manager = await createUserWithCapabilities(["event:manage"]);
    const adopt = await app.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(manager),
      payload: { eventKey: "hackudc-2027" },
    });
    expect(adopt.statusCode).toBe(200);
    expect(await attendanceKind(pool, participant)).toBe("participant");
    const next = await app.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(manager),
      payload: { eventKey: "hackudc-2028" },
    });
    expect(next.statusCode).toBe(200);
    expect(await attendanceKind(pool, participant)).toBeNull();
    await grantAttendeeRole(participant, "participant");
    expect(await attendanceKind(pool, participant)).toBe("participant");
    const { rows } = await pool.query(
      "SELECT DISTINCT event_key FROM user_roles WHERE user_id=$1 ORDER BY event_key",
      [participant],
    );
    expect(rows.map((row) => row.event_key)).toEqual(["hackudc-2027", "hackudc-2028"]);
  });

  it("creates forms with the current edition and explicit attendance kind", async () => {
    const app = await getApp();
    await makeCurrentEdition("hackudc-2027");
    const manager = await createUserWithCapabilities(["applications:manage"]);
    const created = await app.inject({
      method: "POST",
      url: "/api/applications",
      headers: asUser(manager),
      payload: { name: "Mentor form", template: sampleTemplate(), attendance_kind: "mentor" },
    });
    expect(created.statusCode).toBe(201);
    const { rows } = await pool.query(
      "SELECT event_key,attendance_kind FROM applications WHERE id=$1",
      [created.json().id],
    );
    expect(rows[0]).toEqual({ event_key: "hackudc-2027", attendance_kind: "mentor" });
    const changed = await app.inject({
      method: "PATCH",
      url: `/api/applications/${created.json().id}`,
      headers: asUser(manager),
      payload: { attendance_kind: "staff" },
    });
    expect(changed.statusCode).toBe(200);
    expect(changed.json().attendance_kind).toBe("staff");
    const applicant = await createUser();
    await createResponse(applicant, created.json().id, { status: "confirmed" });
    const locked = await app.inject({
      method: "PATCH",
      url: `/api/applications/${created.json().id}`,
      headers: asUser(manager),
      payload: { attendance_kind: "participant" },
    });
    expect(locked.statusCode).toBe(409);
  });

  it("classifies participant evidence ahead of mentor and sponsor, and unknown users fail closed", async () => {
    const unknown = await createUserWithCapabilities([]);
    const sponsor = await createUserWithCapabilities([]);
    const { rows: enterprise } = await pool.query(
      "INSERT INTO enterprises (name) VALUES ('Onboarding test') RETURNING id",
    );
    await pool.query("INSERT INTO sponsors (enterprise_id,user_id) VALUES ($1,$2)", [
      enterprise[0].id,
      sponsor,
    ]);
    expect(await attendanceKind(pool, sponsor)).toBe("sponsor");
    await grantAttendeeRole(sponsor, "mentor");
    expect(await attendanceKind(pool, sponsor)).toBe("mentor");
    await grantAttendeeRole(sponsor, "participant");
    expect(await attendanceKind(pool, sponsor)).toBe("participant");
    await pool.query("DELETE FROM user_roles WHERE user_id=$1", [unknown]);
    expect(await attendanceKind(pool, unknown)).toBeNull();
  });

  it("ignores a declined registration when classifying attendance", async () => {
    const userId = await createUserWithCapabilities([]);
    const applicationId = await createApplication();
    const responseId = await createResponse(userId, applicationId, { status: "confirmed" });
    await pool.query("UPDATE application_responses SET confirmed_at = now() WHERE id = $1", [
      responseId,
    ]);
    const role = await createRole([]);
    await assignRole(userId, role);
    expect(await attendanceKind(pool, userId)).toBe("participant");
    await pool.query("UPDATE application_responses SET status = 'declined' WHERE id = $1", [
      responseId,
    ]);
    expect(await attendanceKind(pool, userId)).toBe("staff");
  });

  it.each([
    { seedKey: "mentor", kind: "mentor" },
    { seedKey: "volunteer", kind: "staff" },
    { seedKey: "participant", kind: "participant" },
    { seedKey: undefined, kind: "participant" },
  ] as const)("classifies who confirmed by the role the form gave, $seedKey, not by the form's own kind (H8, H11)", async ({
    seedKey,
    kind,
  }) => {
    const app = await getApp();
    const userId = await createUser();
    const applicationId = await createApplication({ type: "none" });
    const roleId = await createRole([], { seedKey });
    await pool.query(
      "INSERT INTO application_grants_roles (application_id, role_id) VALUES ($1, $2)",
      [applicationId, roleId],
    );
    const responseId = await createResponse(userId, applicationId, {
      status: "accepted",
      decision_sent_at: new Date().toISOString(),
    });
    await pool.query(
      `WITH link AS (
         INSERT INTO email_verification_tokens (token, type, email, user_id, expires_at)
         VALUES ('role-given', 'spot_confirmation', 'x@test.local', $1, now() + interval '1 hour')
         RETURNING id)
       UPDATE application_responses SET confirmation_token_id = link.id FROM link
        WHERE application_responses.id = $2`,
      [userId, responseId],
    );
    const confirmed = await app.inject({
      method: "POST",
      url: `/api/me/responses/${responseId}/confirm`,
      headers: asUser(userId),
    });
    expect(confirmed.statusCode, confirmed.body).toBe(200);
    const { rows } = await pool.query("SELECT attendance_kind FROM applications WHERE id = $1", [
      applicationId,
    ]);
    expect(rows[0].attendance_kind).toBe("participant");
    expect(await attendanceKind(pool, userId)).toBe(kind);
  });

  it("keeps somebody who takes part and also mentors as a participant (H8)", async () => {
    const userId = await createUser();
    await grantAttendeeRole(userId, "mentor");
    await grantAttendeeRole(userId, "participant");
    expect(await attendanceKind(pool, userId)).toBe("participant");
  });

  it("withdraws networking visibility on decline and never makes consent required", async () => {
    const app = await getApp();
    const userId = await attendee();
    await pool.query(
      "INSERT INTO user_public_profiles (user_id,directory_visible,consented_at) VALUES ($1,true,now())",
      [userId],
    );
    const completed = await app.inject({
      method: "PUT",
      url: "/api/me/onboarding/networking",
      headers: asUser(userId),
      payload: { action: "complete" },
    });
    expect(completed.statusCode, completed.body).toBe(200);
    const response = await app.inject({
      method: "PUT",
      url: "/api/me/onboarding/networking",
      headers: asUser(userId),
      payload: { action: "decline" },
    });
    expect(response.statusCode).toBe(200);
    const { rows } = await pool.query(
      "SELECT directory_visible,consented_at FROM user_public_profiles WHERE user_id=$1",
      [userId],
    );
    expect(rows[0]).toMatchObject({ directory_visible: false, consented_at: null });
    const manager = await createUserWithCapabilities(["event:manage"]);
    const invalid = await app.inject({
      method: "PUT",
      url: "/api/event/onboarding",
      headers: asUser(manager),
      payload: {
        networking: { enabled: true, required: true, kinds: ["staff"], reaskOnChange: false },
      },
    });
    expect(invalid.statusCode).toBe(400);
  });
});
