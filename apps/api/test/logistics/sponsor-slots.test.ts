import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool, withTransaction } from "../../src/db/pool.js";
import {
  asUser,
  createUser,
  createUserWithCapabilities,
  expectIdempotentReplay,
  useTestApp,
} from "../helpers.js";

/** H68, H69 */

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

const PHOTO = "a".repeat(32);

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

describe("sponsor slots and activities", () => {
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
    expect(res.json().claimsLeft).toBe(1);
    expect(res.json().representatives).toEqual([{ userId: globex.rep, name: "Globex rep" }]);
    const byId = new Map(res.json().slots.map((s: { id: number }) => [s.id, s]));
    expect(byId.get(taken)).toEqual({
      id: taken,
      ...window,
      location: "Aula 1",
      locationI18n: null,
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
    await pool.query(`UPDATE enterprises SET slot_claim_limit = 2 WHERE id = $1`, [acme.id]);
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

    // H53: the audit log is the only record of these changes, so it names the activity.
    const { rows: audited } = await pool.query(
      `SELECT action, before, after FROM audit_log
        WHERE entity_type = 'schedule' AND entity_id = $1::text AND action LIKE 'slot_%'
          AND action <> 'slot_claim' ORDER BY id`,
      [slotId],
    );
    expect(audited).toEqual([
      expect.objectContaining({
        action: "slot_place",
        after: { enterpriseId: acme.id, activityId: first },
      }),
      {
        action: "slot_place",
        before: { activityId: first },
        after: { enterpriseId: acme.id, activityId: second },
      },
      expect.objectContaining({
        action: "slot_release",
        before: { enterpriseId: acme.id, activityId: second },
      }),
    ]);
    expect((await pool.query("SELECT 1 FROM sponsor_activity_versions")).rowCount).toBe(0);
  });

  it("keeps activity and schedule item in sync both ways, translations included", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    const slotId = await slot(manager);
    const talk = await activity(acme);
    await claim(acme, slotId, talk);

    await call(manager, "PUT", `/api/schedule/${slotId}/translations`, {
      translations: { gl: { title: "Rust a escala" } },
    });
    expect((await stored(talk)).title_i18n).toMatchObject({ gl: "Rust a escala" });
    await call(manager, "PATCH", `/api/schedule/${slotId}`, { guestSpeakers: ["Ada Guest"] });
    expect((await stored(talk)).guest_speakers).toEqual(["Ada Guest"]);

    const edit = await call(acme.rep, "PATCH", `${acme.base}/activities/${talk}`, {
      title: "Rust in production",
    });
    expect(edit.statusCode).toBe(200);
    const row = await item(slotId);
    expect(row).toMatchObject({ title: "Rust in production", location: "Aula 1" });
    expect(row.title_i18n).toEqual({});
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
    const { rows } = await pool.query(
      `SELECT before FROM audit_log
        WHERE entity_type = 'schedule' AND entity_id = $1::text AND action = 'delete'`,
      [slotId],
    );
    expect(rows[0].before).toMatchObject({ sponsorActivityId: talk });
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

    // Only the previous release writes versions; what it left must still be erased.
    await pool.query(
      `INSERT INTO sponsor_activity_versions (activity_id, editor_id, action, snapshot)
       VALUES ($1, $2, 'create', jsonb_build_object('speaker_user_ids', jsonb_build_array($2::int)))`,
      [talk, leaver],
    );

    const { scrubRelationships } = await import("../../src/modules/account-removal/scrub.js");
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

  it("books a slot and writes the talk in one step, or does neither", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    const globex = await company("Globex");
    const slotId = await slot(manager);

    const results = await Promise.all(
      [acme, globex].map((c) =>
        call(c.rep, "POST", `${c.base}/activities`, { title: `${c.id} talk`, scheduleId: slotId }),
      ),
    );

    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect(results.find((r) => r.statusCode === 409)?.json().error.details.code).toBe(
      "sponsor_slot_taken",
    );
    const { rows } = await pool.query(`SELECT enterprise_id, schedule_id FROM sponsor_activities`);
    const winner = results[0]?.statusCode === 200 ? acme : globex;
    expect(rows).toEqual([{ enterprise_id: winner.id, schedule_id: slotId }]);
    expect(await item(slotId)).toMatchObject({
      title: `${winner.id} talk`,
      claimed_enterprise_id: winner.id,
    });
    expect((await call(winner.rep, "GET", `${winner.base}/slots`)).json().claimsLeft).toBe(0);

    const plain = await slot(manager, { sponsorSlot: false });
    const loser = winner === acme ? globex : acme;
    const notSlot = await call(loser.rep, "POST", `${loser.base}/activities`, {
      title: "Nope",
      scheduleId: plain,
    });
    expect(notSlot.statusCode).toBe(404);
    expect((await pool.query(`SELECT 1 FROM sponsor_activities`)).rowCount).toBe(1);
  });

  it("fills a slot the company already held without spending another claim", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    const slotId = await slot(manager);
    await claim(acme, slotId);

    const res = await call(acme.rep, "POST", `${acme.base}/activities`, {
      title: "Written later",
      scheduleId: slotId,
    });

    expect(res.statusCode).toBe(200);
    expect((await item(slotId)).title).toBe("Written later");
    const claims = await pool.query(`SELECT 1 FROM audit_log WHERE action = 'slot_claim'`);
    expect(claims.rowCount).toBe(1);
  });

  it("moves a talk to another slot at the cap, saving the edit with it", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    const from = await slot(manager);
    const to = await slot(manager, { title: "Second slot", location: "Aula 2" });
    const talk = await activity(acme, { scheduleId: from });

    const move = await call(acme.rep, "PATCH", `${acme.base}/activities/${talk}`, {
      title: "Rust, later",
      scheduleId: to,
    });

    expect(move.statusCode).toBe(200);
    expect(await item(from)).toMatchObject({
      title: "Sponsor talk",
      claimed_enterprise_id: null,
      slot_template: null,
    });
    expect(await item(to)).toMatchObject({
      title: "Rust, later",
      location: "Aula 2",
      claimed_enterprise_id: acme.id,
    });
    expect(await stored(talk)).toMatchObject({ schedule_id: to, title: "Rust, later" });
    const { rows } = await pool.query(
      `SELECT action, entity_id FROM audit_log WHERE action LIKE 'slot_%' ORDER BY id`,
    );
    expect(rows.slice(2).map((r) => [r.action, Number(r.entity_id)])).toEqual([
      ["slot_release", from],
      ["slot_claim", to],
      ["slot_place", to],
    ]);
  });

  it("keeps the talk where it was when the new slot is taken", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    const globex = await company("Globex");
    const from = await slot(manager);
    const to = await slot(manager);
    const talk = await activity(acme, { scheduleId: from });
    await claim(globex, to);

    const move = await call(acme.rep, "PATCH", `${acme.base}/activities/${talk}`, {
      title: "Lost edit",
      scheduleId: to,
    });

    expect(move.statusCode).toBe(409);
    expect(move.json().error.details.code).toBe("sponsor_slot_taken");
    expect(await stored(talk)).toMatchObject({ schedule_id: from, title: "Rust at scale" });
    expect((await item(from)).claimed_enterprise_id).toBe(acme.id);
  });

  it("lets two companies race for each other's slots without deadlocking", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    const globex = await company("Globex");
    const one = await slot(manager);
    const two = await slot(manager);
    const talks = [
      await activity(acme, { scheduleId: one }),
      await activity(globex, { scheduleId: two }),
    ];

    const results = await Promise.all([
      call(acme.rep, "PATCH", `${acme.base}/activities/${talks[0]}`, { scheduleId: two }),
      call(globex.rep, "PATCH", `${globex.base}/activities/${talks[1]}`, { scheduleId: one }),
    ]);

    expect(results.map((r) => r.statusCode)).toEqual([409, 409]);
    expect((await stored(talks[0]!)).schedule_id).toBe(one);
    expect((await stored(talks[1]!)).schedule_id).toBe(two);
  });

  it("gives an unplaced talk a slot only while the company has claims left", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    const [one, two] = [await slot(manager), await slot(manager)];
    const talk = await activity(acme);
    await claim(acme, one);
    const url = `${acme.base}/activities/${talk}`;

    const capped = await call(acme.rep, "PATCH", url, { scheduleId: two });
    expect(capped.statusCode).toBe(409);
    expect(capped.json().error.details.code).toBe("sponsor_slot_limit");

    await call(acme.rep, "POST", `${acme.base}/slots/${one}/release`);
    expect((await call(acme.rep, "PATCH", url, { scheduleId: two })).statusCode).toBe(200);
    expect((await stored(talk)).schedule_id).toBe(two);
  });

  it("keeps a slot staff gave outside the cap when its talk moves", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    const [given, other, extra] = [await slot(manager), await slot(manager), await slot(manager)];
    const talk = await activity(acme);
    await call(manager, "PUT", `/api/schedule/${given}/assignment`, {
      enterpriseId: acme.id,
      activityId: talk,
    });

    await call(acme.rep, "PATCH", `${acme.base}/activities/${talk}`, { scheduleId: other });

    expect((await item(other)).claimed_enterprise_id).toBe(acme.id);
    expect((await call(acme.rep, "GET", `${acme.base}/slots`)).json().claimsLeft).toBe(1);
    expect((await claim(acme, extra)).statusCode).toBe(200);
  });

  it("replays a move without repeating it", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    const [from, to] = [await slot(manager), await slot(manager)];
    const talk = await activity(acme, { scheduleId: from });

    await expectIdempotentReplay(
      await getApp(),
      acme.rep,
      {
        method: "PATCH",
        url: `${acme.base}/activities/${talk}`,
        key: "move-1",
        payload: { scheduleId: to },
      },
      200,
      { entityType: "schedule", entityId: to, action: "slot_claim" },
    );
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
    expect((await call(acme.rep, "GET", `${acme.base}/slots`)).json().claimsLeft).toBe(2);
    expect((await call(globex.rep, "GET", `${globex.base}/slots`)).json().claimsLeft).toBe(1);
    expect((await claim(acme, slots[0]!, await activity(acme))).statusCode).toBe(200);
    expect((await claim(acme, slots[1]!, await activity(acme))).statusCode).toBe(200);

    const listed = await call(manager, "GET", "/api/schedule/slot-settings/enterprises");
    expect(listed.json().companies).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: acme.id, claimLimit: 2 })]),
    );
    await call(manager, "PUT", `/api/schedule/slot-settings/enterprises/${acme.id}`, {
      claimLimit: null,
    });
    await call(acme.rep, "POST", `${acme.base}/slots/${slots[1]}/release`);
    expect((await call(acme.rep, "GET", `${acme.base}/slots`)).json().claimsLeft).toBe(0);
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
    const talk = await activity(a, { speakerUserIds: [a.rep] });
    await pool.query(`UPDATE users SET photo_key = $2, photo_updated_at = now() WHERE id = $1`, [
      a.rep,
      `profiles/${a.rep}/photo/${PHOTO}.png`,
    ]);
    const options = await call(manager, "GET", `/api/schedule/${id}/assignment-options`);
    expect(options.json().companies).toContainEqual({
      id: a.id,
      name: "Acme",
      activities: [
        {
          id: talk,
          title: "Rust at scale",
          scheduleId: null,
          content: expect.objectContaining({
            title: "Rust at scale",
            speakers: [
              expect.objectContaining({
                userId: a.rep,
                photoUrl: `/api/users/${a.rep}/photo?v=${PHOTO.slice(0, 12)}`,
              }),
            ],
          }),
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

describe("the organisation's view of slots and activities", () => {
  const overview = (as: number) => call(as, "GET", "/api/schedule/sponsor-slots");

  it("shows every company's hours and talks, placed or not", async () => {
    const manager = await staff();
    const [acme, globex] = [await company("Acme"), await company("Globex")];
    const [taken, free] = [await slot(manager), await slot(manager, { title: "Open talk" })];
    const placed = await activity(acme);
    const waiting = await activity(globex, { title: "Still looking for a time" });
    await claim(acme, taken, placed);

    const sponsors = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    for (const actor of [manager, sponsors]) {
      const res = await overview(actor);
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.slots).toMatchObject([
        {
          id: taken,
          claimedBy: { id: acme.id, name: "Acme" },
          content: { title: "Rust at scale", activityId: placed },
        },
        { id: free, claimedBy: null, content: { title: "Open talk", activityId: null } },
      ]);
      expect(body.activities).toMatchObject([
        { id: placed, scheduleId: taken, enterprise: { id: acme.id, name: "Acme" } },
        { id: waiting, scheduleId: null, enterprise: { id: globex.id, name: "Globex" } },
      ]);
    }
  });

  it("refuses representatives and read-only schedule holders", async () => {
    const acme = await company("Acme");
    const reader = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_READ]);
    for (const actor of [acme.rep, reader]) expect((await overview(actor)).statusCode).toBe(403);
  });

  it("leaves out what a review-fixture company wrote", async () => {
    const manager = await staff();
    const demo = await company("Demo");
    const slotId = await slot(manager);
    await claim(demo, slotId, await activity(demo));
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [demo.rep]);

    const body = (await overview(manager)).json();
    expect(body.activities).toEqual([]);
    expect(body.slots).toMatchObject([{ id: slotId, content: null }]);
  });
});

