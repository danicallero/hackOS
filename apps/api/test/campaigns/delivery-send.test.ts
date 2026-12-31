import "./env.js";
import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import { describe, expect, it } from "vitest";
import { pool, withTransaction } from "../../src/db/pool.js";
import { useTestApp } from "../helpers.js";
import { deliveryWorld, filesOf } from "./delivery-fixtures.js";
import { auditRows, untilCampaignRequestsWait, whileCampaignIsLocked } from "./fixtures.js";
import type { Headers } from "./render-fixtures.js";
import { nameTeam, publishWinners, winnerWorld } from "./winner-fixtures.js";

const getApp = useTestApp();
const world = deliveryWorld(getApp);
const { call, producerWithPiece, rendered, create, createApprover } = world;
const { approve, withDraft, withApproved, detail } = world;
const { winner, winnersPiece } = winnerWorld(world);

/** What the sender of a later part will do right before each delivery. */
async function send(deliveryId: number) {
  const { lockDeliveryToSend } = await import("../../src/modules/campaigns/deliveries.js");
  return withTransaction((client) => lockDeliveryToSend(client, deliveryId));
}

const refusal = async (deliveryId: number) => {
  const error = await send(deliveryId).then(
    () => null,
    (err) => err,
  );
  return error?.details?.code ?? error?.code ?? null;
};

/** A rendered piece in a draft, ready to approve. */
async function withRendered(piece?: string, context = producerWithPiece()) {
  const { headers, id, piece: own } = await context;
  const made = await rendered(headers, id, piece ?? own);
  const delivery = await create(headers, id, [made]);
  const path = `/${id}/deliveries/${delivery.id}`;
  return { headers, id, piece: own, made, delivery, path, ...(await createApprover()) };
}

const problems = async (headers: Headers, path: string) =>
  (await detail(headers, path)).problems.map((problem) => problem.reason);

