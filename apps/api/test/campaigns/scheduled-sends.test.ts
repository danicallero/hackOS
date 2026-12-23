import "./env.js";
import { instantToWallClock, wallClockToInstant } from "@hackos/shared/event-time";
import { afterEach, describe, expect, it, vi } from "vitest";
import { pool } from "../../src/db/pool.js";
import { assignRole, asUser, createUser, expectIdempotentReplay, useTestApp } from "../helpers.js";
import { agree, reason, whileCampaignIsLocked } from "./fixtures.js";
import { outbox } from "./mail-fixtures.js";
import {
  auditOf,
  closeEdition,
  inHours,
  makeDue,
  scheduleWorld,
  work,
} from "./schedule-fixtures.js";
import { createSender } from "./send-fixtures.js";

const getApp = useTestApp();
const world = scheduleWorld(getApp);
const { call, ready, detail, send, schedule, scheduled, withEmail, withApproved } = world;

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

describe("scheduling an email (H52, H53, #1420)", () => {
  it("keeps the instant and the zone apart from the approval and the send", async () => {
    const { sender, senderHeaders, headers, path, deliveryId, id } = await ready(2);
    expect(await detail(headers, path)).toMatchObject({ scheduledSend: null });
    const at = new Date(Date.now() + DAY).toISOString();
    const local = `${instantToWallClock(at, "Atlantic/Canary", true)}.${at.slice(20, 23)}`;
    const offset = wallClockToInstant(local.slice(0, 19), "Atlantic/Canary")?.startsWith(
      `${local.slice(0, 19)}`,
    )
      ? "+00:00"
      : "+01:00";
    const res = await schedule(senderHeaders, path, {
      ...{ recipients: 2, schedule: { at: `${local}${offset}`, timeZone: "Atlantic/Canary" } },
    });
    expect(res.statusCode, res.body).toBe(201);
    const saved = res.json();
    expect(saved).toEqual({
      ...{ id: expect.any(Number), revision: 3, status: "scheduled", error: null },
      schedule: { at, timeZone: "Atlantic/Canary" },
      author: { name: "Test User", surname: null },
      ...{ createdAt: expect.any(String), finishedAt: null },
    });
    expect(await detail(headers, path)).toMatchObject({
      ...{ status: "approved", revision: 3, send: null, scheduledSend: saved },
    });
    expect((await auditOf(deliveryId)).at(-1)).toMatchObject({
      ...{ actor_id: sender, action: "send_scheduled" },
      after: {
        ...{ campaignId: id, scheduledSendId: saved.id, revision: 3, recipients: 2 },
        schedule: { at, timeZone: "Atlantic/Canary" },
      },
    });
    await work();
    expect(await outbox()).toEqual([]);
  });

  it("needs what sending needs: approval, revision and the number of now", async () => {
    const { senderHeaders, path, roleId, deliveryId } = await ready(1);
    const refusals = async (change: Record<string, unknown>, at = path) =>
      (await schedule(senderHeaders, at, change)).json().error.details;
    expect(await refusals({ revision: 2 })).toEqual({
      ...{ code: "campaign_delivery_changed", revision: 3 },
    });
    const late = await createUser();
    await assignRole(late, roleId);
    await agree([late]);
    expect(await refusals({})).toEqual({
      ...{ code: "campaign_send_recipients_changed", recipients: 2 },
    });
    const draft = await withEmail();
    expect(await refusals({ revision: 2 }, draft.path)).toEqual({
      code: "campaign_delivery_not_approved",
    });
    const social = await withApproved();
    await call(social.approverHeaders, "POST", `${social.path}/withdraw-approval`);
    expect(await refusals({ revision: 3 }, social.path)).toEqual({
      code: "campaign_delivery_not_email",
    });
    expect(await refusals({}, `/${social.id}/deliveries/${deliveryId}`)).toEqual({
      code: "campaign_delivery_not_found",
    });
    await pool.query("UPDATE roles SET deleted_at = now() WHERE id = $1", [roleId]);
    expect(await refusals({})).toMatchObject({ code: "campaign_delivery_not_ready" });
    expect((await pool.query("SELECT 1 FROM campaign_scheduled_sends")).rows).toEqual([]);
  });

  it("needs campaigns:send, and never crosses to a review account", async () => {
    const { headers, approverHeaders, senderHeaders, sender, path, at, reschedule, cancel } =
      await scheduled();
    const body = { recipients: 1, schedule: inHours(3) };
    for (const [who, status] of [
      [{}, 401],
      [headers, 403],
      [approverHeaders, 403],
    ] as const) {
      expect((await schedule(who, path)).statusCode).toBe(status);
      expect((await call(who, "POST", `${at}/reschedule`, body)).statusCode).toBe(status);
      expect((await call(who, "POST", `${at}/cancel`)).statusCode).toBe(status);
    }
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [sender]);
    for (const res of [await schedule(senderHeaders, path), await reschedule(), await cancel()]) {
      expect(reason(res)).toBe("campaign_not_found");
    }
  });

  it("schedules once for a retried request and for two people at once", async () => {
    const { sender, senderHeaders, path, deliveryId, id } = await ready(1);
    const other = asUser(await createSender());
    const payload = { revision: 3, recipients: 1, schedule: inHours(1) };
    const results = await whileCampaignIsLocked(id, 2, () =>
      Promise.all([schedule(senderHeaders, path), schedule(other, path)]),
    );
    const refused = results.filter(({ statusCode }) => statusCode !== 201);
    expect(refused.map(reason)).toEqual(["campaign_delivery_scheduled"]);
    await pool.query("DELETE FROM campaign_scheduled_sends");
    await pool.query("DELETE FROM audit_log WHERE action = 'send_scheduled'");
    await expectIdempotentReplay(
      await getApp(),
      sender,
      {
        ...{ method: "POST", url: `/api/campaigns${path}/scheduled-sends`, key: "schedule-1" },
        payload,
      },
      201,
      { entityType: "campaign_delivery", entityId: deliveryId, action: "send_scheduled" },
    );
  });
});

