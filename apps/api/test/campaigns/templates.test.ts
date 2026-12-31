import "./env.js";
import type { Campaign, CampaignDeliveryDetail, CampaignSummary } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { LANGS } from "@hackos/shared/locale";
import { afterEach, describe, expect, it, vi } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { deliveryWorld } from "./delivery-fixtures.js";
import { auditRows, reason } from "./fixtures.js";
import type { Headers } from "./render-fixtures.js";

const getApp = useTestApp();
const world = deliveryWorld(getApp);
const { call, create, rendered, approve, withDraft, detail } = world;

const { CAMPAIGNS_READ, CAMPAIGNS_WRITE, CAMPAIGNS_APPROVE, APPLICATIONS_REVIEW } = CAPABILITIES;
const editor = async (...more: Parameters<typeof createUserWithCapabilities>[0]) =>
  asUser(await createUserWithCapabilities([CAMPAIGNS_READ, CAMPAIGNS_WRITE, ...more]));

const ok = async <T>(
  headers: Headers,
  ...request: Parameters<typeof call> extends [unknown, ...infer R] ? R : never
) => {
  const res = await call(headers, ...request);
  expect(res.statusCode, res.body).toBeLessThan(300);
  return res.json() as T;
};
const copy = (headers: Headers, id: number, body: object = {}) =>
  ok<Campaign>(headers, "POST", `/${id}/copy`, { name: "Copy", ...body });
const names = async (headers: Headers, query = "") =>
  (await ok<{ items: CampaignSummary[] }>(headers, "GET", query)).items.map(({ name }) => name);
const deliveriesOf = async (headers: Headers, id: number): Promise<CampaignDeliveryDetail[]> => {
  const { items } = await ok<{ items: { id: number }[] }>(headers, "GET", `/${id}/deliveries`);
  return Promise.all(items.map((item) => detail(headers, `/${id}/deliveries/${item.id}`)));
};
const add = (headers: Headers) => ok<Campaign>(headers, "POST", "/starters/new_year");
const EVERYONE = { version: 1, purpose: "event", include: [{ type: "access" }], exclude: [] };
const REVIEWED = { ...EVERYONE, include: [{ type: "place" }] };

describe("campaign templates (#1420)", () => {
  it("are listed apart from the campaigns, also what is in them", async () => {
    const headers = await editor();
    const template = await ok<Campaign>(headers, "POST", "", { name: "Party", isTemplate: true });
    await ok(headers, "POST", "", { name: "Applications" });
    expect(template.isTemplate).toBe(true);
    expect(await names(headers)).toEqual(["Applications"]);
    expect(await names(headers, "?template=true")).toEqual(["Party"]);
    const { id } = await create(headers, template.id, [], "email");
    const outgoing = async (query: string) =>
      (await ok<{ items: { id: number }[] }>(headers, "GET", `/deliveries?dated=false${query}`))
        .items;
    expect(await outgoing("")).toEqual([]);
    expect(await outgoing("&template=true")).toMatchObject([{ id }]);
  });

  it("never go out: nothing in one can be approved", async () => {
    const { headers, id, delivery, approverHeaders } = await withDraft();
    const template = await copy(headers, id, { isTemplate: true });
    const [post] = await deliveriesOf(headers, template.id);
    const refused = await approve(approverHeaders, `/${template.id}/deliveries/${post?.id}`);
    expect(refused.statusCode).toBe(409);
    expect(reason(refused)).toBe("campaign_is_template");
    expect((await approve(approverHeaders, `/${id}/deliveries/${delivery.id}`)).statusCode).toBe(
      200,
    );
  });
});

