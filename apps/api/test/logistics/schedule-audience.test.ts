import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import {
  assignRole,
  asUser,
  createRole,
  createUser,
  createUserWithCapabilities,
  grantAttendeeRole,
  useTestApp,
} from "../helpers.js";

/**
 * H59: audience scoping — staff always sees everything (never stored);
 * `participant` is universal, while `sponsor`/`mentor` are additional stored
 * toggles; empty means staff-only. Plus the responsible-person ("owner") join
 * table and the staff-only `notes` field.
 */

const getApp = useTestApp();

async function createItem(opts: {
  title: string;
  audiences: string[];
  notes?: string | null;
  contactNote?: string | null;
  visibility?: "shown" | "hidden";
}): Promise<number> {
  const { rows } = await pool.query(
    `INSERT INTO schedule (title, starts_at, ends_at, visibility, audiences, notes, contact_note)
     VALUES ($1, now() + interval '1 day', now() + interval '1 day 1 hour', $5, $2, $3, $4)
     RETURNING id`,
    [
      opts.title,
      opts.audiences,
      opts.notes ?? null,
      opts.contactNote ?? null,
      // A staff-only item is always stored hidden — schedule_visibility_requires_audience
      // rejects anything else, so the default follows the audiences.
      opts.visibility ?? (opts.audiences.length > 0 ? "shown" : "hidden"),
    ],
  );
  return rows[0].id;
}

async function makeAttendee(role: "participant" | "mentor"): Promise<number> {
  const userId = await createUser();
  await grantAttendeeRole(userId, role);
  return userId;
}

