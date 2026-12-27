import "./env.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { config } from "../../src/config.js";
import { pool } from "../../src/db/pool.js";
import { PUBLISHER_OF } from "../../src/modules/campaigns/social/index.js";
import { useTestApp } from "../helpers.js";
import { zernioError } from "./fake-social-provider.js";
import { auditRows, reason } from "./fixtures.js";
import { expectEveryLanguage } from "./mail-fixtures.js";
import {
  killWorker,
  letTimePass,
  makeDue,
  publicationWorld,
  savedPublication,
  work,
} from "./publication-fixtures.js";
import { useSecondPublisher } from "./social-fixtures.js";

const getApp = useTestApp();
const world = publicationWorld(getApp);
const {
  fake,
  call,
  createSender,
  publish,
  requested,
  scheduled,
  inDoubt,
  accepted,
  published,
  sent,
} = world;

const uploads = () => fake.requests("POST /media/uploads");
const closeEdition = () =>
  pool.query(
    "UPDATE editions SET status = 'closed', closed_at = now() WHERE event_key = current_edition()",
  );

/** Who has a notice, whatever its channels. */
const told = async (template = "campaign.postNotPublished") => {
  const { rows } = await pool.query<{
    id: number;
    times: number;
    payload: Record<string, unknown>;
  }>(
    `SELECT user_id AS id, (count(*) / count(DISTINCT channel))::int AS times,
            (array_agg(payload))[1] AS payload
       FROM notification_outbox WHERE payload->>'template' = $1
      GROUP BY user_id ORDER BY user_id`,
    [template],
  );
  return rows;
};

const lastAudit = async (deliveryId: number) =>
  (await auditRows(deliveryId, "campaign_delivery")).at(-1);

