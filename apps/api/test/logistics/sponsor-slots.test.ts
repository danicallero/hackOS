import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { afterEach, describe, expect, it, vi } from "vitest";
import { config } from "../../src/config.js";
import { pool, withTransaction } from "../../src/db/pool.js";
import {
  asUser,
  createUser,
  createUserWithCapabilities,
  expectIdempotentReplay,
  useTestApp,
} from "../helpers.js";

/** H68/H69: claimable slots and the company activities that go into them. */

const getApp = useTestApp();

const window = {
  startsAt: "2030-05-01T10:00:00.000Z",
  endsAt: "2030-05-01T11:00:00.000Z",
};

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

async function call(as: number, method: Method, url: string, payload?: object) {
  const a = await getApp();
  return a.inject({
    method,
    url,
    headers: asUser(as),
    ...(payload === undefined ? {} : { payload }),
  });
}

async function company(name: string) {
  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO enterprises (name, visibility) VALUES ($1, 'visible') RETURNING id`,
    [name],
  );
  const id = rows[0]!.id;
  const rep = await createUser({ name: `${name} rep` });
  await pool.query(`INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)`, [id, rep]);
  return { id, rep, base: `/api/enterprises/${id}` };
}

const staff = () => createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);

async function slot(manager: number, extra: object = {}) {
  const res = await call(manager, "POST", "/api/schedule", {
    title: "Sponsor talk",
    type: "talk",
    location: "Aula 1",
    visibility: "shown",
    audiences: [],
    sponsorSlot: true,
    ...window,
    ...extra,
  });
  expect(res.statusCode).toBe(201);
  return res.json().id as number;
}

async function activity(c: Awaited<ReturnType<typeof company>>, extra: object = {}) {
  const res = await call(c.rep, "POST", `${c.base}/activities`, {
    title: "Rust at scale",
    description: "What we learnt",
    type: "workshop",
    guestSpeakers: ["Grace Guest"],
    ...extra,
  });
  expect(res.statusCode).toBe(200);
  return res.json().id as number;
}

async function item(scheduleId: number) {
  const { rows } = await pool.query(`SELECT * FROM schedule WHERE id = $1`, [scheduleId]);
  return rows[0];
}

async function stored(activityId: number) {
  const { rows } = await pool.query(`SELECT * FROM sponsor_activities WHERE id = $1`, [activityId]);
  return rows[0];
}

const claim = (c: { rep: number; base: string }, slotId: number, activityId?: number) =>
  call(c.rep, "POST", `${c.base}/slots/${slotId}/claim`, activityId ? { activityId } : undefined);

/** A provider that does `meanwhile` before answering its first request. */
function slowTranslator(meanwhile: () => Promise<unknown>) {
  config.GOOGLE_TRANSLATE_API_KEY = "test-key";
  let pending: Promise<unknown> | undefined;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: { body: string }) => {
      pending ??= meanwhile();
      await pending;
      const { q, target } = JSON.parse(init.body) as { q: string[]; target: string };
      return Response.json({
        data: { translations: q.map((text) => ({ translatedText: `${text} [${target}]` })) },
      });
    }),
  );
}

describe("sponsor slots and activities", () => {
  afterEach(() => {
    config.GOOGLE_TRANSLATE_API_KEY = undefined;
    vi.unstubAllGlobals();
  });

  it("keeps a late translation with the activity when its slot is released meanwhile", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    const slotId = await slot(manager);
    const talk = await activity(acme);
    await claim(acme, slotId, talk);
    slowTranslator(() => call(acme.rep, "POST", `${acme.base}/slots/${slotId}/release`));

    await call(acme.rep, "PATCH", `${acme.base}/activities/${talk}`, { title: "Rust, revisited" });

    expect(await item(slotId)).toMatchObject({ title: "Sponsor talk", title_i18n: {} });
    expect(Object.values((await stored(talk)).title_i18n)).toContain("Rust, revisited [gl]");
  });

  it("does not write a late translation over the activity swapped into the slot", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    const slotId = await slot(manager);
    const talk = await activity(acme);
    const other = await activity(acme, { title: "Another talk" });
    await claim(acme, slotId, talk);
    slowTranslator(() =>
      call(acme.rep, "PUT", `${acme.base}/slots/${slotId}/activity`, { activityId: other }),
    );

    await call(acme.rep, "PATCH", `${acme.base}/activities/${talk}`, { title: "Rust, revisited" });

    expect(await item(slotId)).toMatchObject({ title: "Another talk", title_i18n: {} });
    expect(Object.values((await stored(talk)).title_i18n)).toContain("Rust, revisited [gl]");
  });

  it("claims a slot with an activity and publishes it with name-only speakers", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    const slotId = await slot(manager);
    const talk = await activity(acme, { speakerUserIds: [acme.rep] });

    expect((await claim(acme, slotId, talk)).statusCode).toBe(200);

    const a = await getApp();
    const feed = await a.inject({ method: "GET", url: "/api/public/activities" });
    expect(feed.json().items[0]).toMatchObject({
      title: "Rust at scale",
      type: "workshop",
      location: "Aula 1",
      startsAt: window.startsAt,
      guestSpeakers: ["Grace Guest"],
      speakers: [{ userId: acme.rep }],
      enterprises: [{ id: acme.id }],
    });
    expect(feed.json().items[0]).not.toHaveProperty("claimedBy");
    const own = await call(manager, "GET", "/api/schedule");
    expect(own.json().items[0]).toMatchObject({
      sponsorSlot: true,
      claimedBy: { id: acme.id, name: "Acme" },
    });
  });

  it("tells staff which activity a slot holds, and when it holds none", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    const empty = await slot(manager);
    const filled = await slot(manager);
    const talk = await activity(acme);
    await pool.query(`UPDATE enterprises SET slot_claim_limit = 2 WHERE id = $1`, [acme.id]);
    await claim(acme, empty);
    await claim(acme, filled, talk);

    const { items } = (await call(manager, "GET", "/api/schedule")).json();
    const placed = new Map(
      items.map((entry: { id: number; sponsorActivityId: number | null }) => [
        entry.id,
        entry.sponsorActivityId,
      ]),
    );

    expect(placed.get(empty)).toBeNull();
    expect(placed.get(filled)).toBe(talk);
  });

  it("shows other companies' slots only as time, place and holder", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    const globex = await company("Globex");
    const taken = await slot(manager);
    const free = await slot(manager, { location: "Aula 2" });
    const claimed = await claim(acme, taken, await activity(acme));
    expect(claimed.json()).toEqual({ id: taken });

    const res = await call(globex.rep, "GET", `${globex.base}/slots`);
    expect(res.json().claimLimit).toBe(1);
    expect(res.json().representatives).toEqual([{ userId: globex.rep, name: "Globex rep" }]);
    const byId = new Map(res.json().slots.map((s: { id: number }) => [s.id, s]));
    expect(byId.get(taken)).toEqual({
      id: taken,
      ...window,
      location: "Aula 1",
      claimedBy: { id: acme.id, name: "Acme" },
      content: null,
    });
    expect(byId.get(free)).toMatchObject({
      claimedBy: null,
      content: { activityId: null, title: "Sponsor talk" },
    });
    expect((await call(globex.rep, "GET", `${acme.base}/slots`)).statusCode).toBe(403);
    expect((await call(globex.rep, "GET", `${acme.base}/activities`)).statusCode).toBe(403);
  });

  it("gives one winner for concurrent claims of a slot", async () => {
    const manager = await staff();
    const slotId = await slot(manager);
    const companies = await Promise.all(["Acme", "Globex", "Initech"].map(company));

    const results = await Promise.all(companies.map((c) => claim(c, slotId)));

    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409, 409]);
    const { rows } = await pool.query(`SELECT 1 FROM audit_log WHERE action = 'slot_claim'`);
    expect(rows).toHaveLength(1);
  });

  it("holds the claim limit across concurrent claims and follows the configured value", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    const slots = [await slot(manager), await slot(manager), await slot(manager)];

    const first = await Promise.all(slots.slice(0, 2).map((id) => claim(acme, id)));
    expect(first.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect(first.find((r) => r.statusCode === 409)?.json().error.details.code).toBe(
      "sponsor_slot_limit",
    );

    expect(
      (await call(acme.rep, "PUT", "/api/schedule/slot-settings", { claimLimit: 3 })).statusCode,
    ).toBe(403);
    await call(manager, "PUT", "/api/schedule/slot-settings", { claimLimit: 3 });
    expect((await claim(acme, slots[2]!)).statusCode).toBe(200);
  });

  it("replays a claim and a release without repeating them", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    const slotId = await slot(manager);
    const a = await getApp();
    const audit = { entityType: "schedule", entityId: slotId };

    await expectIdempotentReplay(
      a,
      acme.rep,
      { method: "POST", url: `${acme.base}/slots/${slotId}/claim`, key: "claim-1" },
      200,
      { ...audit, action: "slot_claim" },
    );
    await expectIdempotentReplay(
      a,
      acme.rep,
      { method: "POST", url: `${acme.base}/slots/${slotId}/release`, key: "release-1" },
      200,
      { ...audit, action: "slot_release" },
    );
  });

  it("swaps the activity and release restores the slot, keeping time, place and activities", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    const slotId = await slot(manager);
    const first = await activity(acme);
    const second = await activity(acme, { title: "Zig for fun", type: "talk" });
    await claim(acme, slotId, first);

    const swap = await call(acme.rep, "PUT", `${acme.base}/slots/${slotId}/activity`, {
      activityId: second,
    });
    expect(swap.statusCode).toBe(200);
    expect((await item(slotId)).title).toBe("Zig for fun");
    expect(await stored(first)).toMatchObject({ schedule_id: null, title: "Rust at scale" });

    await call(manager, "PATCH", `/api/schedule/${slotId}`, { location: "Aula 9" });
    expect((await call(manager, "POST", `/api/schedule/${slotId}/release`)).statusCode).toBe(200);

    expect(await item(slotId)).toMatchObject({
      title: "Sponsor talk",
      type: "talk",
      location: "Aula 9",
      guest_speakers: [],
      claimed_enterprise_id: null,
      slot_template: null,
    });
    const links = await pool.query(`SELECT 1 FROM schedule_enterprises WHERE schedule_id = $1`, [
      slotId,
    ]);
    expect(links.rowCount).toBe(0);
    expect(await stored(second)).toMatchObject({ schedule_id: null, title: "Zig for fun" });
    const versions = await pool.query(
      `SELECT action FROM sponsor_activity_versions WHERE activity_id = $1 ORDER BY id`,
      [second],
    );
    expect(versions.rows.map((r) => r.action)).toEqual(["create", "place", "release"]);
  });

  it("keeps activity and schedule item in sync both ways, translations included", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    const slotId = await slot(manager);
    const talk = await activity(acme);
    await claim(acme, slotId, talk);

    await call(manager, "PUT", `/api/schedule/${slotId}/translations`, {
      translations: { en: { title: "Rust, scaled" } },
    });
    expect((await stored(talk)).title_i18n).toMatchObject({ en: "Rust, scaled" });
    await call(manager, "PATCH", `/api/schedule/${slotId}`, { guestSpeakers: ["Ada Guest"] });
    expect((await stored(talk)).guest_speakers).toEqual(["Ada Guest"]);

    const edit = await call(acme.rep, "PATCH", `${acme.base}/activities/${talk}`, {
      title: "Rust in production",
    });
    expect(edit.statusCode).toBe(200);
    const row = await item(slotId);
    expect(row).toMatchObject({ title: "Rust in production", location: "Aula 1" });
    expect(row.title_i18n.en).not.toBe("Rust, scaled");
    expect((await stored(talk)).title).toBe("Rust in production");
    const mirrored = await pool.query(`SELECT name FROM activities WHERE schedule_id = $1`, [
      slotId,
    ]);
    expect(mirrored.rows[0].name).toBe("Rust in production");
  });

  it("keeps the activity when the organisation deletes the slot", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    const slotId = await slot(manager);
    const talk = await activity(acme);
    await claim(acme, slotId, talk);

    expect((await call(manager, "DELETE", `/api/schedule/${slotId}`)).statusCode).toBe(200);
    expect(await stored(talk)).toMatchObject({ schedule_id: null, title: "Rust at scale" });
  });

  it("refuses a company that is listed on an item but does not hold it", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    const globex = await company("Globex");
    const ceremony = await slot(manager, {
      title: "Opening",
      sponsorSlot: false,
      enterpriseIds: [acme.id, globex.id],
    });
    const listed = await slot(manager, { enterpriseIds: [globex.id] });
    await claim(acme, listed);
    const own = await activity(globex);

    for (const slotId of [ceremony, listed]) {
      const place = await call(globex.rep, "PUT", `${globex.base}/slots/${slotId}/activity`, {
        activityId: own,
      });
      expect(place.statusCode).toBe(403);
      const release = await call(globex.rep, "POST", `${globex.base}/slots/${slotId}/release`);
      expect(release.statusCode).toBe(403);
    }
    expect((await claim(globex, ceremony)).statusCode).toBe(404);
    expect((await claim(globex, listed)).statusCode).toBe(409);

    await call(manager, "POST", `/api/schedule/${listed}/release`);
    await claim(globex, listed);
    await call(globex.rep, "POST", `${globex.base}/slots/${listed}/release`);
    const links = await pool.query(`SELECT 1 FROM schedule_enterprises WHERE schedule_id = $1`, [
      listed,
    ]);
    expect(links.rowCount).toBe(1);
  });

  it("never lets a company write time, place, meals or another company's people", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    const globex = await company("Globex");
    const talk = await activity(acme);
    const url = `${acme.base}/activities/${talk}`;

    for (const payload of [
      { startsAt: window.startsAt },
      { location: "My room" },
      { visibility: "hidden" },
      { type: "meal" },
    ]) {
      expect((await call(acme.rep, "PATCH", url, payload)).statusCode).toBe(400);
    }
    const outsider = await call(acme.rep, "PATCH", url, { speakerUserIds: [globex.rep] });
    expect(outsider.statusCode).toBe(403);
    expect((await call(globex.rep, "PATCH", url, { title: "Mine" })).statusCode).toBe(403);
    const crossed = await call(globex.rep, "PATCH", `${globex.base}/activities/${talk}`, {
      title: "Mine",
    });
    expect(crossed.statusCode).toBe(404);
    expect((await call(acme.rep, "PATCH", "/api/schedule/1", { title: "x" })).statusCode).toBe(403);
    const meal = await call(manager, "POST", "/api/schedule", {
      title: "Lunch",
      type: "meal",
      sponsorSlot: true,
      visibility: "shown",
      ...window,
    });
    expect(meal.statusCode).toBe(400);
  });

  it("refuses to delete a placed activity or reuse it in a second slot", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    await call(manager, "PUT", "/api/schedule/slot-settings", { claimLimit: 2 });
    const slots = [await slot(manager), await slot(manager)];
    const talk = await activity(acme);
    await claim(acme, slots[0]!, talk);

    const reuse = await claim(acme, slots[1]!, talk);
    expect(reuse.statusCode).toBe(409);
    expect((await item(slots[1]!)).claimed_enterprise_id).toBeNull();
    const url = `${acme.base}/activities/${talk}`;
    expect((await call(acme.rep, "DELETE", url)).statusCode).toBe(409);
    const unslot = await call(manager, "PATCH", `/api/schedule/${slots[0]}`, {
      sponsorSlot: false,
    });
    expect(unslot.statusCode).toBe(409);

    await call(acme.rep, "POST", `${acme.base}/slots/${slots[0]}/release`);
    expect((await call(acme.rep, "DELETE", url)).statusCode).toBe(200);
  });

  it("removes an erased speaker from activities, versions and the slot template", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    const leaver = await createUser({ name: "Leaver" });
    await pool.query(`INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)`, [
      acme.id,
      leaver,
    ]);
    const slotId = await slot(manager, { speakerUserIds: [leaver] });
    const talk = await activity(acme, { speakerUserIds: [leaver] });
    await claim(acme, slotId, talk);

    const { scrubRelationships } = await import("../../src/modules/identity/scrub.js");
    await withTransaction((client) => scrubRelationships(client, { id: leaver } as never));

    expect((await stored(talk)).speaker_user_ids).toEqual([]);
    expect((await item(slotId)).slot_template.content.speakerUserIds).toEqual([]);
    const versions = await pool.query(
      `SELECT 1 FROM sponsor_activity_versions
        WHERE snapshot->'speaker_user_ids' @> to_jsonb($1::int)`,
      [leaver],
    );
    expect(versions.rowCount).toBe(0);
  });

  it("shows companies only public reference items and never lets one be a slot too", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    const lunch = await call(manager, "POST", "/api/schedule", {
      title: "Lunch",
      type: "meal",
      visibility: "shown",
      audiences: [],
      sponsorReference: true,
      ...window,
    });
    expect(lunch.statusCode).toBe(201);
    await call(manager, "POST", "/api/schedule", {
      title: "Draft",
      type: "talk",
      visibility: "hidden",
      sponsorReference: true,
      ...window,
    });
    await call(manager, "POST", "/api/schedule", {
      title: "Plain",
      type: "talk",
      visibility: "shown",
      audiences: [],
      ...window,
    });

    const res = await call(acme.rep, "GET", `${acme.base}/slots`);
    expect(res.json().references).toEqual([
      expect.objectContaining({ id: lunch.json().id, title: "Lunch", type: "meal" }),
    ]);

    const both = await call(manager, "PATCH", `/api/schedule/${lunch.json().id}`, {
      sponsorSlot: true,
    });
    expect(both.statusCode).toBe(400);
  });

  it("lets staff cap one company above or below the edition limit", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    const globex = await company("Globex");
    const slots = [await slot(manager), await slot(manager)];

    const capped = await call(
      manager,
      "PUT",
      `/api/schedule/slot-settings/enterprises/${acme.id}`,
      {
        claimLimit: 2,
      },
    );
    expect(capped.statusCode).toBe(200);
    expect((await call(acme.rep, "GET", `${acme.base}/slots`)).json().claimLimit).toBe(2);
    expect((await call(globex.rep, "GET", `${globex.base}/slots`)).json().claimLimit).toBe(1);
    expect((await claim(acme, slots[0]!, await activity(acme))).statusCode).toBe(200);
    expect((await claim(acme, slots[1]!, await activity(acme))).statusCode).toBe(200);

    const listed = await call(manager, "GET", "/api/schedule/slot-settings/enterprises");
    expect(listed.json().companies).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: acme.id, claimLimit: 2 })]),
    );
    await call(manager, "PUT", `/api/schedule/slot-settings/enterprises/${acme.id}`, {
      claimLimit: null,
    });
    expect((await call(acme.rep, "GET", `${acme.base}/slots`)).json().claimLimit).toBe(1);
    expect(
      (
        await call(globex.rep, "PUT", `/api/schedule/slot-settings/enterprises/${globex.id}`, {
          claimLimit: 9,
        })
      ).statusCode,
    ).toBe(403);
  });
});

describe("staff slot assignment", () => {
  it("assigns, reassigns, clears and releases while keeping activities", async () => {
    const manager = await staff();
    const a = await company("Acme");
    const b = await company("Globex");
    const id = await slot(manager);
    const first = await activity(a);
    const second = await activity(b);
    const url = `/api/schedule/${id}/assignment`;
    expect(
      (await call(manager, "PUT", url, { enterpriseId: a.id, activityId: first })).statusCode,
    ).toBe(200);
    expect(
      (await call(manager, "PUT", url, { enterpriseId: b.id, activityId: second })).statusCode,
    ).toBe(200);
    expect(await stored(first)).toMatchObject({ enterprise_id: a.id, schedule_id: null });
    expect(await stored(second)).toMatchObject({ schedule_id: id });
    expect(
      (await call(manager, "PUT", url, { enterpriseId: b.id, activityId: null })).statusCode,
    ).toBe(200);
    expect(await stored(second)).toMatchObject({ schedule_id: null });
    expect((await item(id)).claimed_enterprise_id).toBe(b.id);
    expect((await call(manager, "PUT", url, { enterpriseId: null })).statusCode).toBe(200);
    expect((await item(id)).claimed_enterprise_id).toBeNull();
  });

  it("bypasses the cap and restricts access and invalid assignments", async () => {
    const manager = await staff();
    const a = await company("Acme");
    const b = await company("Globex");
    const one = await slot(manager);
    const two = await slot(manager);
    const other = await activity(b);
    await claim(a, one);
    const url = `/api/schedule/${two}/assignment`;
    expect((await call(manager, "PUT", url, { enterpriseId: a.id })).statusCode).toBe(200);
    const three = await slot(manager);
    await call(manager, "PUT", `/api/schedule/${one}/assignment`, { enterpriseId: null });
    expect((await claim(a, three)).statusCode).toBe(200);
    expect((await call(a.rep, "PUT", url, { enterpriseId: a.id })).statusCode).toBe(403);
    expect((await call(await createUser(), "PUT", url, { enterpriseId: a.id })).statusCode).toBe(
      403,
    );
    expect(
      (await call(manager, "PUT", url, { enterpriseId: a.id, activityId: other })).statusCode,
    ).toBe(404);
    const plain = await slot(manager, { sponsorSlot: false });
    expect(
      (await call(manager, "PUT", `/api/schedule/${plain}/assignment`, { enterpriseId: a.id }))
        .statusCode,
    ).toBe(404);
    await call(manager, "PUT", `/api/schedule/${one}/assignment`, {
      enterpriseId: b.id,
      activityId: other,
    });
    expect(
      (await call(manager, "PUT", url, { enterpriseId: b.id, activityId: other })).statusCode,
    ).toBe(409);
    expect((await item(two)).claimed_enterprise_id).toBe(a.id);
  });

  it("replays a staff assignment without repeating its audit", async () => {
    const manager = await staff();
    const a = await company("Acme");
    const id = await slot(manager);
    await expectIdempotentReplay(
      await getApp(),
      manager,
      {
        method: "PUT",
        url: `/api/schedule/${id}/assignment`,
        key: "staff-assignment",
        payload: { enterpriseId: a.id },
      },
      200,
      { entityType: "schedule", entityId: id, action: "slot_claim" },
    );
  });

  it("lists candidates and serializes concurrent assignments", async () => {
    const manager = await staff();
    const a = await company("Acme");
    const b = await company("Globex");
    const id = await slot(manager);
    const talk = await activity(a);
    const options = await call(manager, "GET", `/api/schedule/${id}/assignment-options`);
    expect(options.json().companies).toContainEqual({
      id: a.id,
      name: "Acme",
      activities: [
        {
          id: talk,
          title: "Rust at scale",
          scheduleId: null,
          content: expect.objectContaining({ title: "Rust at scale", speakers: [] }),
        },
      ],
    });
    expect((await call(a.rep, "GET", `/api/schedule/${id}/assignment-options`)).statusCode).toBe(
      403,
    );
    const results = await Promise.all(
      [a, b].map((c) =>
        call(manager, "PUT", `/api/schedule/${id}/assignment`, { enterpriseId: c.id }),
      ),
    );
    expect(results.map((r) => r.statusCode)).toEqual([200, 200]);
    expect([a.id, b.id]).toContain((await item(id)).claimed_enterprise_id);
  });
});