describe("audience-aware schedule feed (H59)", () => {
  it("anonymous callers are treated as participant", async () => {
    const a = await getApp();
    await createItem({ title: "Opening ceremony", audiences: ["participant"] });
    await createItem({ title: "Staff-only prep", audiences: [] });
    await createItem({ title: "Sponsor reception", audiences: ["sponsor"] });
    await createItem({ title: "Mentor briefing", audiences: ["mentor"] });

    const res = await a.inject({ method: "GET", url: "/api/public/activities" });
    const items = res.json().items;
    expect(items.map((i: { title: string }) => i.title)).toEqual(["Opening ceremony"]);
    expect(items[0].audiences).toEqual(["participant"]);
  });

  it("a schedule:read holder sees the full run-of-show — every live item regardless of audience — each with notes and owners", async () => {
    const a = await getApp();
    const staffUser = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_READ]);
    const participantId = await createItem({
      title: "Opening ceremony",
      audiences: ["participant"],
    });
    const staffOnlyId = await createItem({
      title: "Staff-only prep",
      audiences: [],
      notes: "Set up chairs",
      contactNote: "Ask at the info desk",
    });
    const sponsorId = await createItem({ title: "Sponsor reception", audiences: ["sponsor"] });
    const mentorId = await createItem({ title: "Mentor briefing", audiences: ["mentor"] });

    const res = await a.inject({
      method: "GET",
      url: "/api/public/activities",
      headers: asUser(staffUser),
    });
    const items = res.json().items;
    expect(items.map((i: { id: number }) => i.id).sort()).toEqual(
      [participantId, staffOnlyId, sponsorId, mentorId].sort(),
    );

    for (const id of [participantId, staffOnlyId, sponsorId, mentorId]) {
      const item = items.find((i: { id: number }) => i.id === id);
      expect(item.notes).toBeDefined();
      expect(item.owners).toBeDefined();
    }
    const staffOnlyItem = items.find((i: { id: number }) => i.id === staffOnlyId);
    expect(staffOnlyItem.notes).toBe("Set up chairs");
    expect(staffOnlyItem.contactNote).toBe("Ask at the info desk");
  });

  it("staff sees draft/hidden items too, with their own visibility field, while participants and sponsor reps never do", async () => {
    const a = await getApp();
    const staffUser = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_READ]);
    const draftId = await createItem({
      title: "Load-in prep",
      audiences: ["participant"],
      visibility: "hidden",
    });
    const liveId = await createItem({ title: "Opening ceremony", audiences: ["participant"] });

    const staffRes = await a.inject({
      method: "GET",
      url: "/api/public/activities",
      headers: asUser(staffUser),
    });
    const staffItems = staffRes.json().items;
    expect(staffItems.map((i: { id: number }) => i.id).sort()).toEqual([draftId, liveId].sort());
    expect(staffItems.find((i: { id: number }) => i.id === draftId).visibility).toBe("hidden");
    expect(staffItems.find((i: { id: number }) => i.id === liveId).visibility).toBe("shown");

    const anonRes = await a.inject({ method: "GET", url: "/api/public/activities" });
    const anonItems = anonRes.json().items;
    expect(anonItems.map((i: { id: number }) => i.id)).toEqual([liveId]);
    expect(anonItems[0].visibility).toBeUndefined();
  });

  it("a sponsor rep sees the entire public schedule plus their sponsor-tagged items, with the contact note but never the staff-only overseers or notes", async () => {
    const a = await getApp();
    const { rows } = await pool.query(
      `INSERT INTO enterprises (name, visibility) VALUES ('Acme', 'hidden') RETURNING id`,
    );
    const rep = await createUser();
    await pool.query(`INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)`, [
      rows[0].id,
      rep,
    ]);
    const sponsorId = await createItem({
      title: "Sponsor reception",
      audiences: ["sponsor"],
      notes: "Print badges",
      contactNote: "Ask for Jamie",
    });
    const participantId = await createItem({
      title: "Opening ceremony",
      audiences: ["participant"],
    });
    await createItem({ title: "Mentor briefing", audiences: ["mentor"] });

    const res = await a.inject({
      method: "GET",
      url: "/api/public/activities",
      headers: asUser(rep),
    });
    const items = res.json().items;
    expect(items.map((i: { id: number }) => i.id).sort()).toEqual(
      [sponsorId, participantId].sort(),
    );
    const sponsorItem = items.find((i: { id: number }) => i.id === sponsorId);
    expect(sponsorItem.contactNote).toBe("Ask for Jamie");
    expect(sponsorItem.notes).toBeUndefined();
    expect(sponsorItem.owners).toBeUndefined();
    const participantItem = items.find((i: { id: number }) => i.id === participantId);
    expect(participantItem.owners).toBeUndefined();
    expect(participantItem.contactNote).toBeUndefined();
  });

  it("a confirmed mentor sees participant-tagged items as well as mentor items", async () => {
    const a = await getApp();
    const mentor = await makeAttendee("mentor");
    const mentorId = await createItem({ title: "Mentor briefing", audiences: ["mentor"] });
    const participantId = await createItem({
      title: "Opening ceremony",
      audiences: ["participant"],
    });
    await createItem({ title: "Sponsor reception", audiences: ["sponsor"] });

    const res = await a.inject({
      method: "GET",
      url: "/api/public/activities",
      headers: asUser(mentor),
    });
    expect(
      res
        .json()
        .items.map((i: { id: number }) => i.id)
        .sort(),
    ).toEqual([mentorId, participantId].sort());
  });

  it("an authenticated user without a role or capability still sees participant items", async () => {
    const a = await getApp();
    const viewer = await createUser();
    const participantId = await createItem({
      title: "Opening ceremony",
      audiences: ["participant"],
    });
    await createItem({ title: "Mentor briefing", audiences: ["mentor"] });

    const res = await a.inject({
      method: "GET",
      url: "/api/public/activities",
      headers: asUser(viewer),
    });
    expect(res.json().items.map((i: { id: number }) => i.id)).toEqual([participantId]);
  });

  it("only exposes audience tags that apply to the caller", async () => {
    const a = await getApp();
    const participant = await makeAttendee("participant");
    const mentor = await makeAttendee("mentor");
    const mixedId = await createItem({
      title: "Shared workshop",
      audiences: ["participant", "mentor"],
    });

    const participantRes = await a.inject({
      method: "GET",
      url: "/api/public/activities",
      headers: asUser(participant),
    });
    expect(
      participantRes.json().items.find((i: { id: number }) => i.id === mixedId).audiences,
    ).toEqual(["participant"]);

    const mentorRes = await a.inject({
      method: "GET",
      url: "/api/public/activities",
      headers: asUser(mentor),
    });
    expect(mentorRes.json().items.find((i: { id: number }) => i.id === mixedId).audiences).toEqual([
      "participant",
      "mentor",
    ]);
  });

  it("a confirmed participant sees participant-tagged items but not mentor- or sponsor-only ones", async () => {
    const a = await getApp();
    const participant = await makeAttendee("participant");
    const participantId = await createItem({
      title: "Opening ceremony",
      audiences: ["participant"],
    });
    await createItem({ title: "Mentor briefing", audiences: ["mentor"] });
    await createItem({ title: "Sponsor reception", audiences: ["sponsor"] });

    const res = await a.inject({
      method: "GET",
      url: "/api/public/activities",
      headers: asUser(participant),
    });
    expect(res.json().items.map((i: { id: number }) => i.id)).toEqual([participantId]);
  });

  it("a hacker holding attendee self-service capabilities still gets only the participant slice", async () => {
    const a = await getApp();
    // The seeded Participant role holds queue:status; help desk requesters
    // hold helpdesk:request. Neither makes the caller staff (H8, H59).
    const hacker = await createUserWithCapabilities([
      CAPABILITIES.QUEUE_STATUS,
      CAPABILITIES.HELPDESK_REQUEST,
    ]);
    await grantAttendeeRole(hacker, "participant");
    const liveId = await createItem({
      title: "Opening ceremony",
      audiences: ["participant"],
      notes: "Mic check at 9",
    });
    await createItem({ title: "Staff-only prep", audiences: [] });
    await createItem({ title: "Draft talk", audiences: ["participant"], visibility: "hidden" });
    await createItem({ title: "Sponsor reception", audiences: ["sponsor"] });
    await createItem({ title: "Mentor briefing", audiences: ["mentor"] });

    const res = await a.inject({
      method: "GET",
      url: "/api/public/activities",
      headers: asUser(hacker),
    });
    const items = res.json().items;
    expect(items.map((i: { id: number }) => i.id)).toEqual([liveId]);
    expect(items[0].notes).toBeUndefined();
    expect(items[0].owners).toBeUndefined();
    expect(items[0].visibility).toBeUndefined();
  });

  it("a scanner volunteer without a schedule capability is not staff for the feed", async () => {
    const a = await getApp();
    const volunteer = await createUserWithCapabilities([CAPABILITIES.ACTIVITY_SCAN]);
    const liveId = await createItem({ title: "Opening ceremony", audiences: ["participant"] });
    await createItem({ title: "Staff-only prep", audiences: [] });

    const res = await a.inject({
      method: "GET",
      url: "/api/public/activities",
      headers: asUser(volunteer),
    });
    expect(res.json().items.map((i: { id: number }) => i.id)).toEqual([liveId]);
  });

  it("a participant cannot fetch the management listing", async () => {
    const a = await getApp();
    const participant = await makeAttendee("participant");
    await createItem({ title: "Opening ceremony", audiences: ["participant"] });

    const res = await a.inject({
      method: "GET",
      url: "/api/schedule",
      headers: asUser(participant),
    });

    expect(res.statusCode).toBe(403);
  });
});