describe("publishing (#1420)", () => {
  it("sends what was approved and keeps exactly that, with the references", async () => {
    const { now, key, file, delivery } = await accepted();
    const [request] = sent();
    expect(request?.headers["idempotency-key"]).toBe(key);
    expect(JSON.parse(String(request?.body))).toMatchObject({
      ...{ publishNow: true, externalId: key },
      platforms: [{ platform: "twitter", accountId: "account-x" }],
    });
    const [bytes] = fake.files.values();
    expect(bytes?.length).toBe(file.sizeBytes);
    const content = {
      channel: { id: "account-x", network: "x", name: "examplehack" },
      ...{ placement: "feed", language: "en", text: "" },
      files: [
        {
          ...{ assetId: file.id, sha256: file.sha256 },
          ...{ mimeType: file.mimeType, sizeBytes: file.sizeBytes },
        },
      ],
    };
    expect(await now()).toMatchObject({ providerPostId: "post-1", url: null, finishedAt: null });
    expect((await now()).content).toEqual(content);

    fake.settle(key, "published");
    await makeDue();
    await work();
    const done = await now();
    expect(done).toMatchObject({ status: "published", url: "https://social.example/post-1" });
    expect([done.revision, done.content]).toEqual([2, content]);
    expect(done.finishedAt).not.toBeNull();
    expect(sent()).toHaveLength(1);
    expect(await lastAudit(delivery.id)).toMatchObject({
      ...{ actor_id: null, action: "publication_published" },
    });
  });

  it("publishes once with several workers, after its time and not before", async () => {
    const { now } = await scheduled();
    await Promise.all([work(), work()]);
    expect(sent()).toHaveLength(0);
    await letTimePass("61 minutes");
    await Promise.all([work(), work(), work()]);
    expect(sent()).toHaveLength(1);
    expect(await now()).toMatchObject({ status: "accepted" });
  });

  it("goes out up to 15 minutes late, and later needs a person", async () => {
    const late = await requested();
    await letTimePass("14 minutes");
    await work();
    expect(await late.now()).toMatchObject({ status: "accepted" });

    const missed = await requested();
    await letTimePass("16 minutes");
    await work();
    expect(await missed.now()).toMatchObject({
      ...{ status: "failed", error: "campaign_publication_missed", sentAt: null },
    });
    expect(sent()).toHaveLength(1);
    expect((await publish(missed.senderHeaders, missed.path)).statusCode).toBe(202);
  });

  it.each([
    ["before uploading", "GET /accounts"],
    ["while its files were uploading", "PUT /storage/:id"],
  ])("sends nothing when its file is archived %s", async (_when, route) => {
    const { headers, id, file, now } = await requested();
    const { invalidateSharedCache } = await import("../../src/lib/shared-cache.js");
    await invalidateSharedCache("social-channels");
    fake.meanwhile(route, () => call(headers, "POST", `/${id}/assets/${file.id}/archive`));
    await work();
    expect(sent()).toHaveLength(0);
    expect(await now()).toMatchObject({ status: "failed", error: "campaign_delivery_not_ready" });
  });

  it("sends nothing when the time ran out during the upload", async () => {
    const { now } = await requested();
    await letTimePass("14 minutes 59 seconds");
    fake.meanwhile("PUT /storage/:id", () => new Promise((resolve) => setTimeout(resolve, 1500)));
    await work();
    expect(sent()).toHaveLength(0);
    expect(await now()).toMatchObject({ status: "failed", error: "campaign_publication_missed" });
  });

  it("sends nothing if the approved revision is not the one that was asked for", async () => {
    const { now, delivery } = await requested();
    await pool.query(
      "UPDATE campaign_deliveries SET status = 'draft', approved_at = NULL, approved_by = NULL, revision = 3",
    );
    await pool.query(
      "UPDATE campaign_deliveries SET status = 'approved', approved_at = now(), revision = 4 WHERE id = $1",
      [delivery.id],
    );
    await work();
    expect(sent()).toHaveLength(0);
    expect(await now()).toMatchObject({ status: "failed", error: "campaign_delivery_changed" });
  });

  describe("telling whoever can publish (H51)", () => {
    it("says why a post was not published", async () => {
      const { sender, publication } = await requested();
      fake.failNext("POST /posts", zernioError(400, "invalid_field_value"));
      await work();
      const { error } = await savedPublication(publication.id);
      expect(error).toBeTruthy();
      const [notice] = await told();
      expect(notice).toMatchObject({ id: sender, payload: { vars: { reasonCode: error } } });
      await work();
      expect(await told()).toHaveLength(1);
    });

    it("says once that a post is still in doubt", async () => {
      const { sender, now } = await accepted();
      for (const _look of [1, 2]) {
        await letTimePass("25 hours");
        await work();
        expect(await now()).toMatchObject({ status: "unknown" });
      }
      const notices = await told("campaign.postInDoubt");
      expect(notices).toEqual([expect.objectContaining({ id: sender, times: 1 })]);
    });
  });

  it("keeps quiet about a doubt that the next look can settle", async () => {
    await inDoubt(true);
    expect(await told("campaign.postInDoubt")).toEqual([]);
    await makeDue();
    await work();
    expect(await told("campaign.postInDoubt")).toEqual([]);
  });

  describe("when whoever scheduled it cannot publish any more (H53)", () => {
    const loseRoles = (userId: number) =>
      pool.query("DELETE FROM user_roles WHERE user_id = $1", [userId]);
    const unauthorized = { status: "failed", error: "campaign_publication_unauthorized" };

    it("sends nothing and tells who can publish, once", async () => {
      const { sender, id, headers, path, delivery } = await scheduled();
      const other = await createSender();
      const reviewer = await createSender();
      await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [reviewer.sender]);
      await loseRoles(sender);
      await letTimePass("61 minutes");
      await Promise.all([work(), work()]);
      await work();
      expect(sent()).toHaveLength(0);
      const { publication } = (await call(headers, "GET", path)).json();
      expect(publication).toMatchObject(unauthorized);
      const notices = await told();
      expect(notices.map((notice) => notice.id)).toEqual([other.sender]);
      expect(notices[0]?.payload).toMatchObject({
        ...{ campaignId: id, deliveryId: delivery.id },
        vars: { deliveryName: delivery.name, reasonCode: unauthorized.error },
      });
      expect(await lastAudit(delivery.id)).toMatchObject({
        ...{ actor_id: null, action: "publication_failed" },
      });
      expect((await publish(other.senderHeaders, path)).statusCode).toBe(202);
    });

    it("sends nothing when the permission goes while its files upload", async () => {
      const { sender, publication } = await requested();
      const other = await createSender();
      fake.meanwhile("PUT /storage/:id", () => loseRoles(sender));
      await work();
      expect(sent()).toHaveLength(0);
      expect((await told()).map((notice) => notice.id)).toEqual([other.sender]);
      expect(await savedPublication(publication.id)).toMatchObject(unauthorized);
    });

    it("goes out if someone who can publish moved it since", async () => {
      const { sender, path, publication } = await scheduled();
      const other = await createSender();
      const own = `${path}/publications/${publication.id}`;
      const body = { schedule: null };
      const moved = await call(other.senderHeaders, "POST", `${own}/reschedule`, body);
      expect(moved.statusCode, moved.body).toBe(200);
      await loseRoles(sender);
      await work();
      expect(sent()).toHaveLength(1);
      expect(await told()).toEqual([]);
    });

    it.each([
      { template: "campaign.postNotPublished", reasonCode: "campaign_publication_missed" },
      { template: "campaign.postNotPublished", reasonCode: "a_code_without_copy" },
      { template: "campaign.postInDoubt" },
    ])("writes the notice in every language: %o", ({ template, reasonCode }) => {
      expectEveryLanguage(template, reasonCode);
    });
  });

  it("waits without the variables, sends nothing, and says it when the time is gone", async () => {
    const { now } = await requested();
    config.ZERNIO_API_KEY = undefined;
    await work();
    expect(await now()).toMatchObject({
      ...{ status: "scheduled", error: "social_provider_not_configured" },
    });
    await letTimePass("16 minutes");
    await work();
    expect(await now()).toMatchObject({ status: "failed", error: "campaign_publication_missed" });
    expect(fake.posts).toHaveLength(0);
  });

  it("refuses another environment's account and keeps waiting", async () => {
    const { now } = await requested();
    Object.assign(fake.accounts[0] as object, { profile: { id: "other", name: "other.example" } });
    await work();
    expect(await now()).toMatchObject({ status: "scheduled", error: "social_provider_refused" });
    expect(sent()).toHaveLength(0);
  });

  it("tries again with the same key and files when nothing got there", async () => {
    const { now, publication } = await requested();
    const wait = { ...zernioError(429, "rate_limited"), headers: { "retry-after": "50" } };
    fake.failNext("POST /posts", wait);
    await work();
    expect(await now()).toMatchObject({
      ...{ status: "scheduled", error: "social_rate_limited", sentAt: null, content: null },
    });
    const first = await savedPublication(publication.id);
    expect(first.wait).toBeGreaterThan(45);
    await work();
    expect(sent()).toHaveLength(1);
    await makeDue();
    await work();
    expect(await now()).toMatchObject({ status: "accepted", error: null });
    const [refused, taken] = sent();
    expect(String(taken?.body)).toBe(String(refused?.body));
    expect(uploads()).toHaveLength(1);
  });

  it("does not wait longer than the window, whatever the provider asks for", async () => {
    const { publication } = await requested();
    const wait = { ...zernioError(429, "rate_limited"), headers: { "retry-after": "86400" } };
    fake.failNext("POST /posts", wait);
    await work();
    expect((await savedPublication(publication.id)).wait).toBeLessThanOrEqual(15 * 60);
  });

  it("starts from scratch when it is rescheduled after a try that got nowhere", async () => {
    const { act, now, publication } = await requested();
    fake.failNext("POST /posts", zernioError(429, "rate_limited"));
    await work();
    const first = await savedPublication(publication.id);
    expect((await act("reschedule", { schedule: null })).statusCode).toBe(200);
    await work();
    expect(await now()).toMatchObject({ status: "accepted" });
    expect((await savedPublication(publication.id)).key).not.toBe(first.key);
    expect(uploads()).toHaveLength(2);
  });

  it("ends when the content is refused, and keeps the provider's words out of logs and audit", async () => {
    const { now, delivery, senderHeaders, path } = await requested();
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const words = "The word SECRETWORD is not allowed";
    fake.failNext("POST /posts", zernioError(400, "invalid_field_value", words));
    await work();
    expect(await now()).toMatchObject({
      ...{ status: "failed", error: "social_content_rejected", providerReason: words },
    });
    const { rows } = await pool.query("SELECT after FROM audit_log");
    expect(JSON.stringify([rows, logged.mock.calls])).not.toContain("SECRETWORD");
    expect(await lastAudit(delivery.id)).toMatchObject({
      ...{ action: "publication_failed", after: { reason: "social_content_rejected" } },
    });
    expect((await publish(senderHeaders, path)).statusCode).toBe(202);
  });

  it("does not hold the campaign while the provider answers", async () => {
    const { headers, id, now } = await requested();
    let renamed = 0;
    fake.meanwhile("POST /posts", async () => {
      renamed = (await call(headers, "PATCH", `/${id}`, { name: "Renamed" })).statusCode;
    });
    await work();
    expect(renamed).toBe(200);
    expect(await now()).toMatchObject({ status: "accepted" });
  });

  it("takes nothing new once it is told to stop", async () => {
    const { now } = await requested();
    await work(AbortSignal.abort());
    expect(await now()).toMatchObject({ status: "scheduled" });
  });
});

