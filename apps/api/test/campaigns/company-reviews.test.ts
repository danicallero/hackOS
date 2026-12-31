import "./env.js";
import type { CompanyPostReviewList } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import {
  asUser,
  createUser,
  createUserWithCapabilities,
  expectIdempotentReplay,
  useTestApp,
} from "../helpers.js";
import { deliveryWorld } from "./delivery-fixtures.js";
import { auditRows, reason, whileCampaignIsLocked } from "./fixtures.js";
import type { Headers } from "./render-fixtures.js";

const getApp = useTestApp();
const world = deliveryWorld(getApp);
const { call, withDraft, withApproved, approve, detail, uploaded, rendered, create } = world;

async function createCompany(name = "Acme", visibility = "hidden"): Promise<number> {
  const { rows } = await pool.query<{ id: number }>(
    "INSERT INTO enterprises (name, kind, visibility) VALUES ($1, 'sponsor', $2) RETURNING id",
    [name, visibility],
  );
  return rows[0]?.id as number;
}

async function createRepresentative(enterpriseId: number): Promise<number> {
  const userId = await createUser();
  await pool.query("INSERT INTO sponsors (user_id, enterprise_id) VALUES ($1, $2)", [
    userId,
    enterpriseId,
  ]);
  return userId;
}

async function portal(headers: Headers, enterpriseId: number, rest = "") {
  const app = await getApp();
  return app.inject({ url: `/api/enterprises/${enterpriseId}/post-reviews${rest}`, headers });
}

async function decide(
  headers: Headers,
  enterpriseId: number,
  deliveryId: number,
  payload: Record<string, unknown>,
) {
  const app = await getApp();
  const url = `/api/enterprises/${enterpriseId}/post-reviews/${deliveryId}/decision`;
  return app.inject({ method: "POST", url, headers, payload });
}

const ask = (headers: Headers, path: string, enterpriseId: number) =>
  call(headers, "POST", `${path}/company-reviews`, { enterpriseId });

const APPROVE = { revision: 1, decision: "approved" };
const CHANGE = { revision: 1, decision: "changes_requested", comment: "The logo is the old one" };
const WAITING = [{ assetId: null, reason: "company_review_pending" }];

const noticesOf = async (userId: number) =>
  (
    await pool.query<{ payload: Record<string, unknown> }>(
      "SELECT payload FROM notification_outbox WHERE user_id = $1 AND channel = 'in_app' ORDER BY id",
      [userId],
    )
  ).rows.map(({ payload }) => payload);

async function withAsked() {
  const context = await withDraft();
  const company = await createCompany();
  const rep = await createRepresentative(company);
  const res = await ask(context.headers, context.path, company);
  expect(res.statusCode, res.body).toBe(200);
  return { ...context, company, rep, repHeaders: asUser(rep), asked: res.json() };
}