describe("scan requires participant audience (H59)", () => {
  it("rejects creating a scannable item that isn't participant-visible", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const res = await a.inject({
      method: "POST",
      url: "/api/schedule",
      headers: asUser(admin),
      payload: {
        title: "Staff-only meal",
        startsAt: new Date(Date.now() + 3_600_000).toISOString(),
        endsAt: new Date(Date.now() + 7_200_000).toISOString(),
        visibility: "hidden",
        requiresScan: true,
        audiences: ["mentor"],
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.details.code).toBe("schedule_scan_needs_participants");
  });

  it("rejects flipping a scannable item's audience away from participant", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const created = await a.inject({
      method: "POST",
      url: "/api/schedule",
      headers: asUser(admin),
      payload: {
        title: "Lunch",
        startsAt: new Date(Date.now() + 3_600_000).toISOString(),
        endsAt: new Date(Date.now() + 7_200_000).toISOString(),
        visibility: "hidden",
        requiresScan: true,
        audiences: ["participant"],
      },
    });
    expect(created.statusCode).toBe(201);
    const res = await a.inject({
      method: "PATCH",
      url: `/api/schedule/${created.json().id}`,
      headers: asUser(admin),
      payload: { audiences: ["mentor"] },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe("schedule owner candidates (H59)", () => {
  it("SCHEDULE_MANAGE (without USERS_READ) can search for a colleague to assign", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    await createUser(); // some other user, distinguishable by email prefix below
    const target = await createUser();
    const { rows } = await pool.query(`SELECT email FROM users WHERE id = $1`, [target]);
    const emailPrefix = rows[0].email.slice(0, 6);

    const res = await a.inject({
      method: "GET",
      url: `/api/schedule/owner-candidates?q=${encodeURIComponent(emailPrefix)}`,
      headers: asUser(admin),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().users.some((u: { id: number }) => u.id === target)).toBe(true);
  });

  it("is forbidden without SCHEDULE_MANAGE", async () => {
    const a = await getApp();
    const outsider = await createUser();
    const res = await a.inject({
      method: "GET",
      url: "/api/schedule/owner-candidates?q=ab",
      headers: asUser(outsider),
    });
    expect(res.statusCode).toBe(403);
  });
});

describe("schedule owners (H59)", () => {
  it("SCHEDULE_MANAGE can assign and unassign an owner, audited both ways", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const owner = await createUser();
    const scheduleId = await createItem({ title: "Sponsor reception", audiences: ["sponsor"] });

    const add = await a.inject({
      method: "POST",
      url: `/api/schedule/${scheduleId}/owners`,
      headers: asUser(admin),
      payload: { userId: owner },
    });
    expect(add.statusCode).toBe(201);
    const ownerId = add.json().id;

    const list = await a.inject({
      method: "GET",
      url: `/api/schedule/${scheduleId}/owners`,
      headers: asUser(admin),
    });
    expect(list.json().owners.map((o: { userId: number }) => o.userId)).toEqual([owner]);

    const dup = await a.inject({
      method: "POST",
      url: `/api/schedule/${scheduleId}/owners`,
      headers: asUser(admin),
      payload: { userId: owner },
    });
    expect(dup.statusCode).toBe(409);

    const remove = await a.inject({
      method: "DELETE",
      url: `/api/schedule/${scheduleId}/owners/${ownerId}`,
      headers: asUser(admin),
    });
    expect(remove.statusCode).toBe(204);

    const { rows } = await pool.query(
      `SELECT action FROM audit_log WHERE entity_type = 'schedule_owner' AND entity_id = $1 ORDER BY id`,
      [`${scheduleId}:${ownerId}`],
    );
    expect(rows.map((r) => r.action)).toEqual(["create", "delete"]);
  });

  it("SCHEDULE_MANAGE can assign a free-text name with no hackOS account, and unassign it", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const scheduleId = await createItem({ title: "Load-in", audiences: [] });

    const add = await a.inject({
      method: "POST",
      url: `/api/schedule/${scheduleId}/owners`,
      headers: asUser(admin),
      payload: { freeTextName: "External AV vendor" },
    });
    expect(add.statusCode).toBe(201);
    expect(add.json()).toMatchObject({ userId: null, freeTextName: "External AV vendor" });
    const ownerId = add.json().id;

    const list = await a.inject({
      method: "GET",
      url: `/api/schedule/${scheduleId}/owners`,
      headers: asUser(admin),
    });
    expect(list.json().owners).toEqual([
      expect.objectContaining({ userId: null, freeTextName: "External AV vendor" }),
    ]);

    const remove = await a.inject({
      method: "DELETE",
      url: `/api/schedule/${scheduleId}/owners/${ownerId}`,
      headers: asUser(admin),
    });
    expect(remove.statusCode).toBe(204);
  });

  it("rejects an owner payload with both or neither of userId/freeTextName", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const owner = await createUser();
    const scheduleId = await createItem({ title: "Load-in", audiences: [] });

    const neither = await a.inject({
      method: "POST",
      url: `/api/schedule/${scheduleId}/owners`,
      headers: asUser(admin),
      payload: {},
    });
    expect(neither.statusCode).toBe(400);

    const both = await a.inject({
      method: "POST",
      url: `/api/schedule/${scheduleId}/owners`,
      headers: asUser(admin),
      payload: { userId: owner, freeTextName: "External AV vendor" },
    });
    expect(both.statusCode).toBe(400);
  });

  it("a non-SCHEDULE_MANAGE user cannot assign an owner", async () => {
    const a = await getApp();
    const outsider = await createUser();
    const scheduleId = await createItem({ title: "Sponsor reception", audiences: ["sponsor"] });
    const res = await a.inject({
      method: "POST",
      url: `/api/schedule/${scheduleId}/owners`,
      headers: asUser(outsider),
      payload: { userId: outsider },
    });
    expect(res.statusCode).toBe(403);
  });
});

describe("bulk schedule publish-at (H59)", () => {
  it("SCHEDULE_MANAGE can set a shared reveal time for several hidden items at once", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const a1 = await createItem({ title: "Item A", audiences: ["participant"] });
    const a2 = await createItem({ title: "Item B", audiences: ["participant"] });
    const publishAt = new Date(Date.now() + 3_600_000).toISOString();

    const res = await a.inject({
      method: "POST",
      url: "/api/schedule/publish-at",
      headers: asUser(admin),
      payload: { ids: [a1, a2], publishAt },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().updated).toBe(2);

    const { rows } = await pool.query(
      `SELECT id, publish_at FROM schedule WHERE id = ANY($1::int[]) ORDER BY id`,
      [[a1, a2]],
    );
    for (const row of rows) {
      expect(new Date(row.publish_at).toISOString()).toBe(publishAt);
    }
  });

  it("is forbidden without SCHEDULE_MANAGE", async () => {
    const a = await getApp();
    const outsider = await createUser();
    const id = await createItem({ title: "Item", audiences: ["participant"] });
    const res = await a.inject({
      method: "POST",
      url: "/api/schedule/publish-at",
      headers: asUser(outsider),
      payload: { ids: [id], publishAt: new Date().toISOString() },
    });
    expect(res.statusCode).toBe(403);
  });
});

describe("hiding a published item sticks (H59 follow-up)", () => {
  /** A revealed item keeps its publish_at, which is what makes re-hiding it delicate. */
  async function createRevealedItem(): Promise<number> {
    const id = await createItem({ title: "Already revealed", audiences: ["participant"] });
    await pool.query(`UPDATE schedule SET publish_at = now() - interval '1 hour' WHERE id = $1`, [
      id,
    ]);
    return id;
  }

  it("PATCH to hidden clears a spent publish date so the publisher can't re-reveal it", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const id = await createRevealedItem();

    const res = await a.inject({
      method: "PATCH",
      url: `/api/schedule/${id}`,
      headers: asUser(admin),
      payload: { visibility: "hidden" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().visibility).toBe("hidden");
    expect(res.json().publishAt).toBeNull();

    const { revealDueScheduleItems } = await import("../../src/modules/logistics/schedule.js");
    expect(await revealDueScheduleItems()).toEqual([]);
    const { rows } = await pool.query(`SELECT visibility FROM schedule WHERE id = $1`, [id]);
    expect(rows[0].visibility).toBe("hidden");
  });

  it("bulk hide clears spent publish dates the same way", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const id = await createRevealedItem();

    const res = await a.inject({
      method: "POST",
      url: "/api/schedule/visibility",
      headers: asUser(admin),
      payload: { ids: [id], visibility: "hidden" },
    });
    expect(res.statusCode).toBe(200);

    const { revealDueScheduleItems } = await import("../../src/modules/logistics/schedule.js");
    expect(await revealDueScheduleItems()).toEqual([]);
    const { rows } = await pool.query(`SELECT visibility, publish_at FROM schedule WHERE id = $1`, [
      id,
    ]);
    expect(rows[0].visibility).toBe("hidden");
    expect(rows[0].publish_at).toBeNull();
  });

  it("keeps a future publish date — 'hide it again until Saturday' is a real intent", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const id = await createItem({ title: "Back to hidden", audiences: ["participant"] });
    const publishAt = new Date(Date.now() + 3_600_000).toISOString();

    const res = await a.inject({
      method: "PATCH",
      url: `/api/schedule/${id}`,
      headers: asUser(admin),
      payload: { visibility: "hidden", publishAt },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().publishAt).toBe(publishAt);
    expect(
      await (await import("../../src/modules/logistics/schedule.js")).revealDueScheduleItems(),
    ).toEqual([]);
  });
});

describe("visibility requires an audience (H59 follow-up)", () => {
  function itemBody(overrides: Record<string, unknown> = {}) {
    return {
      title: "Load-in prep",
      startsAt: new Date(Date.now() + 3_600_000).toISOString(),
      endsAt: new Date(Date.now() + 7_200_000).toISOString(),
      visibility: "shown",
      audiences: [],
      ...overrides,
    };
  }

  it("create silently forces visibility back to hidden and drops publishAt when audiences is empty", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const res = await a.inject({
      method: "POST",
      url: "/api/schedule",
      headers: asUser(admin),
      payload: itemBody({ publishAt: new Date(Date.now() + 3_600_000).toISOString() }),
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ visibility: "hidden", publishAt: null });
  });

  it("update silently forces visibility back to hidden and drops publishAt the moment the last audience is removed", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const created = await a.inject({
      method: "POST",
      url: "/api/schedule",
      headers: asUser(admin),
      payload: itemBody({ audiences: ["participant"] }),
    });
    const id = created.json().id;

    const res = await a.inject({
      method: "PATCH",
      url: `/api/schedule/${id}`,
      headers: asUser(admin),
      payload: { audiences: [] },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ visibility: "hidden", publishAt: null });
  });

  it("bulk show and bulk publish-at silently skip staff-only items in the batch instead of failing it", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const staffOnlyId = await createItem({ title: "Staff-only prep", audiences: [] });
    const publicId = await createItem({ title: "Opening ceremony", audiences: ["participant"] });

    const visRes = await a.inject({
      method: "POST",
      url: "/api/schedule/visibility",
      headers: asUser(admin),
      payload: { ids: [staffOnlyId, publicId], visibility: "shown" },
    });
    expect(visRes.statusCode).toBe(200);
    expect(visRes.json().updated).toBe(1);
    expect(visRes.json().ids).toEqual([publicId]);

    const publishAt = new Date(Date.now() + 3_600_000).toISOString();
    const pubRes = await a.inject({
      method: "POST",
      url: "/api/schedule/publish-at",
      headers: asUser(admin),
      payload: { ids: [staffOnlyId, publicId], publishAt },
    });
    expect(pubRes.statusCode).toBe(200);
    expect(pubRes.json().updated).toBe(1);
    expect(pubRes.json().ids).toEqual([publicId]);

    const { rows } = await pool.query(
      `SELECT id, visibility, publish_at FROM schedule WHERE id = $1`,
      [staffOnlyId],
    );
    expect(rows[0].visibility).toBe("hidden");
    expect(rows[0].publish_at).toBeNull();
  });

  it("staff still sees a staff-only item unconditionally even though it's always stored as hidden", async () => {
    const a = await getApp();
    const staffUser = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_READ]);
    const staffOnlyId = await createItem({
      title: "Staff-only prep",
      audiences: [],
      visibility: "hidden",
    });

    const res = await a.inject({
      method: "GET",
      url: "/api/public/activities",
      headers: asUser(staffUser),
    });
    const item = res.json().items.find((i: { id: number }) => i.id === staffOnlyId);
    expect(item).toBeDefined();
    expect(item.visibility).toBe("hidden");
  });
});