describe("when nobody knows if it was published (#1420)", () => {
  it("finds the post that did go out and never sends another", async () => {
    const { now, publication, act } = await inDoubt(true);
    expect((await act("cancel")).statusCode).toBe(409);
    expect((await savedPublication(publication.id)).wait).toBeGreaterThan(50);
    await letTimePass("61 seconds");
    await work();
    expect(await now()).toMatchObject({ status: "accepted", providerPostId: "post-1" });
    expect(sent()).toHaveLength(1);
  });

  it("does not trust that it is missing before a minute", async () => {
    const { now } = await inDoubt(false);
    await letTimePass("40 seconds");
    await work();
    expect(fake.requests("GET /posts")).toHaveLength(1);
    expect(await now()).toMatchObject({ status: "unknown" });
    expect(sent()).toHaveLength(1);
  });

  it("then repeats the same request, once with several workers", async () => {
    const { now } = await inDoubt(false);
    await letTimePass("61 seconds");
    await Promise.all([work(), work(), work()]);
    const [first, second, ...others] = sent();
    expect(others).toEqual([]);
    expect(second?.headers["idempotency-key"]).toBe(first?.headers["idempotency-key"]);
    expect(String(second?.body)).toBe(String(first?.body));
    expect(uploads()).toHaveLength(1);
    expect(fake.posts).toHaveLength(1);
    expect(await now()).toMatchObject({ status: "accepted" });
  });

  it.each([
    ["a duplicate, which may be itself", zernioError(409, "duplicate_content")],
    ["a disconnected account", zernioError(409, "account_reconnect_required")],
    ["a limit", zernioError(429, "rate_limited")],
  ])("stays in doubt when repeating it is refused as %s", async (_case, answer) => {
    const { now } = await inDoubt(false);
    fake.failNext("POST /posts", answer);
    await letTimePass("61 seconds");
    await work();
    expect(sent()).toHaveLength(2);
    expect(await now()).toMatchObject({ status: "unknown", risk: "may_be_published" });
  });

  it.each([
    ["the window is over", () => letTimePass("16 minutes")],
    ["the search says nothing", async () => fake.failNext("GET /posts", { status: 500 })],
    ["the edition is closed", closeEdition],
  ])("leaves it to a person when %s", async (_case, prepare) => {
    const { publication } = await inDoubt(false);
    await letTimePass("61 seconds");
    await prepare();
    await work();
    expect(sent()).toHaveLength(1);
    expect(await savedPublication(publication.id)).toMatchObject({ status: "unknown" });
  });

  it("does not repeat it when it may no longer go out", async () => {
    const { headers, id, now } = await inDoubt(false);
    await call(headers, "POST", `/${id}/archive`);
    await letTimePass("61 seconds");
    await work();
    expect(sent()).toHaveLength(1);
    expect(await now()).toMatchObject({ status: "unknown" });
  });

  it("does not repeat it if a person decides while the search answers", async () => {
    const { act, now } = await inDoubt(false);
    fake.meanwhile("GET /posts", () =>
      act("resolve", { outcome: "not_published", acceptedRisk: "may_be_published" }),
    );
    await letTimePass("61 seconds");
    await work();
    expect(sent()).toHaveLength(1);
    expect(await now()).toMatchObject({ status: "failed" });
  });

  it("recovers a worker that died before calling, as if it had not started", async () => {
    const { now } = await requested();
    await killWorker("before");
    await work();
    await work();
    expect(sent()).toHaveLength(1);
    expect(await now()).toMatchObject({ status: "accepted" });
  });

  it("recovers a worker that died after calling, without a second post", async () => {
    const { now } = await accepted();
    await killWorker("after");
    await work();
    await work();
    expect(sent()).toHaveLength(1);
    expect(await now()).toMatchObject({ status: "accepted", providerPostId: "post-1" });
  });

  it("does not touch what another worker has in its hands", async () => {
    await requested();
    fake.meanwhile("POST /posts", () => work());
    await work();
    expect(sent()).toHaveLength(1);
    expect(fake.requests("GET /posts")).toHaveLength(0);
  });
});

