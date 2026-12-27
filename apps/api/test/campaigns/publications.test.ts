import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { config } from "../../src/config.js";
import { pool, withTransaction } from "../../src/db/pool.js";
import { invalidateSharedCache } from "../../src/lib/shared-cache.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { auditRows, reason, whileCampaignIsLocked } from "./fixtures.js";
import {
  inAnHour,
  letTimePass,
  publicationWorld,
  savedPublication,
  work,
} from "./publication-fixtures.js";

const getApp = useTestApp();
const world = publicationWorld(getApp);
const { fake, call, detail, approve, create, createCampaign, createSender } = world;
const { publish, ready, requested, scheduled, inDoubt, accepted, published, withDraft, sent } =
  world;

const actions = async (deliveryId: number) =>
  (await auditRows(deliveryId, "campaign_delivery"))
    .map(({ action }) => action)
    .filter((action) => action.startsWith("publication"));

describe("asking for a post to go out (H53, #1420)", () => {
  it("keeps the instant, the zone, the revision and who asked, and sends nothing yet", async () => {
    const at = inAnHour();
    const { headers, path, delivery, sender, publication } = await requested({
      ...{ at, timeZone: "America/Bogota" },
    });
    expect(publication).toMatchObject({
      ...{ deliveryId: delivery.id, revision: 2, status: "scheduled" },
      schedule: { at, timeZone: "America/Bogota" },
      ...{ error: null, risk: null, providerPostId: null, url: null, content: null },
      ...{ sentAt: null, finishedAt: null },
    });
    expect(publication.author).not.toBeNull();
    expect((await detail(headers, path)).publication).toEqual(publication);
    await work();
    expect(fake.received.filter(({ method }) => method !== "GET")).toEqual([]);
    expect((await auditRows(delivery.id, "campaign_delivery")).at(-1)).toMatchObject({
      actor_id: sender,
      action: "publication_requested",
      after: {
        ...{ publicationId: publication.id, revision: 2 },
        schedule: { at, timeZone: "America/Bogota" },
      },
    });
  });

  it("tells apart the two times a clock says 02:30 when it goes back", async () => {
    const schedule = (offset: string) => ({
      ...{ at: `2099-10-25T02:30:00${offset}`, timeZone: "Europe/Madrid" },
    });
    const { act } = await requested(schedule("+02:00"));
    const first = (await act("reschedule", { schedule: schedule("+02:00") })).json();
    const second = (await act("reschedule", { schedule: schedule("+01:00") })).json();
    expect(first.schedule.at).toBe("2099-10-25T00:30:00.000Z");
    expect(second.schedule.at).toBe("2099-10-25T01:30:00.000Z");
  });

  it.each([
    ["a local time, which may happen twice or never", { at: "2099-03-29T02:30:00" }],
    ["an offset as the zone", { timeZone: "+02:00" }],
    ["a zone that does not exist", { timeZone: "Europe/Nowhere" }],
    ["no zone", { timeZone: undefined }],
  ])("refuses %s", async (_case, change) => {
    const { senderHeaders, path } = await ready();
    const schedule = { at: inAnHour(), timeZone: "Europe/Madrid", ...change };
    expect((await publish(senderHeaders, path, schedule)).statusCode).toBe(400);
  });

  it("refuses a time that has passed, also when rescheduling", async () => {
    const { act, senderHeaders, path, publication, now } = await scheduled();
    const past = { at: new Date(Date.now() - 1000).toISOString(), timeZone: "UTC" };
    expect(reason(await act("reschedule", { schedule: past }))).toBe("campaign_schedule_past");
    expect(await now()).toEqual(publication);
    expect(reason(await publish(senderHeaders, path, past))).toBe("campaign_schedule_past");
  });

  it("needs campaigns:send, which neither editing nor approving gives", async () => {
    const { path, publication } = await scheduled();
    const others = asUser(
      await createUserWithCapabilities([
        ...[CAPABILITIES.CAMPAIGNS_READ, CAPABILITIES.CAMPAIGNS_WRITE],
        ...[CAPABILITIES.CAMPAIGNS_RENDER, CAPABILITIES.CAMPAIGNS_APPROVE],
      ]),
    );
    expect((await publish(others, path)).statusCode).toBe(403);
    for (const [action, body] of [
      ["reschedule", { schedule: null }],
      ["cancel", undefined],
      ["resolve", { outcome: "published" }],
    ] as const) {
      const res = await call(
        others,
        "POST",
        `${path}/publications/${publication.id}/${action}`,
        body,
      );
      expect(res.statusCode, action).toBe(403);
    }
    expect((await call(others, "GET", `${path}/publications`)).json().total).toBe(1);
  });

  it("refuses a draft, a revision nobody saw and an email", async () => {
    const { headers, id, path, approverHeaders } = await withDraft();
    const { senderHeaders } = await createSender();
    const draft = await publish(senderHeaders, path, undefined, 1);
    expect(reason(draft)).toBe("campaign_delivery_not_approved");
    await approve(approverHeaders, path);
    const unseen = await publish(senderHeaders, path, undefined, 1);
    expect(unseen.json().error.details).toEqual({ code: "campaign_delivery_changed", revision: 2 });
    const email = await create(headers, id, [], "email");
    const wrong = await publish(senderHeaders, `/${id}/deliveries/${email.id}`, undefined, 1);
    expect(reason(wrong)).toBe("campaign_delivery_not_social");
  });

  it("refuses a disconnected channel and an archived campaign", async () => {
    const { headers, id, path, senderHeaders } = await ready();
    Object.assign(fake.accounts[0] as object, { needsReconnection: true });
    await invalidateSharedCache("social-channels");
    const refused = await publish(senderHeaders, path);
    expect(refused.json().error.details).toEqual({
      code: "campaign_delivery_not_ready",
      problems: [{ assetId: null, reason: "channel_disconnected" }],
    });
    await call(headers, "POST", `/${id}/archive`);
    expect(reason(await publish(senderHeaders, path))).toBe("campaign_archived");
  });

  it.each([
    "ZERNIO_API_KEY",
    "ZERNIO_PROFILE_ID",
  ] as const)("answers 503 without %s", async (name) => {
    const { senderHeaders, path, act, now } = await scheduled();
    config[name] = undefined;
    const refused = [
      await publish(senderHeaders, path),
      await act("reschedule", { schedule: null }),
    ];
    for (const res of refused) {
      expect(res.statusCode).toBe(503);
      expect(res.json().error.details).toEqual({
        ...{ code: "social_provider_not_configured", variable: name },
      });
    }
    expect((await act("cancel")).statusCode).toBe(200);
    expect(await now()).toMatchObject({ status: "canceled" });
  });

  it("starts only one of two people who publish at once", async () => {
    const { id, path, senderHeaders, delivery } = await ready();
    const other = await createSender();
    const answers = await whileCampaignIsLocked(id, 2, () =>
      Promise.all([publish(senderHeaders, path), publish(other.senderHeaders, path)]),
    );
    expect(answers.map(({ statusCode }) => statusCode).sort((a, b) => a - b)).toEqual([202, 409]);
    const refused = answers.filter(({ statusCode }) => statusCode === 409);
    expect(refused.map(reason)).toEqual(["campaign_delivery_scheduled"]);
    await Promise.all([work(), work()]);
    expect(fake.posts).toHaveLength(1);
    expect(await actions(delivery.id)).toEqual(["publication_requested", "publication_accepted"]);
  });

  it("does not let the database have two alive for one delivery", async () => {
    const { delivery } = await scheduled();
    const second = pool.query(
      "INSERT INTO campaign_publications (delivery_id, revision, publish_at) VALUES ($1, 2, now())",
      [delivery.id],
    );
    await expect(second).rejects.toMatchObject({ code: "23505" });
  });

  it("does not find a publication through another delivery or campaign", async () => {
    const { headers, id, delivery, publication, senderHeaders } = await scheduled();
    const sibling = await create(headers, id, []);
    const campaign = await createCampaign(headers, "Another campaign");
    for (const [wrong, code] of [
      [`/${id}/deliveries/${sibling.id}`, "campaign_publication_not_found"],
      [`/${campaign.id}/deliveries/${delivery.id}`, "campaign_delivery_not_found"],
    ]) {
      const path = `${wrong}/publications/${publication.id}/cancel`;
      const res = await call(senderHeaders, "POST", path);
      expect([res.statusCode, reason(res)]).toEqual([404, code]);
    }
  });
});

