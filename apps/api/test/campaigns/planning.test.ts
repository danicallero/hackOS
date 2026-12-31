import "./env.js";
import type { CampaignDeliveryDetail, CampaignOutgoing } from "@hackos/shared/campaigns";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, useTestApp } from "../helpers.js";
import { reason } from "./fixtures.js";
import type { Headers } from "./render-fixtures.js";
import { auditOf, scheduleWorld } from "./schedule-fixtures.js";

const getApp = useTestApp();
const world = scheduleWorld(getApp);
const { call, scheduled, ready, withDraft, detail, approve } = world;

const DAY = "2027-01-05";
const plan = (headers: Headers, path: string, plannedOn: string | null = DAY) =>
  call(headers, "PUT", `${path}/plan`, { plannedOn });
const list = async (headers: Headers, query = ""): Promise<number[]> => {
  const res = await call(headers, "GET", `/deliveries${query}`);
  expect(res.statusCode, res.body).toBe(200);
  return (res.json().items as CampaignOutgoing[]).map(({ id }) => id);
};
const campaigns = async () =>
  (await pool.query<{ total: number }>("SELECT count(*)::int AS total FROM campaigns")).rows[0]
    ?.total;

describe("the day something is meant to go out (#1420)", () => {
  it("puts a draft on its day of the event's clock, and takes it off again", async () => {
    await pool.query("UPDATE editions SET timezone = 'Europe/Madrid' WHERE is_current");
    const { headers, delivery, path } = await withDraft();
    const planned = await plan(headers, path);
    expect(planned.statusCode, planned.body).toBe(200);
    expect(planned.json()).toMatchObject({ plannedOn: DAY, revision: 1, status: "draft" });

    const from = "2027-01-04T23:00:00Z";
    expect(await list(headers, `?from=${from}&to=2027-01-05T23:00:00Z`)).toEqual([delivery.id]);
    expect(await list(headers, `?to=${from}`)).toEqual([]);
    expect(await list(headers, "?dated=false")).toEqual([]);

    expect((await plan(headers, path, null)).json()).toMatchObject({ plannedOn: null });
    expect(await list(headers)).toEqual([]);
    expect(await list(headers, "?dated=false")).toEqual([delivery.id]);
  });

  it("keeps the approval, and is audited once however often it is repeated (H53)", async () => {
    const { headers, delivery, path, approverHeaders } = await withDraft();
    await approve(approverHeaders, path);
    const answers = await Promise.all([1, 2, 3].map(() => plan(headers, path)));
    expect(answers.map(({ statusCode }) => statusCode)).toEqual([200, 200, 200]);
    expect(await detail(headers, path)).toMatchObject({ status: "approved", plannedOn: DAY });
    const entries = (await auditOf(delivery.id)).filter(({ action }) => action === "planned");
    expect(entries).toHaveLength(1);
  });

  it("gives way to the time it is scheduled at, which it cannot move", async () => {
    const { headers, path, deliveryId, last } = await scheduled();
    expect(reason(await plan(headers, path))).toBe("campaign_delivery_scheduled");
    const day = (await last())?.schedule.at.slice(0, 10);
    expect(await list(headers, `?from=${day}T00:00:00Z`)).toEqual([deliveryId]);
  });

  it("refuses what is canceled, what is no day and who cannot write", async () => {
    const { headers, path, approverHeaders } = await withDraft();
    expect((await plan(headers, path, "2027-02-30")).statusCode).toBe(400);
    expect((await plan(approverHeaders, path)).statusCode).toBe(403);
    await call(headers, "POST", `${path}/cancel`);
    expect(reason(await plan(headers, path))).toBe("campaign_delivery_canceled");
  });
});