describe("role audiences (H59)", () => {
  it("shows an item to whoever holds at least one of its roles, and lists the visible roles", async () => {
    const a = await getApp();
    const visible = await createRole([], { name: "Speaker" });
    const other = await createRole([], { name: "Photographer" });
    await createRole([], { name: "Hidden role", isVisible: false });
    const holder = await createUser();
    await assignRole(holder, visible);
    const outsider = await createUser();
    await assignRole(outsider, other);
    const id = await createItem({ title: "Speaker dinner", audiences: [`role:${visible}`] });

    const seen = async (userId: number) =>
      (await a.inject({ method: "GET", url: "/api/public/activities", headers: asUser(userId) }))
        .json()
        .items.map((i: { id: number }) => i.id);
    expect(await seen(holder)).toEqual([id]);
    expect(await seen(outsider)).toEqual([]);

    const manager = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const roles = await a.inject({
      method: "GET",
      url: "/api/schedule/audience-roles",
      headers: asUser(manager),
    });
    expect(roles.json().map((r: { name: string }) => r.name)).toEqual(
      expect.arrayContaining(["Speaker", "Photographer"]),
    );
    expect(roles.json().map((r: { name: string }) => r.name)).not.toContain("Hidden role");
  });

  it("refuses an audience role that is not a publicly visible role", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const hidden = await createRole([], { isVisible: false });
    const res = await a.inject({
      method: "POST",
      url: "/api/schedule",
      headers: asUser(manager),
      payload: {
        title: "Closed door",
        startsAt: new Date(Date.now() + 3_600_000).toISOString(),
        endsAt: new Date(Date.now() + 7_200_000).toISOString(),
        visibility: "shown",
        audiences: [`role:${hidden}`],
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.details.code).toBe("schedule_audience_role_invalid");
  });
});