describe("the list of deliveries (#1420)", () => {
  it("says how far each post has got, and nothing about an email", async () => {
    const context = await scheduled();
    const email = await call(context.headers, "POST", context.path.replace(/\/\d+$/, ""), {
      kind: "email",
      name: "Welcome",
    });
    expect(email.statusCode, email.body).toBe(201);
    const list = await call(context.senderHeaders, "GET", context.path.replace(/\/\d+$/, ""));
    const [welcome, post] = list.json().items;
    expect(welcome).not.toHaveProperty("publication");
    expect(post.publication).toEqual({
      revision: 2,
      status: "scheduled",
      schedule: context.publication.schedule,
    });
  });

  it("keeps the posts that wait for their time, and not one that goes out at once", async () => {
    const waiting = await scheduled();
    const atOnce = await requested();
    const listed = async ({ path, headers }: typeof waiting) => {
      const list = `${path.replace(/\/\d+$/, "")}?scheduled=true`;
      return (await call(headers, "GET", list)).json().total;
    };
    expect(await listed(waiting)).toBe(1);
    expect(atOnce.publication).toMatchObject({ status: "scheduled", schedule: null });
    expect(await listed(atOnce)).toBe(0);
  });
});

describe("changing or canceling the schedule (H53, #1420)", () => {
  it("publishes at the new time and never at the old one", async () => {
    const { act, now, delivery } = await scheduled();
    const at = new Date(Date.now() + 7_200_000).toISOString();
    const moved = await act("reschedule", { schedule: { at, timeZone: "Atlantic/Canary" } });
    expect(moved.json()).toMatchObject({ schedule: { at, timeZone: "Atlantic/Canary" } });
    await work();
    expect(sent()).toHaveLength(0);
    const sooner = await act("reschedule", { schedule: null });
    expect(sooner.json()).toMatchObject({ status: "scheduled", schedule: null });
    await work();
    expect(await now()).toMatchObject({ status: "accepted" });
    expect(await actions(delivery.id)).toEqual([
      ...["publication_requested", "publication_rescheduled", "publication_rescheduled"],
      "publication_accepted",
    ]);
  });

  it("cancels once, sends nothing and lets the same delivery be published again", async () => {
    const { act, now, delivery, senderHeaders, path } = await scheduled();
    const canceled = await act("cancel");
    expect(canceled.json()).toMatchObject({ status: "canceled" });
    expect((await act("cancel")).json()).toEqual(canceled.json());
    await letTimePass("1 hour");
    await work();
    expect(fake.posts).toHaveLength(0);
    expect(await now()).toMatchObject({ status: "canceled" });
    expect(await actions(delivery.id)).toEqual(["publication_requested", "publication_canceled"]);
    expect((await publish(senderHeaders, path)).statusCode).toBe(202);
  });

  it("refuses both once it started", async () => {
    const { act } = await accepted();
    for (const res of [await act("cancel"), await act("reschedule", { schedule: null })]) {
      expect(res.json().error.details).toEqual({
        ...{ code: "campaign_publication_not_scheduled", status: "accepted" },
      });
    }
  });

  it("either cancels or publishes when both arrive at once", async () => {
    const { id, act, now } = await requested();
    const [canceled] = await whileCampaignIsLocked(id, 2, () =>
      Promise.all([act("cancel"), work()]),
    );
    const { status } = await now();
    expect([canceled.statusCode, status, fake.posts.length]).toEqual(
      canceled.statusCode === 200 ? [200, "canceled", 0] : [409, "accepted", 1],
    );
  });
});

