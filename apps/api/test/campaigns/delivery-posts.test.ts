import "./env.js";
import type { CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { describe, expect, it } from "vitest";
import { config } from "../../src/config.js";
import { pool, withTransaction } from "../../src/db/pool.js";
import { invalidateSharedCache } from "../../src/lib/shared-cache.js";
import { asUser, useTestApp } from "../helpers.js";
import { deliveryWorld } from "./delivery-fixtures.js";
import { zernioError } from "./fake-social-provider.js";
import { png } from "./files.js";
import { auditRows, createEditor, reason, whileCampaignIsLocked } from "./fixtures.js";
import type { Headers } from "./render-fixtures.js";
import { useFakeSocialProvider, useSecondPublisher } from "./social-fixtures.js";

const getApp = useTestApp();
const fake = useFakeSocialProvider();
const world = deliveryWorld(getApp);
const { call, createCampaign, uploaded, createApprover, approve, detail } = world;

const asksForChannels = () => fake.requests("GET /accounts").length;

const post = (change: Record<string, unknown> = {}) => ({
  ...{ channelId: "account-1", placement: "feed", language: "gl", text: "Abrimos inscricións" },
  ...change,
});

/** An Instagram and an X account, and an empty social draft. */
async function withChannels(kind = "social") {
  fake.connect({ displayName: "Example Hackathon" });
  fake.connect({ platform: "twitter", displayName: "examplehack" });
  const headers = asUser(await createEditor());
  const { id } = await createCampaign(headers);
  const file = await uploaded(headers, id, { bytes: await png(1080, 1350) });
  const res = await call(headers, "POST", `/${id}/deliveries`, { kind, name: "Post" });
  const delivery: CampaignDeliveryDetail = res.json();
  const path = `/${id}/deliveries/${delivery.id}`;
  const edit = (change: Record<string, unknown>, basedOn = 1) =>
    call(headers, "PATCH", path, { basedOn, ...change });
  return { headers, id, file, delivery, path, edit, ...(await createApprover()) };
}

/** Ready for Instagram, at revision 2. */
async function withPost() {
  const context = await withChannels();
  const items = [{ assetId: context.file.id, altText: "O cartel" }];
  const saved = await context.edit({ post: post(), items });
  expect(saved.statusCode, saved.body).toBe(200);
  return { ...context, items, saved: saved.json() as CampaignDeliveryDetail };
}

async function withApprovedPost() {
  const context = await withPost();
  const res = await approve(context.approverHeaders, context.path, 2);
  expect(res.statusCode, res.body).toBe(200);
  return context;
}

const reasonsOf = ({ problems }: CampaignDeliveryDetail) => problems.map(({ reason }) => reason);
const problems = async (headers: Headers, path: string) => reasonsOf(await detail(headers, path));

async function disconnect(change: Record<string, unknown> | null) {
  if (change) Object.assign(fake.accounts[0] as object, change);
  else fake.accounts.splice(0, 1);
  await invalidateSharedCache("social-channels");
}

/** What the publisher of a later part will do. */
async function send(deliveryId: number) {
  const { lockDeliveryToSend } = await import("../../src/modules/campaigns/deliveries.js");
  const { channelsNow } = await import("../../src/modules/campaigns/social/channels.js");
  const channels = await channelsNow();
  return withTransaction((client) => lockDeliveryToSend(client, deliveryId, channels));
}

describe("what a social delivery says and where (#1420)", () => {
  it("keeps one channel, its text and the alternative texts", async () => {
    const { headers, path, file, delivery, saved } = await withPost();
    expect(saved).toMatchObject({
      revision: 2,
      post: {
        channel: { id: "account-1", network: "instagram", name: "Example Hackathon" },
        ...{ placement: "feed", language: "gl", text: "Abrimos inscricións" },
      },
      items: [{ asset: { id: file.id }, altText: "O cartel" }],
      problems: [],
    });
    expect(await detail(headers, path)).toEqual(saved);
    const audited = (await auditRows(delivery.id, "campaign_delivery")).at(-1);
    expect(audited).toMatchObject({
      changed_fields: ["items", "post.channel", "post.placement", "post.language", "post.text"],
      after: {
        post: {
          ...{ channelId: "account-1", network: "instagram" },
          ...{ placement: "feed", language: "gl" },
        },
      },
    });
    expect(JSON.stringify(audited)).not.toMatch(/inscricións|cartel/);
  });

  it.each([
    ["the text", { post: post({ text: "Outro" }) }, "post.text"],
    ["the language", { post: post({ language: "es" }) }, "post.language"],
    ["the placement", { post: post({ placement: "story" }) }, "post.placement"],
    ["the channel", { post: post({ channelId: "account-2" }) }, "post.channel"],
  ])("loses its approval when somebody changes %s", async (_name, change, field) => {
    const { edit, delivery } = await withApprovedPost();
    const res = await edit(change, 3);
    expect(res.json()).toMatchObject({ status: "draft", revision: 4, approval: null });
    expect((await auditRows(delivery.id, "campaign_delivery")).at(-1).changed_fields).toEqual([
      field,
      "status",
    ]);
  });

  it("loses its approval when somebody changes an alternative text", async () => {
    const { edit, file } = await withApprovedPost();
    const res = await edit({ items: [{ assetId: file.id, altText: "Outro" }] }, 3);
    expect(res.json()).toMatchObject({ status: "draft", revision: 4 });
    expect(res.json().items[0].altText).toBe("Outro");
    const without = await edit({ items: [{ assetId: file.id, altText: "  " }] }, 4);
    expect(without.json().items[0]).not.toHaveProperty("altText");
  });

  it("keeps the approval when the edit has what is already there", async () => {
    const { edit, items, delivery } = await withApprovedPost();
    const same = await edit({ post: post({ text: " Abrimos inscricións\r\n" }), items }, 3);
    expect(same.json()).toMatchObject({ status: "approved", revision: 3 });
    expect(await auditRows(delivery.id, "campaign_delivery")).toHaveLength(3);
  });

  it("refuses a channel the provider does not have, and saves nothing", async () => {
    const { edit, headers, path } = await withChannels();
    const res = await edit({ post: post({ channelId: "account-9" }) });
    expect([res.statusCode, reason(res)]).toEqual([400, "campaign_channel_unknown"]);
    expect(await detail(headers, path)).toMatchObject({
      revision: 1,
      problems: [{ assetId: null, reason: "channel_not_chosen" }],
    });
  });

  it.each([
    ["the account is gone", () => disconnect(null), ["channel_missing"]],
    [
      "the provider is not set up",
      () => {
        config.ZERNIO_API_KEY = undefined;
      },
      [],
    ],
  ])("keeps the text and the channel in a copy when %s", async (_case, arrange, stopped) => {
    const { headers, id, items } = await withPost();
    await arrange();
    const copy = (
      await call(headers, "POST", `/${id}/deliveries`, { kind: "social", name: "Copy", items })
    ).json();
    const path = `/${id}/deliveries/${copy.id}`;
    const res = await call(headers, "PATCH", path, { basedOn: 1, post: post() });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().post).toMatchObject({
      channel: { id: "account-1", network: "instagram", name: "Example Hackathon" },
      text: "Abrimos inscricións",
    });
    expect(await problems(headers, path)).toEqual(stopped);
  });

  it("does not take a channel that only another campaign has", async () => {
    const { headers } = await withPost();
    await disconnect(null);
    const { id } = await createCampaign(headers);
    const other = (
      await call(headers, "POST", `/${id}/deliveries`, { kind: "social", name: "Other" })
    ).json();
    const path = `/${id}/deliveries/${other.id}`;
    const res = await call(headers, "PATCH", path, { basedOn: 1, post: post() });
    expect([res.statusCode, reason(res)]).toEqual([400, "campaign_channel_unknown"]);
  });

  it("needs the provider to choose a channel, and not to change its text", async () => {
    const { edit } = await withPost();
    config.ZERNIO_API_KEY = undefined;
    const chosen = await edit({ post: post({ channelId: "account-2" }) }, 2);
    expect([chosen.statusCode, reason(chosen)]).toEqual([503, "social_provider_not_configured"]);
    expect((await edit({ post: post({ text: "Outro" }) }, 2)).statusCode).toBe(200);
  });

  it("refuses a post and alternative texts in an email", async () => {
    const { edit, headers, id, file, path } = await withChannels("email");
    const items = [{ assetId: file.id, altText: "O cartel" }];
    const created = { kind: "email", name: "Email", items };
    for (const res of [
      await edit({ post: post() }),
      await edit({ items }),
      await call(headers, "POST", `/${id}/deliveries`, created),
    ]) {
      expect([res.statusCode, reason(res)]).toEqual([400, "campaign_delivery_not_social"]);
    }
    expect(asksForChannels()).toBe(0);
    expect((await detail(headers, path)).revision).toBe(1);
  });

  it.each([
    ["no channel", { channelId: "" }],
    ["another placement", { placement: "live" }],
    ["a text over every limit", { text: "a".repeat(3001) }],
    ["a null character", { text: "a\0b" }],
    ["an unknown field", { link: "https://example.com" }],
  ])("refuses %s", async (_name, change) => {
    const { edit } = await withChannels();
    expect((await edit({ post: post(change) })).statusCode).toBe(400);
  });
});