describe("what can go out (H18, H60, #1420)", () => {
  it("refuses to approve an empty delivery", async () => {
    const { headers, id } = await producerWithPiece();
    const { approverHeaders } = await createApprover();
    const { id: deliveryId } = await create(headers, id, []);
    const refused = await approve(approverHeaders, `/${id}/deliveries/${deliveryId}`);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.details).toEqual({
      code: "campaign_delivery_not_ready",
      problems: [{ assetId: null, reason: "empty" }],
    });
  });

  it.each([
    "file_archived",
    "piece_archived",
  ] as const)("says %s and stops it, approved or not, until it is restored", async (expected) => {
    const { headers, approverHeaders, id, piece, made, path, delivery } = await withRendered();
    const target = expected === "file_archived" ? `/${id}/assets/${made}` : piece;
    await call(headers, "POST", `${target}/archive`);
    const refused = await approve(approverHeaders, path);
    expect(refused.json().error.details).toEqual({
      code: "campaign_delivery_not_ready",
      problems: [{ assetId: made, reason: expected }],
    });
    await call(headers, "POST", `${target}/restore`);
    expect((await approve(approverHeaders, path)).statusCode).toBe(200);

    await call(headers, "POST", `${target}/archive`);
    expect(await refusal(delivery.id)).toBe("campaign_delivery_not_ready");
    expect(await detail(headers, path)).toMatchObject({ status: "approved", revision: 2 });
    expect(await problems(headers, path)).toEqual([expected]);
    await call(headers, "POST", `${target}/restore`);
    expect(await refusal(delivery.id)).toBeNull();
  });

  it.each([
    ["no render says what it shows", "asset_id = NULL"],
    [
      "it was made from another version",
      `version_id = (SELECT max(id) FROM campaign_piece_versions)`,
    ],
  ])("refuses a rendered file when %s", async (_case, change) => {
    const { headers, approverHeaders, piece, path, delivery } = await withRendered();
    expect((await approve(approverHeaders, path)).statusCode).toBe(200);
    const saved = await call(headers, "POST", `${piece}/versions`, {
      ...{ basedOn: 1, templateVersion: CAMPAIGN_TEMPLATES.notice.version },
      content: { es: { fields: { headline: "Otra", level: "info" }, images: {} } },
    });
    expect(saved.statusCode).toBe(201);
    expect(await refusal(delivery.id)).toBeNull();
    await pool.query(`UPDATE campaign_renders SET ${change}`);
    expect(await problems(headers, path)).toEqual(["source_unknown"]);
    expect(await refusal(delivery.id)).toBe("campaign_delivery_not_ready");
  });

  it("asks to confirm a result that is not public before approving it", async () => {
    const context = await winner();
    const ready = await withRendered(context.winners, Promise.resolve(context));
    const { approverHeaders, path, made, delivery } = ready;
    const hidden = [{ assetId: made, reason: "result_not_public" }];
    const refused = await approve(approverHeaders, path);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.details).toEqual({
      ...{ code: "campaign_result_not_public", problems: hidden },
    });
    expect(await detail(approverHeaders, path)).toMatchObject({
      ...{ status: "draft", revision: 1, problems: hidden },
    });

    const confirm = { confirmUnpublishedResult: true };
    const approved = await approve(approverHeaders, path, 1, confirm);
    expect(approved.json()).toMatchObject({
      ...{ status: "approved", problems: [], approval: { unpublishedResult: true } },
    });
    expect((await auditRows(delivery.id, "campaign_delivery")).at(-1)).toMatchObject({
      ...{ action: "approved", after: { unpublishedResult: true } },
    });
    expect(await refusal(delivery.id)).toBeNull();

    const edited = await call(ready.headers, "PATCH", path, { basedOn: 2, name: "Another" });
    expect(edited.json()).toMatchObject({ approval: null, problems: hidden });
    expect((await approve(approverHeaders, path, 3)).statusCode).toBe(409);
  });

  it("asks to confirm a company that is still hidden, to schedule its announcement (H45)", async () => {
    const ready = await withRendered();
    const { headers, approverHeaders, path, made, delivery } = ready;
    const { rows } = await pool.query<{ id: number }>(
      "INSERT INTO enterprises (name, kind, visibility) VALUES ('Acme', 'sponsor', 'hidden') RETURNING id",
    );
    await pool.query(
      `UPDATE campaign_renders SET made_with = COALESCE(made_with, '{}') ||
         jsonb_build_object('companyIds', jsonb_build_array($1::int))`,
      [rows[0]?.id],
    );
    const hidden = [{ assetId: made, reason: "company_not_public" }];
    const refused = await approve(approverHeaders, path, 1, { confirmUnpublishedResult: true });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.details).toEqual({
      ...{ code: "campaign_company_not_public", problems: hidden },
    });
    const confirm = { confirmHiddenCompany: true };
    expect((await approve(approverHeaders, path, 1, confirm)).json()).toMatchObject({
      ...{ status: "approved", problems: [], approval: { hiddenCompany: true } },
    });
    expect((await auditRows(delivery.id, "campaign_delivery")).at(-1)).toMatchObject({
      ...{ action: "approved", after: { hiddenCompany: true } },
    });
    expect(await refusal(delivery.id)).toBeNull();

    const edited = await call(headers, "PATCH", path, { basedOn: 2, name: "Another" });
    expect(edited.json()).toMatchObject({ approval: null, problems: hidden });
    await pool.query("UPDATE enterprises SET visibility = 'visible'");
    expect((await approve(approverHeaders, path, 3)).json().approval).toMatchObject({
      hiddenCompany: false,
    });
    await pool.query("UPDATE enterprises SET visibility = 'hidden'");
    expect(await refusal(delivery.id)).toBe("campaign_delivery_not_ready");
  });

  it("stops a result that is hidden after a normal approval", async () => {
    const context = await winner();
    await publishWinners(true);
    const ready = await withRendered(context.winners, Promise.resolve(context));
    const confirm = { confirmUnpublishedResult: true };
    const approved = await approve(ready.approverHeaders, ready.path, 1, confirm);
    expect(approved.json().approval).toMatchObject({ unpublishedResult: false });
    expect(await refusal(ready.delivery.id)).toBeNull();
    await publishWinners(false);
    expect(await refusal(ready.delivery.id)).toBe("campaign_delivery_not_ready");
    expect(await problems(ready.headers, ready.path)).toEqual(["result_not_public"]);
  });

  it("never lets out a name its owner hides, whatever the approver confirms", async () => {
    const context = await winner();
    await nameTeam(context.memberIds);
    const piece = await winnersPiece(context.headers, context.id, { members: "Ana" });
    const ready = await withRendered(piece, Promise.resolve(context));
    const confirm = { confirmUnpublishedResult: true };
    expect((await approve(ready.approverHeaders, ready.path, 1, confirm)).statusCode).toBe(200);
    expect(await refusal(ready.delivery.id)).toBeNull();
    await pool.query("UPDATE user_public_profiles SET directory_visible = false");
    expect(await problems(ready.headers, ready.path)).toEqual(["name_not_public"]);
    expect(await refusal(ready.delivery.id)).toBe("campaign_delivery_not_ready");
  });
});