describe("what a delivery on its way refuses (H53, #1420)", () => {
  const changes = async ({ headers, approverHeaders, path }: Awaited<ReturnType<typeof ready>>) => [
    await call(headers, "PATCH", path, { basedOn: 2, name: "Another" }),
    await call(approverHeaders, "POST", `${path}/withdraw-approval`),
    await call(headers, "POST", `${path}/cancel`),
  ];

  it.each([
    ["scheduled", scheduled, "campaign_delivery_scheduled"],
    ["accepted", accepted, "campaign_delivery_sent"],
    ["in doubt", () => inDoubt(true), "campaign_delivery_sent"],
    ["published", published, "campaign_delivery_sent"],
  ])("cannot change, and keeps its files, while it is %s", async (_state, reach, code) => {
    const context = await reach();
    const { headers, id, path, file, senderHeaders } = context;
    const before = await detail(headers, path);
    for (const res of await changes(context)) {
      expect([res.statusCode, reason(res)]).toEqual([409, code]);
    }
    const again = await publish(senderHeaders, path);
    expect([again.statusCode, reason(again)]).toEqual([409, code]);
    const deleted = await call(headers, "DELETE", `/${id}/assets/${file.id}`);
    expect(reason(deleted)).toBe("campaign_asset_in_use");
    expect(await detail(headers, path)).toEqual(before);
  });

  it("can change again once the schedule is canceled", async () => {
    const context = await scheduled();
    await context.act("cancel");
    const [edited] = await changes(context);
    expect(edited?.json()).toMatchObject({ status: "draft", name: "Another" });
  });
});

