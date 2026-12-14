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
 * H59: audience scoping — staff always sees everything (never stored); an
 * item without audience is for everyone, otherwise only holders of one of its
 * `role:<id>` audiences see it. Plus the responsible-person ("owner") join
 * table and the staff-only `notes` field.
 */

const getApp = useTestApp();

async function createItem(opts: {
  title: string;
  audiences?: string[];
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
      opts.audiences ?? [],
      opts.notes ?? null,
      opts.contactNote ?? null,
      opts.visibility ?? "shown",
    ],
  );
  return rows[0].id;
}

async function feed(userId: number | null) {
  const a = await getApp();
  const res = await a.inject({
    method: "GET",
    url: "/api/public/activities",
    headers: userId == null ? {} : asUser(userId),
  });
  return res.json().items as Array<Record<string, unknown> & { id: number }>;
}

async function holder(roleId: number): Promise<number> {
  const userId = await createUser();
  await assignRole(userId, roleId);
  return userId;
}

describe("audience-aware schedule feed (H59)", () => {
  it("an item without audience reaches anonymous callers; role-restricted and draft ones do not", async () => {
    const role = await createRole([], { name: "Speaker" });
    const everyone = await createItem({ title: "Opening ceremony" });
    await createItem({ title: "Speaker dinner", audiences: [`role:${role}`] });
    await createItem({ title: "Draft", visibility: "hidden" });

    const items = await feed(null);
    expect(items.map((i) => i.id)).toEqual([everyone]);
    expect(items[0]?.audiences).toEqual([]);
  });

  it("a role-restricted item is hidden from non-holders and shown to holders", async () => {
    const role = await createRole([], { name: "Speaker" });
    const other = await createRole([], { name: "Photographer" });
    const everyone = await createItem({ title: "Opening ceremony" });
    const restricted = await createItem({ title: "Speaker dinner", audiences: [`role:${role}`] });

    const member = await holder(role);
    const outsider = await holder(other);
    const roleless = await createUser();

    expect((await feed(member)).map((i) => i.id).sort()).toEqual([everyone, restricted].sort());
    expect((await feed(outsider)).map((i) => i.id)).toEqual([everyone]);
    expect((await feed(roleless)).map((i) => i.id)).toEqual([everyone]);
  });

  it("only exposes the audience tags that apply to the caller", async () => {
    const a = await createRole([], { name: "A" });
    const b = await createRole([], { name: "B" });
    const id = await createItem({ title: "Shared", audiences: [`role:${a}`, `role:${b}`] });

    const onlyA = (await feed(await holder(a))).find((i) => i.id === id);
    expect(onlyA?.audiences).toEqual([`role:${a}`]);

    const both = await createUser();
    await assignRole(both, a);
    await assignRole(both, b);
    expect(
      ((await feed(both)).find((i: { id: number }) => i.id === id)?.audiences as string[]).sort(),
    ).toEqual([`role:${a}`, `role:${b}`].sort());
  });

  it("a schedule:read holder sees every item regardless of audience, with notes and owners", async () => {
    const role = await createRole([], { name: "Speaker" });
    const staffUser = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_READ]);
    const everyone = await createItem({ title: "Opening ceremony" });
    const restricted = await createItem({
      title: "Speaker dinner",
      audiences: [`role:${role}`],
      notes: "Set up chairs",
      contactNote: "Ask at the info desk",
    });

    const items = await feed(staffUser);
    expect(items.map((i) => i.id).sort()).toEqual([everyone, restricted].sort());
    for (const item of items) {
      expect(item.notes).toBeDefined();
      expect(item.owners).toBeDefined();
    }
    const restrictedItem = items.find((i) => i.id === restricted);
    expect(restrictedItem?.notes).toBe("Set up chairs");
    expect(restrictedItem?.contactNote).toBe("Ask at the info desk");
  });

  it("staff sees draft items too, with their own visibility field; everyone else never does", async () => {
    const staffUser = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_READ]);
    const draftId = await createItem({ title: "Load-in prep", visibility: "hidden" });
    const liveId = await createItem({ title: "Opening ceremony" });

    const staffItems = await feed(staffUser);
    expect(staffItems.map((i) => i.id).sort()).toEqual([draftId, liveId].sort());
    expect(staffItems.find((i) => i.id === draftId)?.visibility).toBe("hidden");
    expect(staffItems.find((i) => i.id === liveId)?.visibility).toBe("shown");

    const anonItems = await feed(null);
    expect(anonItems.map((i) => i.id)).toEqual([liveId]);
    expect(anonItems[0]?.visibility).toBeUndefined();
  });

  it("holders of the Sponsor role get the contact note and coordinators of sponsor items, never the staff notes", async () => {
    const sponsorRole = await createRole([], { name: "Sponsor", isSeeded: true });
    const rep = await holder(sponsorRole);
    const sponsorItem = await createItem({
      title: "Sponsor reception",
      audiences: [`role:${sponsorRole}`],
      notes: "Print badges",
      contactNote: "Ask for Jamie",
    });
    const everyone = await createItem({ title: "Opening ceremony" });

    const items = await feed(rep);
    expect(items.map((i) => i.id).sort()).toEqual([sponsorItem, everyone].sort());
    const reception = items.find((i) => i.id === sponsorItem);
    expect(reception?.contactNote).toBe("Ask for Jamie");
    expect(reception?.notes).toBeUndefined();
    expect(reception?.owners).toEqual([]);
    const opening = items.find((i) => i.id === everyone);
    expect(opening?.owners).toBeUndefined();
    expect(opening?.contactNote).toBeUndefined();
  });

  it("a hacker holding attendee self-service capabilities gets only the public slice", async () => {
    const mentorRole = await createRole([], { name: "Photographer" });
    const hacker = await createUserWithCapabilities([
      CAPABILITIES.QUEUE_STATUS,
      CAPABILITIES.HELPDESK_REQUEST,
    ]);
    await grantAttendeeRole(hacker, "participant");
    const liveId = await createItem({ title: "Opening ceremony", notes: "Mic check at 9" });
    await createItem({ title: "Draft talk", visibility: "hidden" });
    await createItem({ title: "Crew briefing", audiences: [`role:${mentorRole}`] });

    const items = await feed(hacker);
    expect(items.map((i) => i.id)).toEqual([liveId]);
    expect(items[0]?.notes).toBeUndefined();
    expect(items[0]?.owners).toBeUndefined();
    expect(items[0]?.visibility).toBeUndefined();
  });

  it("a scanner volunteer without a schedule capability is not staff for the feed", async () => {
    const volunteer = await createUserWithCapabilities([CAPABILITIES.ACTIVITY_SCAN]);
    const liveId = await createItem({ title: "Opening ceremony" });
    await createItem({ title: "Draft", visibility: "hidden" });

    expect((await feed(volunteer)).map((i) => i.id)).toEqual([liveId]);
  });

  it("a participant cannot fetch the management listing", async () => {
    const a = await getApp();
    const participant = await createUser();
    await grantAttendeeRole(participant, "participant");
    await createItem({ title: "Opening ceremony" });

    const res = await a.inject({
      method: "GET",
      url: "/api/schedule",
      headers: asUser(participant),
    });

    expect(res.statusCode).toBe(403);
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
    const scheduleId = await createItem({ title: "Sponsor reception" });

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
    const scheduleId = await createItem({ title: "Sponsor reception" });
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
    const a1 = await createItem({ title: "Item A", audiences: [] });
    const a2 = await createItem({ title: "Item B", audiences: [] });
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
    const id = await createItem({ title: "Item", audiences: [] });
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
    const id = await createItem({ title: "Already revealed", audiences: [] });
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
    const id = await createItem({ title: "Back to hidden", audiences: [] });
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

describe("visibility is independent of the audience (H59 follow-up)", () => {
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

  it("create keeps visibility and publishAt for an item for everyone", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const publishAt = new Date(Date.now() + 3_600_000).toISOString();
    const res = await a.inject({
      method: "POST",
      url: "/api/schedule",
      headers: asUser(admin),
      payload: itemBody({ visibility: "hidden", publishAt }),
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ visibility: "hidden", publishAt, audiences: [] });
  });

  it("removing the last audience role keeps the item shown and open to everyone", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const role = await createRole([], { name: "Speaker" });
    const created = await a.inject({
      method: "POST",
      url: "/api/schedule",
      headers: asUser(admin),
      payload: itemBody({ audiences: [`role:${role}`] }),
    });
    const id = created.json().id;

    const res = await a.inject({
      method: "PATCH",
      url: `/api/schedule/${id}`,
      headers: asUser(admin),
      payload: { audiences: [] },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ visibility: "shown", audiences: [] });
    expect((await feed(null)).map((i) => i.id)).toEqual([id]);
  });

  it("a scannable item needs no particular audience", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const role = await createRole([], { name: "Speaker" });
    const res = await a.inject({
      method: "POST",
      url: "/api/schedule",
      headers: asUser(admin),
      payload: itemBody({ requiresScan: true, audiences: [`role:${role}`] }),
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().requiresScan).toBe(true);
  });

  it("bulk show and bulk publish-at update every item in the batch", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const role = await createRole([], { name: "Speaker" });
    const ids = [
      await createItem({ title: "Prep", visibility: "hidden" }),
      await createItem({ title: "Dinner", audiences: [`role:${role}`], visibility: "hidden" }),
    ];

    const visRes = await a.inject({
      method: "POST",
      url: "/api/schedule/visibility",
      headers: asUser(admin),
      payload: { ids, visibility: "shown" },
    });
    expect(visRes.statusCode).toBe(200);
    expect(visRes.json().updated).toBe(2);

    const publishAt = new Date(Date.now() + 3_600_000).toISOString();
    const pubRes = await a.inject({
      method: "POST",
      url: "/api/schedule/publish-at",
      headers: asUser(admin),
      payload: { ids, publishAt },
    });
    expect(pubRes.statusCode).toBe(200);
    expect(pubRes.json().updated).toBe(2);
    const { rows } = await pool.query(
      `SELECT visibility, publish_at FROM schedule WHERE id = ANY($1::int[])`,
      [ids],
    );
    expect(rows.every((r) => r.visibility === "shown" && r.publish_at !== null)).toBe(true);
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