describe("the last check before sending (#1420)", () => {
  it("gives the sender exactly what was approved", async () => {
    const { delivery, file } = await withApproved();
    const sent = await send(delivery.id);
    expect(sent).toEqual(delivery);
    expect(filesOf(sent)).toEqual([file.id]);
  });

  it("refuses a draft, a canceled delivery and one that does not exist", async () => {
    const { headers, delivery, path } = await withDraft();
    expect(await refusal(delivery.id)).toBe("campaign_delivery_not_approved");
    await call(headers, "POST", `${path}/cancel`);
    expect(await refusal(delivery.id)).toBe("campaign_delivery_not_approved");
    expect(await refusal(delivery.id + 1)).toBe("campaign_delivery_not_found");
  });

  it("refuses it in an archived campaign and in a closed or another edition", async () => {
    const { headers, id, delivery } = await withApproved();
    await call(headers, "POST", `/${id}/archive`);
    expect(await refusal(delivery.id)).toBe("campaign_archived");
    await call(headers, "POST", `/${id}/restore`);
    expect(await refusal(delivery.id)).toBeNull();

    const { runWithRequestContext } = await import("../../src/runtime/request-context.js");
    await pool.query(
      "INSERT INTO editions (event_key, name, status) VALUES ('other', 'Other', 'active')",
    );
    const elsewhere = await runWithRequestContext({ edition: "other" }, () => refusal(delivery.id));
    expect(elsewhere).toBe("campaign_delivery_not_found");
    await pool.query(
      `UPDATE editions SET status = 'closed', closed_at = now() WHERE event_key = current_edition()`,
    );
    expect(await refusal(delivery.id)).toBe("edition_closed");
  });

  it("makes an edit wait until the send is recorded", async () => {
    const { lockDeliveryToSend } = await import("../../src/modules/campaigns/deliveries.js");
    const { headers, delivery, path } = await withApproved();
    const order: string[] = [];
    let edited: Promise<unknown> = Promise.resolve();
    await withTransaction(async (client) => {
      await lockDeliveryToSend(client, delivery.id);
      edited = call(headers, "PATCH", path, { basedOn: 2, name: "Late" }).then(() =>
        order.push("edited"),
      );
      await untilCampaignRequestsWait(1);
      order.push("sent");
    });
    await edited;
    expect(order).toEqual(["sent", "edited"]);
  });

  it("sends what was approved or nothing when an edit arrives at the same time", async () => {
    const { headers, id, delivery, path } = await withApproved();
    const [edited, sent] = await whileCampaignIsLocked(id, 2, () =>
      Promise.all([
        call(headers, "PATCH", path, { basedOn: 2, name: "Late" }),
        send(delivery.id).catch((err) => err.details.code),
      ]),
    );
    expect(edited.statusCode).toBe(200);
    expect([delivery, "campaign_delivery_not_approved"]).toContainEqual(sent);
  });
});
