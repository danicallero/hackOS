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
  useTestApp,
} from "../helpers.js";
import { seedEventConfig } from "../rsvp-helpers.js";

const getApp = useTestApp();

async function company(name: string) {
  const { rows } = await pool.query(`INSERT INTO enterprises (name) VALUES ($1) RETURNING id`, [
    name,
  ]);
  return Number(rows[0].id);
}

async function member(enterpriseId: number, notes: string | null = null) {
  const userId = await createUser();
  // Attendance kinds only exist for accounts with event access.
  await assignRole(userId, await createRole([], { eventAccess: true }));
  await pool.query(`INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)`, [
    enterpriseId,
    userId,
  ]);
  await pool.query(`UPDATE users SET food_intolerance_notes = $2 WHERE id = $1`, [userId, notes]);
  return userId;
}

async function activity(startsInHours: number, category: string, kinds: string[]) {
  const schedule = await pool.query(
    `INSERT INTO schedule (title, starts_at, ends_at, visibility)
     VALUES ('Item', now() + make_interval(hours => $1), now() + make_interval(hours => $1 + 1), 'shown')
     RETURNING id`,
    [startsInHours],
  );
  const row = await pool.query(
    `INSERT INTO activities (schedule_id, name, category) VALUES ($1, 'Item', $2) RETURNING id`,
    [schedule.rows[0].id, category],
  );
  await pool.query(
    `INSERT INTO activity_rsvp_settings (activity_id, event_key, enabled, kinds)
     VALUES ($1, 'default', true, $2)`,
    [row.rows[0].id, kinds],
  );
  return Number(row.rows[0].id);
}

async function scenario() {
  const app = await getApp();
  await seedEventConfig(pool);
  const acme = await company("Acme");
  const other = await company("Other");
  const viewer = await member(acme);
  const colleague = await member(acme, "No nuts");
  const outsider = await member(other, "Vegan");
  const lunch = await activity(72, "meal", ["sponsor", "participant"]);
  const talk = await activity(96, "talk", ["sponsor", "participant"]);
  await pool.query(
    `INSERT INTO activity_rsvps (user_id, activity_id, event_key, attending)
     VALUES ($1, $2, 'default', true)`,
    [colleague, talk],
  );
  const get = (actor: number) =>
    app.inject({ url: `/api/enterprises/${acme}/rsvps`, headers: asUser(actor) });
  return { app, acme, other, viewer, colleague, outsider, lunch, talk, get };
}

type Member = { userId: number; items: Array<{ activityId: number; answer: string | null }> };

describe("company members' RSVPs (H43, H55)", () => {
  it("shows any member the company's answers and no one else's", async () => {
    const { viewer, colleague, lunch, talk, get } = await scenario();
    for (const actor of [viewer, colleague]) {
      const res = await get(actor);
      expect(res.statusCode).toBe(200);
      const members: Member[] = res.json().members;
      expect(members.map((m) => m.userId).sort()).toEqual([viewer, colleague].sort());
      expect(members.find((m) => m.userId === colleague)?.items).toMatchObject([
        { activityId: lunch, answer: null },
        { activityId: talk, answer: "yes" },
      ]);
    }
  });

  it("carries names, readable photos and answers only, never dietary data", async () => {
    const { viewer, get } = await scenario();
    const res = await get(viewer);
    expect(res.body).not.toMatch(/No nuts|dietary|intoleran|notes|email/i);
    const [first] = res.json().members;
    expect(Object.keys(first).sort()).toEqual(["items", "name", "photoUrl", "surname", "userId"]);
  });

  it("includes a member who is also a participant, without meals, whatever the role is called", async () => {
    const { viewer, colleague, talk, get } = await scenario();
    await assignRole(colleague, await createRole([], { name: "Hacker", seedKey: "participant" }));
    const members: Member[] = (await get(viewer)).json().members;
    expect(members.find((m) => m.userId === colleague)?.items).toMatchObject([
      { activityId: talk, answer: "yes" },
    ]);
  });

  it("refuses other companies, unaffiliated users and unlinked sponsor managers", async () => {
    const { outsider, get } = await scenario();
    const stranger = await createUser();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    for (const actor of [outsider, stranger, admin]) {
      expect((await get(actor)).statusCode).toBe(403);
    }
  });

  it("offers no way to answer for a colleague", async () => {
    const { app, acme, viewer, colleague, lunch } = await scenario();
    const res = await app.inject({
      method: "PUT",
      url: `/api/enterprises/${acme}/rsvps/${colleague}/${lunch}`,
      headers: asUser(viewer),
      payload: { answer: "yes" },
    });
    expect(res.statusCode).toBe(404);
  });
});