describe("what a channel can publish (#1420)", () => {
  it.each([
    ["is gone", null, "channel_missing"],
    ["lost its connection", { needsReconnection: true }, "channel_disconnected"],
  ])("neither approves nor sends when its channel %s", async (_name, change, expected) => {
    const { headers, path, approverHeaders, delivery, saved } = await withPost();
    expect(saved.problems).toEqual([]);
    await disconnect(change);
    const refused = await approve(approverHeaders, path, 2);
    expect([refused.statusCode, reason(refused)]).toEqual([409, "campaign_delivery_not_ready"]);
    expect(refused.json().error.details.problems).toEqual([{ assetId: null, reason: expected }]);
    expect(await problems(headers, path)).toEqual([expected]);

    await pool.query(
      `UPDATE campaign_deliveries SET status = 'approved', approved_at = now() WHERE id = $1`,
      [delivery.id],
    );
    await expect(send(delivery.id)).rejects.toMatchObject({
      details: { code: "campaign_delivery_not_ready" },
    });
  });

  it.each([
    ["is down", () => fake.failNext("GET /accounts", zernioError(500, "internal_error"))],
    ["is not set up any more", () => Object.assign(config, { ZERNIO_API_KEY: undefined })],
  ])("approves when the provider %s: publishing asks again", async (_name, breakProvider) => {
    const { approverHeaders, path, delivery } = await withPost();
    await invalidateSharedCache("social-channels");
    breakProvider();
    expect((await approve(approverHeaders, path, 2)).statusCode).toBe(200);
    expect((await send(delivery.id)).post?.channel.id).toBe("account-1");
  });

  it("asks the provider before it locks the campaign", async () => {
    const { approverHeaders, path, id } = await withPost();
    await invalidateSharedCache("social-channels");
    const asked = asksForChannels();
    const approved = await whileCampaignIsLocked(id, 1, async () => {
      const waiting = approve(approverHeaders, path, 2);
      await expect.poll(asksForChannels).toBe(asked + 1);
      return waiting;
    });
    expect(approved.statusCode).toBe(200);
  });

  it("says what the network would refuse, by file", async () => {
    const { edit, headers, id, approverHeaders, path } = await withChannels();
    const webp = await uploaded(headers, id, { bytes: await webpOf(1080, 1080) });
    const res = await edit({
      items: [{ assetId: webp.id }],
      post: post({ text: "a".repeat(2201) }),
    });
    const expected = [
      { assetId: null, reason: "text_too_long" },
      { assetId: webp.id, reason: "type_not_supported" },
    ];
    expect(res.json().problems).toEqual(expected);
    const refused = await approve(approverHeaders, path, 2);
    expect(refused.json().error.details.problems).toEqual(expected);
    const onX = await edit({ post: post({ channelId: "account-2" }) }, 2);
    expect(onX.json().problems).toEqual([]);
  });

  it("lets a text go out alone where the network does", async () => {
    const { edit, approverHeaders, path } = await withChannels();
    expect(reasonsOf((await edit({ post: post() })).json())).toEqual(["file_missing"]);
    await edit({ post: post({ channelId: "account-2", text: "" }) }, 2);
    expect(reason(await approve(approverHeaders, path, 3))).toBe("campaign_delivery_not_ready");
    await edit({ post: post({ channelId: "account-2" }) }, 3);
    expect((await approve(approverHeaders, path, 4)).statusCode).toBe(200);
  });

  it("does not send a file that may say where it was taken (H54)", async () => {
    const { headers, path, file, approverHeaders } = await withPost();
    await pool.query("UPDATE campaign_assets SET may_carry_location = true");
    expect((await detail(headers, path)).problems).toEqual([
      { assetId: file.id, reason: "may_carry_location" },
    ]);
    expect((await approve(approverHeaders, path, 2)).statusCode).toBe(409);
  });
});