describe("a company approves a post about it (H44, #2207)", () => {
  it("holds the post until its representative approves what they have seen", async () => {
    const { asked, company, rep, repHeaders, producer, delivery, file, ...rest } =
      await withAsked();
    expect(asked).toMatchObject({
      revision: 1,
      companyReviews: [{ enterpriseId: company, name: "Acme", status: "pending", comment: null }],
      problems: WAITING,
    });
    const early = await approve(rest.approverHeaders, rest.path);
    expect(early.statusCode).toBe(409);
    expect(reason(early)).toBe("campaign_delivery_not_ready");
    expect(await noticesOf(rep)).toMatchObject([
      {
        ...{ template: "campaign.reviewRequested", vars: { companyName: "Acme" } },
        ...{ enterpriseId: company, deliveryId: delivery.id },
      },
    ]);

    const list = (await portal(repHeaders, company)).json() as CompanyPostReviewList;
    expect(list).toEqual({
      canDecide: true,
      items: [
        {
          ...{ deliveryId: delivery.id, revision: 1, plannedOn: null, status: "pending" },
          ...{ comment: null, decidedAt: null, decidedBy: null },
          requestedAt: expect.any(String),
          post: delivery.post,
          files: [
            {
              ...{ id: file.id, kind: "image", fileName: file.fileName, altText: null },
              ...{ width: file.width, height: file.height },
            },
          ],
        },
      ],
    });
    const image = await portal(repHeaders, company, `/${delivery.id}/files/${file.id}`);
    expect(image.statusCode).toBe(200);
    expect(image.headers["content-type"]).toBe("image/png");

    const answered = await decide(repHeaders, company, delivery.id, APPROVE);
    expect(answered.statusCode, answered.body).toBe(200);
    expect(answered.json()).toMatchObject({ status: "approved" });
    expect((await noticesOf(producer)).at(-1)).toMatchObject({
      template: "campaign.reviewApproved",
      vars: { companyName: "Acme", deliveryName: "Post" },
    });
    expect((await approve(rest.approverHeaders, rest.path)).statusCode).toBe(200);
    expect(await auditRows(delivery.id, "campaign_delivery")).toMatchObject([
      { action: "created" },
      { action: "company_review_requested", after: { enterpriseId: company } },
      { action: "company_review_approved", actor_id: rep, after: { enterpriseId: company } },
      { action: "approved" },
    ]);
  });

  it("brings back what to change, and asks again only once the content changes", async () => {
    const { headers, path, company, rep, repHeaders, producer, delivery } = await withAsked();
    const answered = await decide(repHeaders, company, delivery.id, CHANGE);
    expect(answered.json()).toMatchObject({
      ...{ status: "changes_requested", comment: CHANGE.comment },
    });
    expect((await noticesOf(producer)).at(-1)).toMatchObject({
      ...{ template: "campaign.reviewChanges", vars: { comment: CHANGE.comment } },
    });
    const audited = (await auditRows(delivery.id, "campaign_delivery")).at(-1);
    expect(audited).toMatchObject({ action: "company_review_changes_requested" });
    expect(JSON.stringify(audited)).not.toContain(CHANGE.comment);

    const renamed = await call(headers, "PATCH", path, { basedOn: 1, name: "Another" });
    expect(renamed.json().companyReviews).toMatchObject([{ status: "changes_requested" }]);
    const edited = await call(headers, "PATCH", path, { basedOn: 2, items: [] });
    expect(edited.json().companyReviews).toMatchObject([
      { status: "pending", comment: null, decidedAt: null },
    ]);
    expect(await noticesOf(rep)).toHaveLength(2);
    const stale = await decide(repHeaders, company, delivery.id, APPROVE);
    expect(stale.statusCode).toBe(409);
    expect(reason(stale)).toBe("campaign_delivery_changed");
  });

  it("takes an approved post back to waiting when a company is asked later", async () => {
    const { headers, approverHeaders, path } = await withApproved();
    const company = await createCompany();
    await createRepresentative(company);
    expect((await ask(headers, path, company)).json()).toMatchObject({
      ...{ status: "approved", problems: WAITING },
    });
    const freed = await call(headers, "DELETE", `${path}/company-reviews/${company}`);
    expect(freed.json()).toMatchObject({ companyReviews: [], problems: [] });
    expect((await call(approverHeaders, "GET", path)).json().status).toBe("approved");
  });

  it("asks and stops asking once, however often it is repeated", async () => {
    const { headers, path, company, rep, repHeaders, delivery } = await withAsked();
    expect((await ask(headers, path, company)).statusCode).toBe(200);
    expect(await noticesOf(rep)).toHaveLength(1);
    for (const _ of [1, 2]) {
      const res = await call(headers, "DELETE", `${path}/company-reviews/${company}`);
      expect(res.json().companyReviews).toEqual([]);
    }
    expect((await auditRows(delivery.id, "campaign_delivery")).map(({ action }) => action)).toEqual(
      ["created", "company_review_requested", "company_review_withdrawn"],
    );
    expect((await portal(repHeaders, company)).json().items).toEqual([]);
    const late = await decide(repHeaders, company, delivery.id, APPROVE);
    expect(late.statusCode).toBe(404);
    expect(reason(late)).toBe("campaign_review_not_found");
  });

  it("refuses what no company could answer", async () => {
    const { headers, path, id, file } = await withDraft();
    const company = await createCompany();
    const alone = await ask(headers, path, company);
    expect(alone.statusCode).toBe(409);
    expect(reason(alone)).toBe("campaign_review_no_representatives");
    expect((await detail(headers, path)).companyReviews).toEqual([]);
    expect((await ask(headers, path, 999_999)).statusCode).toBe(404);

    await createRepresentative(company);
    const email = await create(headers, id, [file.id], "email");
    const wrong = await ask(headers, `/${id}/deliveries/${email.id}`, company);
    expect(wrong.statusCode).toBe(400);
    expect(reason(wrong)).toBe("campaign_delivery_not_social");
    const empty = await create(headers, id, []);
    expect(reason(await ask(headers, `/${id}/deliveries/${empty.id}`, company))).toBe(
      "campaign_delivery_not_ready",
    );
    await call(headers, "POST", `${path}/cancel`);
    expect(reason(await ask(headers, path, company))).toBe("campaign_delivery_canceled");
  });

  it("never shows a company another one that is still hidden (H45)", async () => {
    const { headers, id, piece } = await withDraft();
    const [own, other] = [await createCompany(), await createCompany("Globex")];
    const rep = await createRepresentative(own);
    const made = await rendered(headers, id, piece);
    const drawWith = (ids: number[]) =>
      pool.query(
        `UPDATE campaign_renders SET made_with = COALESCE(made_with, '{}') ||
           jsonb_build_object('companyIds', $1::jsonb)`,
        [JSON.stringify(ids)],
      );
    await drawWith([own, other]);
    const delivery = await create(headers, id, [made]);
    const path = `/${id}/deliveries/${delivery.id}`;
    const refused = await ask(headers, path, own);
    expect(refused.statusCode).toBe(409);
    expect(reason(refused)).toBe("campaign_company_not_public");

    await drawWith([own]);
    expect((await ask(headers, path, own)).statusCode).toBe(200);
    const file = `/${delivery.id}/files/${made}`;
    expect((await portal(asUser(rep), own, file)).statusCode).toBe(200);
    await drawWith([own, other]);
    expect((await portal(asUser(rep), own, file)).statusCode).toBe(409);
  });

  it("is only answered by the company's own representatives (H8)", async () => {
    const { company, delivery, file, path, headers } = await withAsked();
    const other = await createCompany("Globex");
    const stranger = asUser(await createRepresentative(other));
    const manager = asUser(await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]));
    const url = `/${delivery.id}/files/${file.id}`;
    expect((await portal(stranger, company)).statusCode).toBe(403);
    expect((await portal(stranger, company, url)).statusCode).toBe(403);
    expect((await portal(stranger, other, url)).statusCode).toBe(404);
    expect((await decide(stranger, company, delivery.id, APPROVE)).statusCode).toBe(403);
    expect((await decide(stranger, other, delivery.id, APPROVE)).statusCode).toBe(404);
    expect((await portal(manager, company)).json()).toMatchObject({
      ...{ canDecide: false, items: [{ deliveryId: delivery.id }] },
    });
    expect((await decide(manager, company, delivery.id, APPROVE)).statusCode).toBe(403);
    expect((await ask(stranger, path, other)).statusCode).toBe(403);
    const unused = await uploaded(headers, delivery.campaignId);
    const outside = await portal(manager, company, `/${delivery.id}/files/${unused.id}`);
    expect(outside.statusCode).toBe(404);
  });

  it("needs to know what to change", async () => {
    const { company, repHeaders, delivery } = await withAsked();
    for (const comment of [undefined, "  ", "x".repeat(1001)]) {
      const res = await decide(repHeaders, company, delivery.id, { ...CHANGE, comment });
      expect(res.statusCode).toBe(400);
    }
  });

  it("takes one answer when two representatives send theirs at once", async () => {
    const { id, company, repHeaders, delivery } = await withAsked();
    const second = asUser(await createRepresentative(company));
    const results = await whileCampaignIsLocked(id, 2, () =>
      Promise.all([
        decide(repHeaders, company, delivery.id, APPROVE),
        decide(second, company, delivery.id, CHANGE),
      ]),
    );
    expect(results.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
    const lost = results.find(({ statusCode }) => statusCode === 409);
    expect(lost && reason(lost)).toBe("campaign_review_decided");
  });

  it("replays a repeated answer with the same key", async () => {
    const { company, rep, delivery } = await withAsked();
    await expectIdempotentReplay(
      await getApp(),
      rep,
      {
        method: "POST",
        url: `/api/enterprises/${company}/post-reviews/${delivery.id}/decision`,
        key: "review-once",
        payload: APPROVE,
      },
      200,
      {
        ...{ entityType: "campaign_delivery", entityId: delivery.id },
        action: "company_review_approved",
      },
    );
  });

  it("leaves the portal when the post is canceled", async () => {
    const { headers, path, company, repHeaders } = await withAsked();
    expect((await call(headers, "POST", `${path}/cancel`)).statusCode).toBe(200);
    expect((await portal(repHeaders, company)).json().items).toEqual([]);
  });
});