describe("what the provider says later (#1420)", () => {
  const refusedByNetwork = { message: "Try later", category: "platform_rate_limit" };

  it("ends as failed when the network refuses it, and only a person tries again", async () => {
    const { now, key, senderHeaders, path } = await accepted();
    fake.settle(key, "failed", refusedByNetwork);
    await makeDue();
    await work();
    expect(await now()).toMatchObject({
      ...{ status: "failed", error: "social_rate_limited", providerReason: "Try later" },
    });
    await letTimePass("2 minutes");
    await work();
    expect(sent()).toHaveLength(1);
    expect((await publish(senderHeaders, path)).statusCode).toBe(202);
  });

  it("does not repeat a post that the network refuses in the very first answer", async () => {
    const { now } = await requested();
    fake.meanwhile("POST /posts", async () => {
      const { key } = (await pool.query("SELECT attempt_key AS key FROM campaign_publications"))
        .rows[0];
      const leg = { accountId: "account-x", status: "failed", platformPostUrl: null };
      const post = { id: "post-9", status: "failed", externalId: key };
      const platforms = [{ ...leg, error: refusedByNetwork }];
      fake.failNext("POST /posts", { status: 201, body: { ...post, platforms } });
    });
    await work();
    expect(await now()).toMatchObject({ status: "failed", error: "social_rate_limited" });
  });

  it("needs a person after a day without a result, and never sends it again", async () => {
    const { now, act } = await accepted();
    await letTimePass("23 hours");
    await work();
    expect(await now()).toMatchObject({ status: "accepted" });
    await letTimePass("2 hours");
    await work();
    expect(await now()).toMatchObject({ status: "unknown", risk: "held_by_provider" });
    const body = { outcome: "not_published", acceptedRisk: "may_be_published" };
    expect(reason(await act("resolve", body))).toBe("campaign_publication_risk");
    fake.posts.length = 0;
    await letTimePass("2 hours");
    await work();
    expect(await now()).toMatchObject({ status: "unknown" });
    expect(sent()).toHaveLength(1);
  });

  it("never sends again what the provider had taken, even if it does not find it", async () => {
    const { now } = await accepted();
    fake.posts.length = 0;
    await letTimePass("2 minutes");
    await work();
    expect(sent()).toHaveLength(1);
    expect(await now()).toMatchObject({ status: "accepted" });
  });

  it("still notices, days later, that the provider published what it held", async () => {
    const { now, key } = await accepted();
    await letTimePass("2 days");
    await work();
    fake.settle(key, "published");
    await letTimePass("4 days");
    await work();
    expect(await now()).toMatchObject({ status: "published" });
  });

  it("stops asking after eight days", async () => {
    const { publication } = await accepted();
    await letTimePass("9 days");
    await work();
    expect(await savedPublication(publication.id)).toMatchObject({ status: "unknown", wait: null });
  });

  it("takes a correction of the provider, and nothing else, after publishing", async () => {
    const { now, key } = await published();
    fake.settle(key, "cancelled");
    await makeDue();
    await work();
    expect(await now()).toMatchObject({ status: "published" });
    fake.settle(key, "failed", { message: "Removed", category: "platform_rejected" });
    await makeDue();
    await work();
    expect(await now()).toMatchObject({ status: "failed", error: "social_content_rejected" });
  });

  it("records what happened even if the edition closed meanwhile", async () => {
    const { publication, key } = await accepted();
    await closeEdition();
    fake.settle(key, "published");
    await makeDue();
    await work();
    expect(await savedPublication(publication.id)).toMatchObject({ status: "published" });
  });
});