describe("every company's RSVPs for the organisation (H43, H55)", () => {
  const getAll = async (actor: number) =>
    (await getApp()).inject({
      url: "/api/logistics/rsvps/enterprises",
      headers: asUser(actor),
    });
  const organiser = () => createUserWithCapabilities([CAPABILITIES.LOGISTICS_STATS]);

  it("groups every company's members, each as their own company sees them", async () => {
    const { acme, other, viewer, outsider, lunch, talk, get } = await scenario();
    const empty = await company("Zeta");
    const res = await getAll(await organiser());
    expect(res.statusCode).toBe(200);
    const { enterprises } = res.json();
    expect(enterprises.map((e: { id: number; name: string }) => [e.id, e.name])).toEqual([
      [acme, "Acme"],
      [other, "Other"],
      [empty, "Zeta"],
    ]);
    expect(enterprises[0].members).toEqual((await get(viewer)).json().members);
    expect(enterprises[1].members).toMatchObject([
      {
        userId: outsider,
        items: [
          { activityId: lunch, answer: null },
          { activityId: talk, answer: null },
        ],
      },
    ]);
    expect(enterprises[2].members).toEqual([]);
  });

  it("carries no dietary data", async () => {
    await scenario();
    const res = await getAll(await organiser());
    expect(res.body).not.toMatch(/No nuts|Vegan|dietary|intoleran|notes|email/i);
  });

  it("refuses members and sponsor managers without logistics statistics", async () => {
    const { viewer } = await scenario();
    const manager = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    for (const actor of [viewer, manager]) expect((await getAll(actor)).statusCode).toBe(403);
  });

  it("leaves out review-fixture companies", async () => {
    const { acme, outsider } = await scenario();
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [outsider]);
    const { enterprises } = (await getAll(await organiser())).json();
    expect(enterprises.map((e: { id: number }) => e.id)).toEqual([acme]);
  });
});