/** H68, H69 */
describe("talk drafts, before they have an hour", () => {
  const organiser = () =>
    createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE, CAPABILITIES.SCHEDULE_MANAGE]);
  const limitTo = (id: number, limit: number) =>
    pool.query(`UPDATE enterprises SET slot_claim_limit = $2 WHERE id = $1`, [id, limit]);
  const workspace = async (as: number, base: string) =>
    (await call(as, "GET", `${base}/slots`)).json();

  it("writes, edits and deletes a draft with no hours at all, audited", async () => {
    const acme = await company("Acme");
    const draft = await activity(acme);

    const edited = await call(acme.rep, "PATCH", `${acme.base}/activities/${draft}`, {
      title: "Rust, rewritten",
    });
    expect(edited.statusCode).toBe(200);
    expect(await stored(draft)).toMatchObject({ title: "Rust, rewritten", schedule_id: null });
    expect((await call(acme.rep, "DELETE", `${acme.base}/activities/${draft}`)).statusCode).toBe(
      200,
    );
    expect(await stored(draft)).toBeUndefined();
    const { rows } = await pool.query(
      `SELECT action, actor_id FROM audit_log WHERE entity_type = 'sponsor_activity' ORDER BY id`,
    );
    expect(rows).toEqual(
      ["create", "update", "delete"].map((action) => ({ action, actor_id: acme.rep })),
    );
  });

  it("files a new talk under the language the client names, else the account's (H50)", async () => {
    const [acme, globex] = [await company("Acme"), await company("Globex")];
    await pool.query(`UPDATE users SET language = 'es' WHERE id = ANY($1)`, [
      [acme.rep, globex.rep],
    ]);
    const named = await activity(acme, { titleLanguage: "en" });
    const unnamed = await activity(globex);
    expect(await stored(named)).toMatchObject({ primary_language: "en" });
    expect(await stored(unnamed)).toMatchObject({ primary_language: "es" });
  });

  it("spends no booking on a draft, which still needs one for its hour", async () => {
    const manager = await staff();
    const acme = await company("Acme");
    const [first, second] = [await slot(manager), await slot(manager)];
    await limitTo(acme.id, 2);
    const drafts = [await activity(acme), await activity(acme)];
    expect(await workspace(acme.rep, acme.base)).toMatchObject({ claimsLeft: 2, talksLeft: 0 });
    await limitTo(acme.id, 1);

    const book = (draft: number, scheduleId: number) =>
      call(acme.rep, "PATCH", `${acme.base}/activities/${draft}`, { scheduleId });
    expect((await book(drafts[0]!, first)).statusCode).toBe(200);
    expect((await workspace(acme.rep, acme.base)).claimsLeft).toBe(0);
    const refused = await book(drafts[1]!, second);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.details.code).toBe("sponsor_slot_limit");
    expect((await stored(drafts[1]!)).schedule_id).toBeNull();
  });

  it("never lets a company have more talks than hours it can hold, drafts included", async () => {
    const boss = await organiser();
    const acme = await company("Acme");
    const [own, given] = [await slot(boss), await slot(boss)];
    const create = (as: number, payload: object = {}) =>
      call(as, "POST", `${acme.base}/activities`, { title: "One more", ...payload });

    const race = await Promise.all([create(acme.rep), create(acme.rep)]);
    expect(race.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    const refused = await create(boss);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.details.code).toBe("sponsor_activity_limit");
    const draft = race.find((r) => r.statusCode === 200)!.json().id as number;
    await claim(acme, own, draft);
    expect((await create(acme.rep)).statusCode).toBe(409);
    expect((await pool.query(`SELECT 1 FROM sponsor_activities`)).rowCount).toBe(1);

    // An hour staff give brings room for its own talk.
    expect((await create(boss, { scheduleId: given })).statusCode).toBe(200);
    expect((await create(acme.rep)).statusCode).toBe(409);
    expect((await workspace(acme.rep, acme.base)).talksLeft).toBe(0);
  });

  it("gives one winner when two companies place a draft in the same hour", async () => {
    const manager = await staff();
    const [acme, globex] = [await company("Acme"), await company("Globex")];
    const slotId = await slot(manager);
    const drafts = [await activity(acme), await activity(globex)];

    const results = await Promise.all(
      [acme, globex].map((c, index) =>
        call(c.rep, "PATCH", `${c.base}/activities/${drafts[index]}`, {
          title: `Edited ${index}`,
          scheduleId: slotId,
        }),
      ),
    );

    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    const winner = results[0]!.statusCode === 200 ? 0 : 1;
    expect((await stored(drafts[winner]!)).schedule_id).toBe(slotId);
    expect(await stored(drafts[1 - winner]!)).toMatchObject({
      schedule_id: null,
      title: "Rust at scale",
    });
  });

  it("keeps a draft out of other companies' reach and of every public read", async () => {
    const manager = await staff();
    const [acme, globex] = [await company("Acme"), await company("Globex")];
    const slotId = await slot(manager);
    await pool.query(
      `INSERT INTO sponsor_page_instructions (page_key, shared) VALUES ('schedule', true)`,
    );
    const title = "Unannounced launch";
    const draft = await activity(acme, { title });

    const reads = [
      [globex.rep, "/api/sponsor-activities"],
      [globex.rep, `/api/sponsor-activities?enterpriseId=${globex.id}`],
      [globex.rep, `${globex.base}/slots`],
      [globex.rep, `${globex.base}/activities`],
      [globex.rep, "/api/public/activities"],
      [manager, "/api/schedule"],
    ] as const;
    for (const [as, url] of reads) {
      const res = await call(as, "GET", url);
      expect(res.statusCode, url).toBe(200);
      expect(res.body, url).not.toContain(title);
    }
    const target = `${acme.base}/activities/${draft}`;
    for (const res of [
      await call(globex.rep, "GET", `${acme.base}/activities`),
      await call(globex.rep, "POST", `${acme.base}/activities`, { title: "Not ours" }),
      await call(globex.rep, "PATCH", target, { title: "Changed" }),
      await call(globex.rep, "DELETE", target),
    ])
      expect(res.statusCode).toBe(403);
    expect(
      (await call(globex.rep, "PATCH", `${globex.base}/activities/${draft}`, { title: "x" }))
        .statusCode,
    ).toBe(404);
    expect((await pool.query(`SELECT 1 FROM notification_outbox`)).rowCount).toBe(0);

    await claim(acme, slotId, draft);
    const shared = await call(globex.rep, "GET", "/api/sponsor-activities");
    expect(shared.json().activities).toMatchObject([{ id: draft, title }]);
  });

  it("lets an organiser write a company's talk and place it outside the cap", async () => {
    const boss = await organiser();
    const acme = await company("Acme");
    const [first, second, third] = [await slot(boss), await slot(boss), await slot(boss)];
    await activity(acme, { scheduleId: first });
    await limitTo(acme.id, 2);

    const created = await call(boss, "POST", `${acme.base}/activities`, {
      title: "Written by the organisation",
      speakerUserIds: [acme.rep],
    });
    expect(created.statusCode).toBe(200);
    await limitTo(acme.id, 1);
    const talk = created.json().id as number;
    const patch = (payload: object) =>
      call(boss, "PATCH", `${acme.base}/activities/${talk}`, payload);
    expect((await patch({ type: "workshop", scheduleId: second })).statusCode).toBe(200);
    expect((await patch({ title: "Moved", scheduleId: third })).statusCode).toBe(200);

    expect(await item(second)).toMatchObject({ claimed_enterprise_id: null });
    expect(await item(third)).toMatchObject({
      title: "Moved",
      type: "workshop",
      claimed_enterprise_id: acme.id,
      slot_template: { staffAssigned: true },
    });
    const { rows } = await pool.query(
      `SELECT action FROM audit_log
        WHERE actor_id = $1 AND entity_type = 'sponsor_activity' ORDER BY id`,
      [boss],
    );
    expect(rows.map((row) => row.action)).toEqual(["create", "update", "update"]);
  });

  it("holds a sponsor manager who does not assign hours to the company's cap", async () => {
    const manager = await staff();
    const sponsors = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const acme = await company("Acme");
    const [first, second] = [await slot(manager), await slot(manager)];
    await activity(acme, { scheduleId: first });
    const res = await call(sponsors, "POST", `${acme.base}/activities`, {
      title: "One more",
      scheduleId: second,
    });
    expect(res.statusCode).toBe(409);
    const alone = await call(manager, "POST", `${acme.base}/activities`, { title: "No" });
    expect(alone.statusCode).toBe(403);
  });

  it("lists the companies an organiser may write for, with who can speak", async () => {
    const boss = await organiser();
    const sponsors = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const acme = await company("Acme");
    await company("Globex");
    await activity(acme, { scheduleId: await slot(boss) });
    const companies = async (as: number) =>
      (await call(as, "GET", "/api/schedule/sponsor-slots")).json().companies;

    expect(await companies(sponsors)).toMatchObject([
      {
        id: acme.id,
        name: "Acme",
        claimsLeft: 0,
        talksLeft: 0,
        representatives: [{ userId: acme.rep }],
      },
      { name: "Globex", claimsLeft: 1 },
    ]);
    expect(await companies(boss)).toMatchObject([{ claimsLeft: null }, { claimsLeft: null }]);
    expect(await companies(await staff())).toEqual([]);
  });
});