describe("the time of a schedule (#1420)", () => {
  afterEach(() => vi.useRealTimers());
  const setClock = (now: string) => vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) });

  it("refuses what is not an instant with a zone", async () => {
    const { senderHeaders, path } = await ready(1);
    const { at } = inHours(48);
    for (const bad of [
      { at: at.slice(0, 19), timeZone: "Europe/Madrid" },
      { at: "2027-02-30T10:00:00Z", timeZone: "Europe/Madrid" },
      { at: `${at.slice(0, 19)}+25:00`, timeZone: "Europe/Madrid" },
      { at, timeZone: "Europe/Atlantis" },
      { at, timeZone: "+02:00" },
      { at, timeZone: "" },
      { at },
      null,
    ]) {
      const res = await schedule(senderHeaders, path, { schedule: bad });
      expect(res.statusCode, JSON.stringify(bad)).toBe(400);
    }
  });

  it("takes from the next moment to exactly 90 days, across a change of the clocks", async () => {
    const { senderHeaders, path } = await ready(1);
    const now = Date.parse("2027-02-01T09:00:00.000Z");
    setClock("2027-02-01T09:00:00.000Z");
    const at = (ms: number) =>
      schedule(senderHeaders, path, {
        schedule: { at: new Date(now + ms).toISOString(), timeZone: "Europe/Madrid" },
      });
    expect(reason(await at(-1))).toBe("campaign_schedule_past");
    expect(reason(await at(0))).toBe("campaign_schedule_past");
    expect((await at(90 * DAY + 1)).json().error.details).toEqual({
      ...{ code: "campaign_schedule_too_far", maxDays: 90 },
    });
    const last = await at(90 * DAY);
    expect(last.statusCode, last.body).toBe(201);
    // 10:00 in winter time, 11:00 in summer time: days of 24 hours, not of the calendar.
    expect(instantToWallClock(last.json().schedule.at, "Europe/Madrid")).toBe("2027-05-02T11:00");
  });

  it("tells apart the two times a clock shows the same hour, and has no hour that is skipped", async () => {
    const zone = "Europe/Madrid";
    const { senderHeaders, path } = await ready(1);
    const save = async (at: string) => {
      const res = await schedule(senderHeaders, path, { schedule: { at, timeZone: zone } });
      expect(res.statusCode, res.body).toBe(201);
      await pool.query("DELETE FROM campaign_scheduled_sends");
      return res.json().schedule.at as string;
    };
    setClock("2027-10-30T09:00:00Z");
    const summer = await save("2027-10-31T02:30:00+02:00");
    const winter = await save("2027-10-31T02:30:00+01:00");
    expect([summer, winter]).toEqual(["2027-10-31T00:30:00.000Z", "2027-10-31T01:30:00.000Z"]);
    expect([summer, winter].map((at) => instantToWallClock(at, zone))).toEqual([
      ...["2027-10-31T02:30", "2027-10-31T02:30"],
    ]);
    setClock("2027-03-27T09:00:00Z");
    // The clock jumps from 02:00 to 03:00, so whoever types 02:30 gets 03:30 and sees it.
    const skipped = await save(wallClockToInstant("2027-03-28T02:30", zone) as string);
    expect(instantToWallClock(skipped, zone)).toBe("2027-03-28T03:30");
  });
});