describe("saying how a post in doubt ended (#1420)", () => {
  it("closes it for good when it is on the network", async () => {
    const { act, delivery, senderHeaders, path, sender } = await inDoubt(true);
    const url = "https://x.example/post/1";
    const res = await act("resolve", { outcome: "published", url });
    expect(res.json()).toMatchObject({ status: "published", url, risk: null });
    expect((await auditRows(delivery.id, "campaign_delivery")).at(-1)).toMatchObject({
      ...{ actor_id: sender, action: "publication_resolved" },
      after: { outcome: "published" },
    });
    expect(reason(await publish(senderHeaders, path))).toBe("campaign_delivery_sent");
  });

  it("says the risk before letting anyone publish it again", async () => {
    const { act, now, senderHeaders, path, delivery, publication } = await inDoubt(false);
    for (const acceptedRisk of [undefined, "held_by_provider"]) {
      const res = await act("resolve", { outcome: "not_published", acceptedRisk });
      expect(res.statusCode).toBe(409);
      expect(res.json().error.details).toEqual({
        ...{ code: "campaign_publication_risk", risk: "may_be_published" },
      });
    }
    const body = { outcome: "not_published", acceptedRisk: "may_be_published" };
    expect((await act("resolve", body)).json()).toMatchObject({
      ...{ status: "failed", error: "campaign_publication_declared_failed" },
    });
    expect((await auditRows(delivery.id, "campaign_delivery")).at(-1).after).toMatchObject({
      ...{ outcome: "not_published", acceptedRisk: "may_be_published" },
    });
    await letTimePass("2 minutes");
    await work();
    expect(sent()).toHaveLength(1);

    const next = (await publish(senderHeaders, path)).json();
    await work();
    const [first, second] = await Promise.all(
      [publication, next].map(({ id }) => savedPublication(id)),
    );
    expect(second).toMatchObject({ status: "accepted" });
    expect(second.key).not.toBe(first.key);
    expect(await now()).toMatchObject({ status: "failed" });
  });

  it("asks nobody about a post that is not in doubt", async () => {
    const { act } = await accepted();
    const res = await act("resolve", { outcome: "published" });
    expect(res.json().error.details).toEqual({
      ...{ code: "campaign_publication_not_in_doubt", status: "accepted" },
    });
  });

  it("takes only secure addresses", async () => {
    const { act } = await inDoubt(true);
    for (const url of ["javascript:alert(1)", "http://x.example/1"]) {
      expect((await act("resolve", { outcome: "published", url })).statusCode).toBe(400);
    }
  });
});

describe("what happens around a schedule (H53, H54, #1420)", () => {
  it("cancels it with the campaign, and restoring does not bring it back", async () => {
    const { headers, id, now, delivery } = await scheduled();
    await call(headers, "POST", `/${id}/archive`);
    expect(await now()).toMatchObject({ status: "canceled", error: "campaign_archived" });
    expect((await actions(delivery.id)).at(-1)).toBe("publication_canceled");
    await call(headers, "POST", `/${id}/restore`);
    await letTimePass("1 hour");
    await work();
    expect(fake.posts).toHaveLength(0);
  });

  it("cancels it when its edition closes", async () => {
    const { now, publication } = await scheduled();
    await pool.query(
      "UPDATE editions SET status = 'closed', closed_at = now() WHERE event_key = current_edition()",
    );
    await work();
    expect(await savedPublication(publication.id)).toMatchObject({
      ...{ status: "canceled", error: "edition_closed", wait: null },
    });
    expect(await now()).toMatchObject({ status: "canceled" });
  });

  it("does not go out when whoever scheduled it removes the account", async () => {
    const { sender, headers, path, publication } = await scheduled();
    const { scrubRelationships } = await import("../../src/modules/account-removal/scrub.js");
    await withTransaction((client) => scrubRelationships(client, { id: sender } as never));
    await letTimePass("1 hour");
    await work();
    expect((await detail(headers, path)).publication).toMatchObject({
      ...{ id: publication.id, status: "failed", author: null },
      error: "campaign_publication_unauthorized",
    });
  });

  it("never publishes for a review account, however the post got there", async () => {
    const { publication, producer, now } = await requested();
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [producer]);
    await work();
    expect(await savedPublication(publication.id)).toMatchObject({
      ...{ status: "failed", error: "campaign_delivery_not_ready" },
    });
    expect(fake.received.filter(({ method }) => method !== "GET")).toEqual([]);
    expect(await now().catch(() => undefined)).toBeUndefined();
  });

  it("does not show a review account anything of a real campaign", async () => {
    const { path } = await ready();
    const { sender, senderHeaders } = await createSender();
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [sender]);
    expect(reason(await publish(senderHeaders, path))).toBe("campaign_not_found");
  });
});