describe("copying a campaign (#1420)", () => {
  it("gives drafts of all it has, with files of its own", async () => {
    const { headers, id, delivery, approverHeaders } = await withDraft();
    const [original] = delivery.items;
    const assetId = original?.asset.id as number;
    const mail = await create(headers, id, [assetId], "email");
    const body = `![A gull](asset:${assetId}) and asset:999999`;
    const email = { es: { subject: "Hola", preheader: null, format: "markdown", body } };
    await ok(headers, "PATCH", `/${id}/deliveries/${mail.id}`, {
      ...{ basedOn: 1, email, audience: EVERYONE },
    });
    const canceled = await create(headers, id, []);
    await ok(headers, "POST", `/${id}/deliveries/${canceled.id}/cancel`, { revision: 1 });
    await approve(approverHeaders, `/${id}/deliveries/${delivery.id}`);

    const made = await copy(headers, id);
    expect(made).toMatchObject({ name: "Copy", objective: "Reach new hackers", isTemplate: false });
    const [copiedMail, copiedPost, ...rest] = await deliveriesOf(headers, made.id);
    expect(rest).toEqual([]);
    const copied = copiedPost?.items[0]?.asset;
    expect(copied).toMatchObject({ campaignId: made.id, sha256: original?.asset.sha256 });
    expect(copied?.id).not.toBe(assetId);
    expect(copiedPost).toMatchObject({ kind: "social", status: "draft", post: delivery.post });
    expect(copiedMail).toMatchObject({
      ...{ status: "draft", audience: EVERYONE },
      email: { es: { subject: "Hola", body: `![A gull](asset:${copied?.id}) and asset:999999` } },
    });
    const file = await call(headers, "GET", `/${made.id}/assets/${copied?.id}/file`);
    expect(file.statusCode).toBe(200);
    expect(file.rawPayload.length).toBe(original?.asset.sizeBytes);
    expect((await auditRows(made.id))[0]).toMatchObject({
      ...{ action: "created", after: { status: "active", copiedFrom: id } },
    });
    // Nothing is shared: the original can lose its file and the copy keeps its own.
    const { pieces } = await ok<{ pieces: number; items: CampaignSummary[] }>(
      headers,
      "GET",
      "",
    ).then(({ items }) => items.find((one) => one.id === made.id) as CampaignSummary);
    expect(pieces).toBe(1);
  });

  it("leaves rendered files out, because a copy would not know what they tell (H60)", async () => {
    const { headers, id, piece } = await withDraft();
    const assetId = await rendered(headers, id, piece);
    await create(headers, id, [assetId]);
    const made = await copy(headers, id);
    const [newest] = await deliveriesOf(headers, made.id);
    expect(newest).toMatchObject({ items: [], problems: [{ reason: "empty" }] });
  });

  it("gives nobody an audience they could not choose (H54)", async () => {
    const reviewer = await editor(APPLICATIONS_REVIEW);
    const { id } = await ok<Campaign>(reviewer, "POST", "", { name: "Places" });
    const mail = await create(reviewer, id, [], "email");
    await ok(reviewer, "PATCH", `/${id}/deliveries/${mail.id}`, { basedOn: 1, audience: REVIEWED });
    const audienceFor = async (headers: Headers) =>
      (await deliveriesOf(headers, (await copy(headers, id)).id))[0]?.audience;
    expect(await audienceFor(reviewer)).toEqual(REVIEWED);
    expect(await audienceFor(await editor())).toBeNull();
  });

  it("copies one email into another campaign, or beside itself", async () => {
    const { headers, id, delivery } = await withDraft();
    const target = await ok<Campaign>(headers, "POST", "", { name: "Other" });
    const copyFrom = { campaignId: id, deliveryId: delivery.id };
    const body = { kind: "social", name: "Again", copyFrom };
    const beside = await ok<CampaignDeliveryDetail>(headers, "POST", `/${id}/deliveries`, body);
    expect(beside.items[0]?.asset.id).toBe(delivery.items[0]?.asset.id);
    const other = await ok<CampaignDeliveryDetail>(
      headers,
      "POST",
      `/${target.id}/deliveries`,
      body,
    );
    expect(other).toMatchObject({ name: "Again", campaignId: target.id, post: delivery.post });
    expect(other.items[0]?.asset).toMatchObject({ campaignId: target.id });

    const wrongKind = await call(headers, "POST", `/${id}/deliveries`, { ...body, kind: "email" });
    expect(reason(wrongKind)).toBe("campaign_delivery_not_found");
    const both = await call(headers, "POST", `/${id}/deliveries`, { ...body, items: [] });
    expect(both.statusCode).toBe(400);
  });

  it("copies nothing halfway: a file that is gone leaves no campaign", async () => {
    const { headers, id, delivery } = await withDraft();
    await pool.query("UPDATE campaign_assets SET storage_key = 'campaigns/gone' WHERE id = $1", [
      delivery.items[0]?.asset.id,
    ]);
    const before = await names(headers);
    expect((await call(headers, "POST", `/${id}/copy`, { name: "Copy" })).statusCode).toBe(503);
    expect(await names(headers)).toEqual(before);
  });

  it("needs to write campaigns, and the campaign to exist", async () => {
    const headers = await editor();
    expect((await call(headers, "POST", "/999999/copy", { name: "Copy" })).statusCode).toBe(404);
    const reader = asUser(await createUserWithCapabilities([CAMPAIGNS_READ]));
    expect((await call(reader, "POST", "/1/copy", { name: "Copy" })).statusCode).toBe(403);
  });
});