describe("a delivery with a schedule (H53, #1420)", () => {
  it("does not change, get sent or be scheduled again until it is canceled", async () => {
    const context = await scheduled();
    const { headers, approverHeaders, senderHeaders, path, cancel } = context;
    const before = await detail(headers, path);
    for (const res of [
      await call(headers, "PATCH", path, { basedOn: 3, name: "Late" }),
      await call(headers, "PATCH", path, { basedOn: 3, audience: null }),
      await call(approverHeaders, "POST", `${path}/withdraw-approval`),
      await call(headers, "POST", `${path}/cancel`),
      await send(senderHeaders, path, 1),
      await schedule(senderHeaders, path),
    ]) {
      expect([res.statusCode, reason(res)]).toEqual([409, "campaign_delivery_scheduled"]);
    }
    expect(await detail(headers, path)).toEqual(before);
    expect((await cancel()).json()).toMatchObject({ status: "canceled", error: null });
    expect((await send(senderHeaders, path, 1)).statusCode).toBe(202);
  });

  it("can be edited after canceling, and scheduled again", async () => {
    const { headers, approverHeaders, senderHeaders, path, cancel, last } = await scheduled();
    await cancel();
    const edited = await call(headers, "PATCH", path, { basedOn: 3, name: "Late" });
    expect(edited.json()).toMatchObject({ status: "draft", revision: 4 });
    expect(await last()).toMatchObject({ status: "canceled", revision: 3 });
    await world.approve(approverHeaders, path, 4);
    expect((await schedule(senderHeaders, path, { revision: 5 })).statusCode).toBe(201);
    expect(await last()).toMatchObject({ status: "scheduled", revision: 5 });
  });

  it("moves with a new confirmation, in the name of whoever moves it", async () => {
    const { at, sender, scheduledSendId, deliveryId, id, roleId, reschedule } = await scheduled();
    const other = await createSender();
    const moved = inHours(5);
    const late = await createUser();
    await assignRole(late, roleId);
    await agree([late]);
    expect(reason(await reschedule())).toBe("campaign_send_recipients_changed");
    expect(reason(await reschedule({ recipients: 2, schedule: inHours(-1) }))).toBe(
      "campaign_schedule_past",
    );
    const res = await call(asUser(other), "POST", `${at}/reschedule`, {
      ...{ recipients: 2, schedule: { ...moved, timeZone: "UTC" } },
    });
    expect(res.json()).toMatchObject({
      ...{ id: scheduledSendId, status: "scheduled" },
      schedule: { at: moved.at, timeZone: "UTC" },
    });
    const { rows } = await pool.query(
      "SELECT scheduled_by, confirmed_recipients FROM campaign_scheduled_sends",
    );
    expect(rows).toEqual([{ scheduled_by: other, confirmed_recipients: 2 }]);
    expect((await auditOf(deliveryId)).at(-1)).toMatchObject({
      ...{ actor_id: other, action: "send_rescheduled" },
      before: { schedule: { timeZone: "Europe/Madrid" } },
      after: { campaignId: id, scheduledSendId, recipients: 2, schedule: { timeZone: "UTC" } },
    });
    expect(sender).not.toBe(other);
  });

  it("is not moved while it could not go out", async () => {
    const { reschedule, cancel, roleId } = await scheduled();
    await pool.query("UPDATE roles SET deleted_at = now() WHERE id = $1", [roleId]);
    expect(reason(await reschedule())).toBe("campaign_delivery_not_ready");
    expect((await cancel()).json().status).toBe("canceled");
  });

  it("is canceled once, and then cannot be moved", async () => {
    const { cancel, reschedule, path, sender, senderHeaders, deliveryId, id, scheduledSendId } =
      await scheduled();
    const first = (await cancel()).json();
    expect((await cancel()).json()).toEqual(first);
    const canceled = (await auditOf(deliveryId)).filter(
      ({ action }) => action === "send_schedule_canceled",
    );
    expect(canceled).toEqual([expect.objectContaining({ actor_id: sender })]);
    expect((await reschedule()).json().error.details).toEqual({
      ...{ code: "campaign_send_not_scheduled", status: "canceled" },
    });
    const { rows } = await pool.query(
      "INSERT INTO campaign_deliveries (campaign_id, kind, name) VALUES ($1, 'email', 'B') RETURNING id",
      [id],
    );
    for (const wrong of [
      `${path}/scheduled-sends/999999`,
      `/${id}/deliveries/${rows[0].id}/scheduled-sends/${scheduledSendId}`,
    ]) {
      const res = await call(senderHeaders, "POST", `${wrong}/cancel`);
      expect([res.statusCode, reason(res)]).toEqual([404, "campaign_scheduled_send_not_found"]);
    }
    // Canceling the old one again leaves the new one alone.
    expect((await schedule(senderHeaders, path)).statusCode).toBe(201);
    expect((await cancel()).json()).toEqual(first);
    expect((await detail(senderHeaders, path)).scheduledSend).toMatchObject({
      status: "scheduled",
    });
  });

  it("loses it when the campaign is archived, and restoring does not bring it back", async () => {
    const { headers, id, deliveryId, last } = await scheduled();
    await call(headers, "POST", `/${id}/archive`);
    await call(headers, "POST", `/${id}/restore`);
    expect(await last()).toMatchObject({ status: "canceled", error: "campaign_archived" });
    expect((await auditOf(deliveryId)).at(-1)).toMatchObject({ action: "send_schedule_canceled" });
    await makeDue();
    await work();
    expect(await outbox()).toEqual([]);
  });

  it("is listed with its campaign, the next one first", async () => {
    const { headers, id, path, senderHeaders, deliveryId } = await scheduled();
    const { rows } = await pool.query(
      `INSERT INTO campaign_deliveries (campaign_id, kind, name) VALUES
         ($1, 'email', 'Later'), ($1, 'email', 'Never') RETURNING id`,
      [id],
    );
    const [later, never] = rows.map((row) => row.id as number);
    await pool.query(
      `INSERT INTO campaign_scheduled_sends
         (delivery_id, revision, send_at, time_zone, confirmed_recipients)
       VALUES ($1, 1, now() + interval '9 hours', 'UTC', 1)`,
      [later],
    );
    const list = async (query: string) => {
      const body = (await call(headers, "GET", `/${id}/deliveries${query}`)).json();
      return [body.items.map((item: { id: number }) => item.id), body.total];
    };
    expect(await list("?scheduled=true")).toEqual([[deliveryId, later], 2]);
    expect(await list("?scheduled=true&limit=1&offset=1")).toEqual([[later], 2]);
    expect(await list("?scheduled=false")).toEqual([[never], 1]);
    expect(await list("")).toEqual([[never, later, deliveryId], 3]);
    const { items } = (await call(headers, "GET", `/${id}/deliveries?scheduled=true`)).json();
    expect(items[0].scheduledSend).toEqual((await detail(senderHeaders, path)).scheduledSend);
    expect((await call(headers, "GET", `/${id}/deliveries?scheduled=1`)).statusCode).toBe(400);
  });

  it("cannot be scheduled, moved or canceled in a closed edition", async () => {
    const { senderHeaders, path, reschedule, cancel } = await scheduled();
    await closeEdition();
    for (const res of [await reschedule(), await cancel(), await schedule(senderHeaders, path)]) {
      expect([res.statusCode, res.json().error.code]).toEqual([409, "edition_closed"]);
    }
  });

  it("stays as it ended in the database", async () => {
    const { cancel } = await scheduled();
    const change = (set: string) => pool.query(`UPDATE campaign_scheduled_sends SET ${set}`);
    const again = pool.query(
      `INSERT INTO campaign_scheduled_sends
         (delivery_id, revision, send_at, time_zone, confirmed_recipients)
       SELECT delivery_id, 3, send_at, 'UTC', 1 FROM campaign_scheduled_sends`,
    );
    await expect(again).rejects.toMatchObject({ code: "23505" });
    await expect(change("revision = 9")).rejects.toMatchObject({ code: "55006" });
    await cancel();
    await expect(change("status = 'scheduled', finished_at = NULL")).rejects.toMatchObject({
      code: "55006",
    });
    await expect(change("send_at = now()")).rejects.toMatchObject({ code: "55006" });
  });
});