describe("what the database refuses (#1420)", () => {
  it.each([
    ["to wait again after the provider has it", "status = 'scheduled', called_at = NULL"],
    ["to be sent again after the provider has it", "status = 'publishing'"],
    [
      "to be canceled after it was sent",
      "status = 'canceled', called_at = NULL, finished_at = now()",
    ],
    ["another key once it was sent", "attempt_key = gen_random_uuid()"],
    ["another content once it was sent", "content = '{}'::jsonb"],
    ["another revision", "revision = 7"],
  ])("%s", async (_case, change) => {
    await accepted();
    const update = pool.query(`UPDATE campaign_publications SET ${change}`);
    await expect(update).rejects.toMatchObject({ code: "55006" });
  });
});

describe("publishing with several providers (#1420)", () => {
  const second = useSecondPublisher();
  beforeEach(() => {
    second.connect({ id: "account-x", platform: "twitter", displayName: "examplehack" });
  });

  it("sends and follows a post at the one of its network, with the other off", async () => {
    config.ZERNIO_API_KEY = undefined;
    const { now, publication } = await requested();
    second.failNext("POST /posts", "publish_then_cut");
    await work();
    expect(await now()).toMatchObject({ status: "unknown" });
    const { key } = await savedPublication(publication.id);
    second.settle(key, "published");
    await makeDue();
    await work();
    expect(await now()).toMatchObject({ status: "published" });
    expect(second.requests("POST /posts")).toHaveLength(1);
    expect(fake.received).toHaveLength(0);
  });

  it("does not offer to publish where the provider of the network is off", async () => {
    const { senderHeaders, path } = await world.ready();
    PUBLISHER_OF.x = { ...PUBLISHER_OF.x, connect: PUBLISHER_OF.instagram.connect };
    config.ZERNIO_API_KEY = undefined;
    const res = await publish(senderHeaders, path);
    expect(res.statusCode).toBe(503);
    expect(res.json().error.details).toEqual({
      code: "social_provider_not_configured",
      variable: "ZERNIO_API_KEY",
    });
  });
});