describe("an email or a post on its own (#1420)", () => {
  const make = (headers: Headers, body: object) =>
    call(headers, "POST", "/deliveries", { kind: "email", name: "Hello", ...body });

  it("is created with its day, and what keeps its files, in one step", async () => {
    const { headers } = await withDraft();
    const res = await make(headers, { plannedOn: DAY });
    expect(res.statusCode, res.body).toBe(201);
    const made: CampaignDeliveryDetail = res.json();
    expect(made).toMatchObject({ kind: "email", name: "Hello", plannedOn: DAY, status: "draft" });
    expect((await call(headers, "GET", `/${made.campaignId}`)).json()).toMatchObject({
      ...{ name: "Hello", isTemplate: false },
    });
  });

  it("starts from another one, or becomes a template of it", async () => {
    const { headers, id, delivery } = await withDraft();
    const copyFrom = { campaignId: id, deliveryId: delivery.id };
    const copy = (await make(headers, { kind: "social", copyFrom, plannedOn: DAY })).json();
    expect(copy).toMatchObject({ plannedOn: DAY, post: { channel: { id: "account-x" } } });
    expect(copy.campaignId).not.toBe(id);
    const template = (await make(headers, { kind: "social", copyFrom, isTemplate: true })).json();
    expect(await list(headers, "?template=true&dated=any")).toEqual([template.id]);
    const path = `/${template.campaignId}/deliveries/${template.id}`;
    expect(reason(await plan(headers, path))).toBe("campaign_is_template");
  });

  it("leaves nothing behind when it cannot be created", async () => {
    const { headers, id, delivery } = await withDraft();
    const before = await campaigns();
    const copyFrom = { campaignId: id, deliveryId: delivery.id };
    // An email cannot start from a post.
    expect((await make(headers, { copyFrom })).statusCode).toBe(404);
    expect((await make(headers, { isTemplate: true, plannedOn: DAY })).statusCode).toBe(400);
    expect((await make(asUser(await createUser()), {})).statusCode).toBe(403);
    expect(await campaigns()).toBe(before);
  });

  it("is made once for a retried request", async () => {
    const { headers } = await withDraft();
    const before = (await campaigns()) ?? 0;
    const retried = { ...headers, "idempotency-key": "one-email" };
    const first = await make(retried, {});
    const second = await make(retried, {});
    expect(second.json()).toEqual(first.json());
    expect(await campaigns()).toBe(before + 1);
  });

  it("gives the day to everything a template has", async () => {
    const { headers, id } = await withDraft();
    const copy = await call(headers, "POST", `/${id}/copy`, { name: "Copy", plannedOn: DAY });
    const { items } = (await call(headers, "GET", `/${copy.json().id}/deliveries`)).json();
    expect(items).toMatchObject([{ plannedOn: DAY }]);
  });
});

describe("the list of everything (#1420)", () => {
  it("has what has a time and what has none, and the archived apart", async () => {
    const mail = await ready(1);
    const { headers, id, delivery } = await withDraft();
    expect(new Set(await list(headers, "?dated=any"))).toEqual(
      new Set([mail.deliveryId, delivery.id]),
    );
    await call(headers, "POST", `/${id}/archive`);
    expect(await list(headers, "?dated=any")).toEqual([mail.deliveryId]);
    expect(await list(headers, "?dated=any&archived=true")).toEqual([delivery.id]);

    const copy = await call(headers, "POST", `/${id}/copy`, { name: "Kept", isTemplate: true });
    await call(headers, "POST", `/${copy.json().id}/archive`);
    expect(await list(headers, "?dated=any&archived=true")).toEqual([delivery.id]);
    expect(await list(headers, "?dated=any&archived=true&template=any")).toHaveLength(2);
  });

  it("finds by every word of the name, without minding accents or wildcards", async () => {
    const { headers, delivery } = await withDraft();
    await plan(headers, `/${delivery.campaignId}/deliveries/${delivery.id}`);
    await pool.query("UPDATE campaign_deliveries SET name = 'Últimos días' WHERE id = $1", [
      delivery.id,
    ]);
    expect(await list(headers, "?dated=any&q=dias%20ultimos")).toEqual([delivery.id]);
    expect(await list(headers, "?q=dias")).toEqual([delivery.id]);
    expect(await list(headers, "?dated=any&q=dias%20retos")).toEqual([]);
    expect(await list(headers, "?dated=any&q=%25")).toEqual([]);
  });
});