describe("review accounts (H54, #1420)", () => {
  it("cannot choose a real channel", async () => {
    const { headers, edit } = await withChannels();
    await makeEveryoneReview();
    const res = await edit({ post: post() });
    expect([res.statusCode, reason(res)]).toEqual([400, "campaign_channel_unknown"]);
    expect((await call(headers, "GET", "/channels")).json()).toEqual({
      items: [],
      unavailable: [],
    });
  });

  it("cannot publish even with a channel already chosen and approved", async () => {
    const { delivery, headers, path } = await withApprovedPost();
    expect((await send(delivery.id)).id).toBe(delivery.id);
    await makeEveryoneReview();
    expect(await problems(headers, path)).toEqual(["channel_missing"]);
    await expect(send(delivery.id)).rejects.toMatchObject({
      details: { code: "campaign_delivery_not_ready" },
    });
  });
});

describe("the database keeps what was approved (H53, #1420)", () => {
  const POST = `INSERT INTO campaign_delivery_posts
      (delivery_id, channel_id, network, channel_name, placement, language, text)
    VALUES ($1, 'account-1', 'instagram', 'Example', 'feed', 'es', 'Hola')`;

  it.each([
    ["edits the text", "UPDATE campaign_delivery_posts SET text = 'x' WHERE delivery_id = $1"],
    [
      "edits the channel name",
      "UPDATE campaign_delivery_posts SET channel_name = 'x' WHERE delivery_id = $1",
    ],
    ["removes the post", "DELETE FROM campaign_delivery_posts WHERE delivery_id = $1"],
    [
      "edits an alternative text",
      "UPDATE campaign_delivery_items SET alt_text = 'x' WHERE delivery_id = $1",
    ],
  ])("refuses SQL that %s", async (_name, sql) => {
    const { delivery } = await withApprovedPost();
    await expect(pool.query(sql, [delivery.id])).rejects.toMatchObject({ code: "55006" });
  });

  it("refuses a post in an approved or canceled delivery and in an email", async () => {
    const { delivery, headers, path } = await withApprovedPost();
    await expect(pool.query(POST, [delivery.id])).rejects.toMatchObject({ code: "55006" });
    await call(headers, "POST", `${path}/cancel`);
    await pool.query("DELETE FROM campaign_delivery_posts WHERE delivery_id = $1", [delivery.id]);
    await expect(pool.query(POST, [delivery.id])).rejects.toMatchObject({ code: "55006" });
  });

  it("refuses a post and alternative texts in an email", async () => {
    const { delivery, id, file } = await withChannels("email");
    await expect(pool.query(POST, [delivery.id])).rejects.toMatchObject({ code: "55006" });
    const item = `INSERT INTO campaign_delivery_items
        (delivery_id, campaign_id, position, asset_id, alt_text) VALUES ($1, $2, 1, $3, $4)`;
    const values = [delivery.id, id, file.id];
    await expect(pool.query(item, [...values, "A"])).rejects.toMatchObject({ code: "55006" });
    await expect(pool.query(item, [...values, null])).resolves.toMatchObject({ rowCount: 1 });
  });

  it("refuses to change it in a closed edition, and reads it", async () => {
    const { edit, headers, path, saved, delivery } = await withPost();
    await pool.query(
      "UPDATE editions SET status = 'closed', closed_at = now() WHERE event_key = current_edition()",
    );
    const refused = await edit({ post: post({ text: "Outro" }) }, 2);
    expect([refused.statusCode, refused.json().error.code]).toEqual([409, "edition_closed"]);
    const remove = "DELETE FROM campaign_delivery_posts WHERE delivery_id = $1";
    await expect(pool.query(remove, [delivery.id])).rejects.toThrow(/closed/);
    expect((await detail(headers, path)).post).toEqual(saved.post);
  });
});