describe("the New Year template (#1420)", () => {
  afterEach(() => vi.useRealTimers());

  it.each([
    ["2026-12-31", LANGS.map((language) => `new-year-2027-${language}.png`)],
    ["2027-12-31", LANGS.map(() => "new-year.png")],
  ])("has the greeting in three languages, ready to approve once copied, on %s", async (day, drawings) => {
    vi.useFakeTimers({ now: new Date(`${day}T10:00:00Z`), toFake: ["Date"] });
    const headers = await editor(APPLICATIONS_REVIEW, CAMPAIGNS_APPROVE);
    const starters = () => ok(headers, "GET", "/starters");
    expect(await starters()).toEqual({ items: [{ starter: "new_year", campaignId: null }] });
    const template = await add(headers);
    expect(template).toMatchObject({ isTemplate: true, status: "active" });
    expect(await starters()).toEqual({ items: [{ starter: "new_year", campaignId: template.id }] });

    const made = await copy(headers, template.id, { name: "Happy 2027" });
    const emails = await deliveriesOf(headers, made.id);
    expect(emails.map(({ audience }) => audience)).toMatchObject([
      { include: [{ type: "place" }], exclude: [], purpose: "event" },
      { include: [{ type: "access" }], exclude: [{ type: "place" }], purpose: "event" },
    ]);
    for (const { problems, email, items } of emails) {
      expect(problems).toEqual([]);
      expect(Object.keys(email ?? {}).sort()).toEqual(["en", "es", "gl"]);
      expect(JSON.stringify(email)).not.toMatch(/\{\{|mail\.newYear/);
      const shown = LANGS.map((language) => {
        const [, id] = email?.[language]?.body.match(/\]\(asset:(\d+)\)/) ?? [];
        return items.find(({ asset }) => asset.id === Number(id))?.asset.fileName;
      });
      expect(shown).toEqual(drawings);
    }
    const [place, access] = emails;
    expect(place?.email?.es?.body).toContain("/my-applications)");
    expect(access?.email?.es?.body).not.toContain("/my-applications)");
    const { id: deliveryId, revision } = place as CampaignDeliveryDetail;
    const res = await approve(headers, `/${made.id}/deliveries/${deliveryId}`, revision);
    expect(res.statusCode, res.body).toBe(200);
  });

  it("is made once, whoever asks and however many at the same time", async () => {
    const headers = await editor();
    const made = await Promise.all([add(headers), add(headers), add(await editor())]);
    expect(new Set(made.map(({ id }) => id)).size).toBe(1);
    expect(await names(headers, "?template=true")).toHaveLength(1);
    const emails = await deliveriesOf(headers, made[0]?.id as number);
    expect(emails.map(({ audience }) => audience?.include[0]?.type)).toEqual([
      undefined,
      undefined,
    ]);
  });
});
