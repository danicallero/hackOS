import "./env.js";
import type { CampaignOutgoing } from "@hackos/shared/campaigns";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { scoped, setup } from "../edition-fixtures.js";
import { asUser, createUser, useTestApp } from "../helpers.js";
import type { Headers } from "./render-fixtures.js";
import { force, scheduleWorld } from "./schedule-fixtures.js";

const getApp = useTestApp();
const world = scheduleWorld(getApp);
const { call, create, createCampaign, scheduled, withDraft, producerWithPiece } = world;

const list = async (headers: Headers, query = "") => {
  const res = await call(headers, "GET", `/deliveries${query}`);
  expect(res.statusCode, res.body).toBe(200);
  const { items, total }: { items: CampaignOutgoing[]; total: number } = res.json();
  return { items, total, ids: items.map(({ id }) => id) };
};

const failSchedule = (deliveryId: number) =>
  force(`UPDATE campaign_scheduled_sends SET status = 'failed', error = 'test', finished_at = now()
          WHERE delivery_id = ${deliveryId}`);

describe("what goes out in every campaign (#1420)", () => {
  it("puts together the campaigns of the edition, the ones with a time apart", async () => {
    const mail = await scheduled();
    const { headers, id, delivery } = await withDraft();
    const other = await createCampaign(headers, "Another campaign");
    const last = await create(headers, other.id, [], "email");

    const dated = await list(headers);
    expect(dated).toMatchObject({ total: 1, ids: [mail.deliveryId] });
    expect(dated.items[0]).toMatchObject({
      campaign: { id: mail.id },
      network: null,
      outAt: (await mail.last())?.schedule.at,
    });

    const undated = await list(headers, "?dated=false");
    expect(undated).toMatchObject({ total: 2, ids: [last.id, delivery.id] });
    expect(undated.items).toMatchObject([
      { campaign: { id: other.id, name: "Another campaign" }, network: null, outAt: null },
      { campaign: { id }, network: "x", outAt: null },
    ]);
    expect((await list(headers, "?dated=false&kind=social")).ids).toEqual([delivery.id]);
    expect(await list(headers, "?dated=false&limit=1&offset=1")).toMatchObject({
      ...{ total: 2, ids: [delivery.id] },
    });
  });

  it("keeps the times between from, included, and to, excluded", async () => {
    const { headers, deliveryId, last } = await scheduled();
    const at = (await last())?.schedule.at as string;
    const later = new Date(Date.parse(at) + 1).toISOString();
    expect((await list(headers, `?from=${at}&to=${later}`)).ids).toEqual([deliveryId]);
    expect((await list(headers, `?to=${at}`)).ids).toEqual([]);
    expect((await list(headers, `?from=${later}`)).ids).toEqual([]);
    expect((await call(headers, "GET", "/deliveries?from=tomorrow")).statusCode).toBe(400);
  });

  it("keeps the day of a failure until somebody changes what failed", async () => {
    const { headers, deliveryId, path } = await scheduled();
    await failSchedule(deliveryId);
    expect((await list(headers)).ids).toEqual([deliveryId]);
    const edited = await call(headers, "PATCH", path, { basedOn: 3, name: "Again" });
    expect(edited.statusCode, edited.body).toBe(200);
    expect((await list(headers)).ids).toEqual([]);
    expect((await list(headers, "?dated=false")).ids).toEqual([deliveryId]);
  });

  it("leaves out what is canceled and the drafts of an archived campaign", async () => {
    const { headers, id, path } = await withDraft();
    const mail = await create(headers, id, [], "email");
    await call(headers, "POST", `${path}/cancel`);
    expect((await list(headers, "?dated=false")).ids).toEqual([mail.id]);
    await call(headers, "POST", `/${id}/archive`);
    expect((await list(headers, "?dated=false")).ids).toEqual([]);
  });

  it("needs campaigns:read, and never mixes in another edition or a review account", async () => {
    const { headers, producer, delivery } = await withDraft();
    const nobody = asUser(await createUser());
    expect((await call(nobody, "GET", "/deliveries")).statusCode).toBe(403);
    const { headers: staff } = await producerWithPiece();
    expect((await list(staff, "?dated=false")).ids).toEqual([delivery.id]);
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [producer]);
    expect((await list(staff, "?dated=false")).ids).toEqual([]);
    expect((await list(headers, "?dated=false")).ids).toEqual([delivery.id]);
  });

  it("only lists the edition being viewed", async () => {
    const { admin } = await setup();
    const there = scoped(admin, "e2");
    const { id } = await createCampaign(there);
    const mail = await create(there, id, [], "email");
    expect((await list(there, "?dated=false")).ids).toEqual([mail.id]);
    expect((await list(scoped(admin), "?dated=false")).ids).toEqual([]);
  });

  it("tells in the list of campaigns what each one has and when it goes out next", async () => {
    const { headers, id, last } = await scheduled();
    const { id: other, path } = await withDraft();
    await create(headers, other, [], "email");
    const summaries = async () =>
      Object.fromEntries(
        (await call(headers, "GET", ""))
          .json()
          .items.map((item: { id: number }) => [item.id, item]),
      );
    const before = await summaries();
    expect(before[id]).toMatchObject({
      emails: 1,
      posts: 0,
      nextOutAt: (await last())?.schedule.at,
    });
    expect(before[other]).toMatchObject({ emails: 1, posts: 1, pieces: 1, nextOutAt: null });
    await call(headers, "POST", `${path}/cancel`);
    expect((await summaries())[other]).toMatchObject({ emails: 1, posts: 0 });
  });
});