describe("two people at once (#1420)", () => {
  it("saves one of two texts and tells the other", async () => {
    const { edit, id, headers, path } = await withPost();
    const results = await whileCampaignIsLocked(id, 2, () =>
      Promise.all([
        edit({ post: post({ text: "One" }) }, 2),
        edit({ post: post({ text: "Two" }) }, 2),
      ]),
    );
    const saved = results.find((res) => res.statusCode === 200);
    const refused = results.find((res) => res !== saved);
    expect(reason(refused as never)).toBe("campaign_delivery_changed");
    expect((await detail(headers, path)).post).toEqual(saved?.json().post);
  });

  it("never approves a text the approver has not seen", async () => {
    const { edit, id, headers, path, approverHeaders } = await withPost();
    const results = await whileCampaignIsLocked(id, 2, () =>
      Promise.all([edit({ post: post({ text: "Late" }) }, 2), approve(approverHeaders, path, 2)]),
    );
    expect(results.filter((res) => res.statusCode === 200)).toHaveLength(1);
    const { status, post: kept } = await detail(headers, path);
    expect([
      ["draft", "Late"],
      ["approved", "Abrimos inscricións"],
    ]).toContainEqual([status, kept?.text]);
  });
});

async function webpOf(width: number, height: number): Promise<Buffer> {
  const { default: sharp } = await import("sharp");
  return sharp(await png(width, height))
    .webp()
    .toBuffer();
}

const makeEveryoneReview = () => pool.query("UPDATE users SET is_test_account = true");

describe("choosing a channel of several providers (#1420)", () => {
  const second = useSecondPublisher();
  const fails = () => second.failNext("GET /accounts", zernioError(500, "internal_error"));

  it("does not say that a channel is gone when its provider did not answer", async () => {
    const { edit } = await withChannels();
    fails();
    const unknown = await edit({ post: post({ channelId: "on-x" }) });
    expect(unknown.statusCode).toBe(503);
    expect(reason(unknown)).toBe("social_provider_unavailable");
    expect((await edit({ post: post() })).statusCode).toBe(200);
  });

  it("checks a post only against the provider that publishes it", async () => {
    const { edit, headers, path } = await withChannels();
    second.connect({ id: "on-x", platform: "twitter" });
    const saved = await edit({ post: post({ channelId: "on-x" }) });
    expect(saved.statusCode, saved.body).toBe(200);
    expect(await problems(headers, path)).toEqual([]);

    await invalidateSharedCache("social-channels");
    fails();
    expect(await problems(headers, path)).toEqual([]);

    second.accounts.length = 0;
    await invalidateSharedCache("social-channels");
    expect(await problems(headers, path)).toEqual(["channel_missing"]);
  });
});