describe("everyone asked an RSVP, for the organization (H43, H55)", () => {
  type Asked = Member & {
    roles: Array<{ id: number; name: string }>;
    enterprises: Array<{ id: number; name: string }>;
  };
  const getAll = async (actor: number, query = "") =>
    (await getApp()).inject({
      url: `/api/logistics/rsvps/people${query}`,
      headers: asUser(actor),
    });
  const organizer = () => createUserWithCapabilities([CAPABILITIES.LOGISTICS_STATS]);

  async function withRole(name: string, options: { isVisible?: boolean } = {}) {
    const userId = await createUser();
    const roleId = await createRole([], { eventAccess: true });
    await pool.query(`UPDATE roles SET name = $2, is_visible = $3 WHERE id = $1`, [
      roleId,
      name,
      options.isVisible ?? true,
    ]);
    await assignRole(userId, roleId);
    return { userId, roleId };
  }

  it("lists people of any asked role with their roles, companies and answers", async () => {
    const { acme, other, viewer, colleague, outsider, lunch, talk, get } = await scenario();
    const judge = await withRole("Judge");
    const unasked = await withRole("Volunteer");
    await pool.query(
      `UPDATE activity_rsvp_settings SET role_ids = ARRAY[$2::int] WHERE activity_id = $1`,
      [lunch, judge.roleId],
    );
    const res = await getAll(await organizer());
    expect(res.statusCode, res.body).toBe(200);
    const people: Asked[] = res.json().people;
    expect(people.map((p) => p.userId).sort()).toEqual(
      [viewer, colleague, outsider, judge.userId].sort(),
    );
    expect(people.map((p) => p.userId)).not.toContain(unasked.userId);

    const find = (id: number) => people.find((p) => p.userId === id);
    expect(find(judge.userId)).toMatchObject({
      roles: [{ id: judge.roleId, name: "Judge" }],
      enterprises: [],
      items: [{ activityId: lunch, answer: null }],
    });
    expect(find(colleague)).toMatchObject({
      enterprises: [{ id: acme, name: "Acme" }],
      items: [
        { activityId: lunch, answer: null },
        { activityId: talk, answer: "yes" },
      ],
    });
    expect(find(outsider)?.enterprises).toEqual([{ id: other, name: "Other" }]);
    const ownCompany: Member[] = (await get(viewer)).json().members;
    expect(find(colleague)?.items).toEqual(ownCompany.find((m) => m.userId === colleague)?.items);
  });

  it("asks a renamed participant or mentor as such, also when they hold a staff role", async () => {
    const { talk } = await scenario();
    const mentoring = await activity(120, "talk", ["mentor"]);
    const crew = await activity(144, "talk", ["staff"]);
    const staffRole = await createRole([], { name: "Hacker Experience" });
    const hackerRole = await createRole([], { name: "Hacker", seedKey: "participant" });
    const guideRole = await createRole([], { name: "Guide", seedKey: "mentor" });
    const [hacker, hackerInStaff, guide, staff] = await Promise.all(
      [[hackerRole], [hackerRole, staffRole], [guideRole], [staffRole]].map(async (roles) => {
        const userId = await createUser();
        for (const role of roles) await assignRole(userId, role);
        return userId;
      }),
    );
    const people: Array<Asked & { kind: string }> = (await getAll(await organizer())).json().people;
    const asked = (id?: number) => {
      const person = people.find((p) => p.userId === id);
      return [person?.kind, person?.items.map((item) => item.activityId)];
    };
    expect(asked(hacker)).toEqual(["participant", [talk]]);
    expect(asked(hackerInStaff)).toEqual(["participant", [talk]]);
    expect(asked(guide)).toEqual(["mentor", [mentoring]]);
    expect(asked(staff)).toEqual(["staff", [crew]]);
  });

  it("never names a role that is not publicly visible", async () => {
    const { lunch } = await scenario();
    const hidden = await withRole("Secret role", { isVisible: false });
    await pool.query(
      `UPDATE activity_rsvp_settings SET role_ids = ARRAY[$2::int] WHERE activity_id = $1`,
      [lunch, hidden.roleId],
    );
    const res = await getAll(await organizer());
    const people: Asked[] = res.json().people;
    expect(people.find((p) => p.userId === hidden.userId)).toMatchObject({
      kind: "staff",
      roles: [],
    });
    expect(res.body).not.toContain("Secret role");
  });

  it("carries no dietary data", async () => {
    await scenario();
    const res = await getAll(await organizer());
    expect(res.body).not.toMatch(/No nuts|Vegan|dietary|intoleran|notes|email/i);
  });

  it("refuses members, sponsor managers and dietary readers without logistics statistics", async () => {
    const { viewer } = await scenario();
    const manager = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const catering = await createUserWithCapabilities([CAPABILITIES.MEAL_PLANS_EXPORT]);
    for (const actor of [viewer, manager, catering])
      expect((await getAll(actor)).statusCode).toBe(403);
  });

  it("leaves out review-fixture accounts", async () => {
    const { outsider, viewer, colleague } = await scenario();
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [outsider]);
    const people: Asked[] = (await getAll(await organizer())).json().people;
    expect(people.map((p) => p.userId).sort()).toEqual([viewer, colleague].sort());
  });
});

describe("dietary data stays with the organization (H8, H55)", () => {
  it("refuses a company member, also for their own colleagues", async () => {
    const { app, viewer } = await scenario();
    const res = await app.inject({ url: "/api/logistics/dietary", headers: asUser(viewer) });
    expect(res.statusCode).toBe(403);
    expect(res.body).not.toContain("No nuts");
  });

  it("names each person's companies for holders of the dietary capability", async () => {
    const { app, acme, colleague } = await scenario();
    const catering = await createUserWithCapabilities([CAPABILITIES.MEAL_PLANS_EXPORT]);
    const res = await app.inject({ url: "/api/logistics/dietary", headers: asUser(catering) });
    expect(res.statusCode, res.body).toBe(200);
    expect(
      res.json().entries.find((e: { userId: number }) => e.userId === colleague),
    ).toMatchObject({ enterprises: [{ id: acme, name: "Acme" }], notes: "No nuts" });
  });
});
