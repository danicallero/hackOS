import "./env.js";
import type { CampaignDelivery } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool, withTransaction } from "../../src/db/pool.js";
import {
  assignRole,
  asUser,
  createRole,
  createUser,
  createUserWithCapabilities,
  expectIdempotentReplay,
  useTestApp,
} from "../helpers.js";
import { mail } from "./email-fixtures.js";
import { agree, auditRows, type Method, reason, whileCampaignIsLocked } from "./fixtures.js";
import { outbox } from "./mail-fixtures.js";
import {
  allowPastEditions,
  createSender,
  fromPastEdition,
  pastAttendees,
  sendWorld,
} from "./send-fixtures.js";

const getApp = useTestApp();
const world = sendWorld(getApp);
const { call, withEmail, withApprovedEmail, withApproved, approve, detail } = world;
const { reachable, ready, readyForPast, send, started, state, stop } = world;

const auditOf = (deliveryId: number) => auditRows(deliveryId, "campaign_delivery");
const frozen = async () => {
  const { rows } = await pool.query(
    "SELECT user_id, status FROM campaign_send_recipients ORDER BY id",
  );
  return rows;
};
const nothingWasSent = async () => {
  expect(await frozen()).toEqual([]);
  expect(await outbox()).toEqual([]);
  expect((await pool.query("SELECT 1 FROM campaign_sends")).rows).toEqual([]);
};

describe("the audience of a delivery (H51, H53, #1420)", () => {
  it("is saved with the email, and changing it drops the approval", async () => {
    const { headers, path, deliveryId } = await withApprovedEmail();
    const { audience } = await reachable(1);
    const same = await detail(headers, path);
    const res = await call(headers, "PATCH", path, { basedOn: 3, audience });
    expect(res.json()).toMatchObject({ audience, status: "draft", revision: 4, approval: null });
    expect((await auditOf(deliveryId)).at(-1)).toMatchObject({
      ...{ action: "updated", changed_fields: ["audience", "status"] },
    });
    const kept = await call(headers, "PATCH", path, { basedOn: 4, audience });
    expect(kept.json().revision).toBe(4);
    expect(same.audience).not.toEqual(audience);
  });

  it("needs applications:review to be chosen by application state (H54)", async () => {
    const { headers, path, producer } = await withEmail();
    const { rows } = await pool.query(
      "INSERT INTO applications (name, template, event_key) VALUES ('Form', '[]', current_edition()) RETURNING id",
    );
    const audience = {
      ...{ version: 1, exclude: [] },
      include: [{ type: "application", applicationIds: [rows[0].id], statuses: ["rejected"] }],
    };
    const choose = () => call(headers, "PATCH", path, { basedOn: 2, audience });
    const refused = await choose();
    expect(refused.statusCode).toBe(403);
    expect(reason(refused)).toBe("campaign_audience_application_forbidden");
    await assignRole(producer, await createRole([CAPABILITIES.APPLICATIONS_REVIEW]));
    expect((await choose()).json()).toMatchObject({ audience, revision: 3 });
    // Another change of the email does not choose the audience again.
    await pool.query(
      "DELETE FROM user_roles WHERE user_id = $1 AND role_id = (SELECT max(id) FROM roles)",
      [producer],
    );
    const renamed = await call(headers, "PATCH", path, { basedOn: 3, name: "Otro", audience });
    expect(renamed.statusCode).toBe(200);
  });

  it("needs campaigns:past-editions to choose people of one (H8, #2139)", async () => {
    const { headers, path, producer } = await withEmail();
    await pastAttendees(1);
    const choose = () => call(headers, "PATCH", path, { basedOn: 2, audience: fromPastEdition });
    const refused = await choose();
    expect([refused.statusCode, reason(refused)]).toEqual([
      ...[403, "campaign_audience_editions_forbidden"],
    ]);
    await allowPastEditions(producer);
    expect((await choose()).json()).toMatchObject({ audience: fromPastEdition, problems: [] });
  });

  it("needs campaigns:past-editions to see them and to send to them (H8, #2139)", async () => {
    const { path, sender, senderHeaders } = await readyForPast(2);
    const look = () => call(senderHeaders, "GET", `${path}/recipients`);
    const start = () => send(senderHeaders, path, 2, 4);
    // The number is right, and not even that is told.
    for (const res of [await look(), await start()]) {
      expect([res.statusCode, reason(res)]).toEqual([403, "campaign_audience_editions_forbidden"]);
      expect(res.body).not.toContain("Past 0");
    }
    await nothingWasSent();
    await allowPastEditions(sender);
    expect((await look()).json()).toMatchObject({
      ...{ total: 2, items: [{ name: "Past 0" }, { name: "Past 1" }] },
      editions: [{ eventKey: "e2025", name: "E2025" }],
    });
    expect((await start()).statusCode).toBe(202);
    expect(await frozen()).toHaveLength(2);
  });

  it("is needed to approve an email and only fits in one", async () => {
    const { headers, approverHeaders, path } = await withEmail();
    const cleared = await call(headers, "PATCH", path, { basedOn: 2, audience: null });
    const problems = [{ assetId: null, reason: "audience_missing" }];
    expect(cleared.json()).toMatchObject({ audience: null, problems });
    const refused = await approve(approverHeaders, path, 3);
    expect(refused.json().error.details).toEqual({ code: "campaign_delivery_not_ready", problems });

    const social = await withApproved();
    const { audience } = await reachable(1);
    const res = await call(social.headers, "PATCH", social.path, { basedOn: 2, audience });
    expect([res.statusCode, reason(res)]).toEqual([400, "campaign_delivery_not_email"]);
    expect(await detail(social.headers, social.path)).not.toHaveProperty("audience");
  });

  it("stops the email when one of its groups is gone", async () => {
    const { headers, senderHeaders, path, roleId, audience } = await ready(1);
    await pool.query("UPDATE roles SET deleted_at = now() WHERE id = $1", [roleId]);
    const refused = await send(senderHeaders, path, 1);
    expect(refused.json().error.details).toEqual({
      code: "campaign_delivery_not_ready",
      problems: [{ assetId: null, reason: "audience_unavailable" }],
    });
    const saved = await call(headers, "PATCH", path, {
      ...{ basedOn: 3, audience: { ...audience, languages: ["es"] } },
    });
    expect(reason(saved)).toBe("campaign_audience_group_unavailable");
  });

  it("goes to someone chosen by hand, but is not saved with an account that is closed", async () => {
    const { headers, path, producer } = await withEmail();
    await assignRole(producer, await createRole([CAPABILITIES.CAMPAIGNS_SEND]));
    const { people } = await reachable(2);
    const [person, closed] = people as [number, number];
    await pool.query("UPDATE users SET account_state = 'removal_pending' WHERE id = $1", [closed]);
    const choose = (basedOn: number, userIds: number[]) =>
      call(headers, "PATCH", path, {
        basedOn,
        audience: { version: 1, include: [{ type: "people", userIds }], exclude: [] },
      });
    const refused = await choose(2, [person, closed]);
    expect([refused.statusCode, refused.json().error.details]).toEqual([
      400,
      { code: "campaign_audience_group_unavailable", userIds: [closed] },
    ]);
    expect((await choose(2, [person])).json()).toMatchObject({ revision: 3, problems: [] });
    const senderHeaders = asUser(await createSender());
    const seen = await call(senderHeaders, "GET", `${path}/recipients`);
    expect(seen.json()).toMatchObject({ items: [{ name: "Person 0" }], total: 1 });
  });

  it("needs campaigns:send to add people by hand, and not to keep them or take them out (H51)", async () => {
    const { headers, path, producer } = await withEmail();
    const { people } = await reachable(2);
    const [one, other] = people as [number, number];
    const byHand = (...userIds: number[]) =>
      userIds.length > 0 ? [{ type: "people", userIds }] : [];
    const choose = (basedOn: number, include: number[], exclude: number[]) =>
      call(headers, "PATCH", path, {
        basedOn,
        audience: {
          version: 1,
          include: [{ type: "checked_in" }, ...byHand(...include)],
          exclude: byHand(...exclude),
        },
      });
    const refused = async (...change: Parameters<typeof choose>) => {
      const res = await choose(...change);
      expect([res.statusCode, reason(res)]).toEqual([403, "campaign_audience_people_forbidden"]);
    };
    await refused(2, [one], []);
    await refused(2, [], [one]);
    await assignRole(producer, await createRole([CAPABILITIES.CAMPAIGNS_SEND]));
    expect((await choose(2, [one], [other])).statusCode).toBe(200);
    await pool.query(
      "DELETE FROM user_roles WHERE user_id = $1 AND role_id = (SELECT max(id) FROM roles)",
      [producer],
    );
    await refused(3, [one, other], []);
    expect((await choose(3, [one], [])).json()).toMatchObject({ revision: 4 });
  });

  it("does not change in the database while the email is approved", async () => {
    await withApprovedEmail();
    for (const change of [
      "UPDATE campaign_delivery_audiences SET audience = '{}'",
      "DELETE FROM campaign_delivery_audiences",
    ]) {
      await expect(pool.query(change)).rejects.toMatchObject({ code: "55006" });
    }
  });
});

describe("who would receive it (H51, H53, #1420)", () => {
  it("lists names without addresses, and only counts who is left out", async () => {
    const { sender, senderHeaders, path, deliveryId, id, roleId, people } = await ready(3);
    const silent = await createUser({ name: "Never asked" });
    await assignRole(silent, roleId);
    const list = async (query = "") =>
      (await call(senderHeaders, "GET", `${path}/recipients${query}`)).json();
    const body = await list();
    expect(body).toEqual({
      items: people.map((_id, n) => ({ name: `Person ${n}`, surname: null, language: "en" })),
      total: 3,
      leftOut: {
        ...{ review_account: 0, account_closed: 0, no_verified_address: 0, address_bounced: 0 },
        ...{ no_consent: 1, duplicate_address: 0 },
      },
      editions: [{ eventKey: "default", name: expect.any(String) }],
    });
    const second = await list("?limit=1&offset=1");
    expect(second).toMatchObject({ items: [{ name: "Person 1" }], total: 3 });
    expect((await auditOf(deliveryId)).slice(-1)).toEqual([
      expect.objectContaining({
        ...{ actor_id: sender, action: "recipients_viewed" },
        after: { campaignId: id, offset: 1, shown: 1, recipients: 3 },
      }),
    ]);
  });

  it("answers only for an email with an audience that was not sent", async () => {
    const { headers, path } = await withEmail(undefined, null);
    const senderHeaders = asUser(await createSender());
    const list = (at: string) => call(senderHeaders, "GET", `${at}/recipients`);
    expect(reason(await list(path))).toBe("campaign_delivery_not_ready");
    expect((await call(headers, "GET", `${path}/recipients`)).statusCode).toBe(403);
    expect(reason(await list((await withApproved()).path))).toBe("campaign_delivery_not_email");
    expect(reason(await list((await started(1)).path))).toBe("campaign_delivery_sent");
  });
});

describe("starting a send (H52, H53, #1420)", () => {
  it("fixes who receives it and queues one message each, all in one step", async () => {
    const { sender, senderHeaders, headers, path, deliveryId, id, roleId, people } = await ready(3);
    const silent = await createUser();
    await assignRole(silent, roleId);
    const res = await send(senderHeaders, path, 3);
    expect(res.statusCode, res.body).toBe(202);
    const leftOut = {
      ...{ review_account: 0, account_closed: 0, no_verified_address: 0, address_bounced: 0 },
      ...{ no_consent: 1, duplicate_address: 0 },
    };
    expect(res.json()).toEqual({
      ...{ revision: 3, status: "sending", stopReason: null, stoppedAt: null, results: null },
      startedBy: { name: "Test User", surname: null },
      startedAt: expect.any(String),
      ...{ waiting: 3, accepted: 0, unconfirmed: 0, failed: 0, leftOut },
    });
    expect(await frozen()).toEqual(people.map((user_id) => ({ user_id, status: "waiting" })));
    const queued = await outbox();
    expect(queued.map(({ user_id }) => user_id)).toEqual(people);
    expect(queued[0]).toMatchObject({
      ...{ category: "promotional", channel: "email", status: "queued" },
      payload: { template: "campaign.email", vars: { sendId: expect.any(Number) } },
    });
    expect((await auditOf(deliveryId)).at(-1)).toMatchObject({
      ...{ actor_id: sender, action: "send_started" },
      after: { campaignId: id, revision: 3, recipients: 3, leftOut: 1 },
    });
    const { startedAt } = res.json();
    expect(await detail(headers, path)).toMatchObject({ send: { status: "sending", startedAt } });

    // Somebody who joins later does not get in.
    await agree([silent]);
    expect(await frozen()).toHaveLength(3);
  });

  it("sends once when two people press at the same time", async () => {
    const { senderHeaders, path, id } = await ready(2);
    const other = asUser(await createSender());
    const results = await whileCampaignIsLocked(id, 2, () =>
      Promise.all([send(senderHeaders, path, 2), send(other, path, 2)]),
    );
    expect(results.map(({ statusCode }) => statusCode).sort((a, b) => a - b)).toEqual([202, 409]);
    const refused = results.find(({ statusCode }) => statusCode === 409);
    expect(refused && reason(refused)).toBe("campaign_delivery_sent");
    expect(await outbox()).toHaveLength(2);
  });

  it("sends once for a retried request", async () => {
    const { sender, path, deliveryId } = await ready(2);
    await expectIdempotentReplay(
      await getApp(),
      sender,
      {
        ...{ method: "POST", url: `/api/campaigns${path}/send`, key: "send-1" },
        payload: { revision: 3, recipients: 2 },
      },
      202,
      { entityType: "campaign_delivery", entityId: deliveryId, action: "send_started" },
    );
    expect(await outbox()).toHaveLength(2);
  });

  it("sends only the revision and the number of people that were confirmed", async () => {
    const { senderHeaders, path, roleId } = await ready(2);
    expect((await send(senderHeaders, path, 2, 2)).json().error.details).toEqual({
      ...{ code: "campaign_delivery_changed", revision: 3 },
    });
    const late = await createUser();
    await assignRole(late, roleId);
    await agree([late]);
    expect((await send(senderHeaders, path, 2)).json().error.details).toEqual({
      ...{ code: "campaign_send_recipients_changed", recipients: 3 },
    });
    expect((await send(senderHeaders, path, 0)).statusCode).toBe(400);
    await nothingWasSent();
    expect((await send(senderHeaders, path, 3)).statusCode).toBe(202);
  });

  it("refuses a draft, a social delivery, an archived campaign and a closed edition", async () => {
    const draft = await withEmail();
    const senderHeaders = asUser(await createSender());
    expect(reason(await send(senderHeaders, draft.path, 1, 2))).toBe(
      "campaign_delivery_not_approved",
    );
    const social = await withApproved();
    expect(reason(await send(senderHeaders, social.path, 1, 2))).toBe(
      "campaign_delivery_not_email",
    );
    const { headers, path, id } = await ready(1);
    await call(headers, "POST", `/${id}/archive`);
    expect(reason(await send(senderHeaders, path, 1))).toBe("campaign_archived");
    await call(headers, "POST", `/${id}/restore`);
    await pool.query(
      `UPDATE editions SET status = 'closed', closed_at = now() WHERE event_key = current_edition()`,
    );
    const closed = await send(senderHeaders, path, 1);
    expect([closed.statusCode, closed.json().error.code]).toEqual([409, "edition_closed"]);
    await nothingWasSent();
  });

  it("does not wait for whoever withdraws consent, and leaves them out", async () => {
    const { senderHeaders, path, people } = await ready(2);
    const holder = await pool.connect();
    try {
      await holder.query("BEGIN");
      await holder.query("SELECT 1 FROM users WHERE id = $1 FOR UPDATE", [people[1]]);
      await holder.query("UPDATE notification_preferences SET enabled = false WHERE user_id = $1", [
        people[1],
      ]);
      const sending = send(senderHeaders, path, 2);
      await expect
        .poll(async () => {
          const { rows } = await pool.query(
            `SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database()
              AND wait_event_type = 'Lock' AND query LIKE '%FOR SHARE%'`,
          );
          return rows[0].n;
        })
        .toBe(1);
      await holder.query("COMMIT");
      const refused = await sending;
      expect(refused.json().error.details).toEqual({
        ...{ code: "campaign_send_recipients_changed", recipients: 1 },
      });
    } finally {
      holder.release(true);
    }
    await nothingWasSent();
  });

  it("never crosses review accounts and real people", async () => {
    const { senderHeaders, sender, people, path, roleId } = await ready(2);
    const reviewer = people[1] as number;
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [reviewer]);
    expect((await send(senderHeaders, path, 1)).statusCode).toBe(202);
    expect((await frozen()).map(({ user_id }) => user_id)).toEqual([people[0]]);
    expect((await state(senderHeaders, path)).leftOut).toMatchObject({ review_account: 1 });

    // From the other side, a real campaign does not even exist.
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [sender]);
    for (const res of [
      await send(senderHeaders, path, 1),
      await call(senderHeaders, "GET", `${path}/recipients`),
      await call(senderHeaders, "GET", `${path}/send`),
      await stop(senderHeaders, path),
    ]) {
      expect(reason(res)).toBe("campaign_not_found");
    }
    expect(roleId).toBeGreaterThan(0);
  });

  it("lets a schedule start it without anybody confirming a number", async () => {
    const { senderHeaders, path, deliveryId } = await ready(2);
    const { startSend } = await import("../../src/modules/campaigns/sends.js");
    const bySchedule = () =>
      withTransaction((client) =>
        startSend(client, deliveryId, { actorId: null, revision: 3, accepts: () => true }),
      );
    await bySchedule();
    expect(await state(senderHeaders, path)).toMatchObject({ waiting: 2, startedBy: null });
    await expect(bySchedule()).rejects.toMatchObject({
      details: { code: "campaign_delivery_sent" },
    });
  });
});

describe("a delivery whose send started (H53, #1420)", () => {
  it("does not change, lose its approval or get canceled any more", async () => {
    const { headers, approverHeaders, senderHeaders, path } = await started(1);
    const before = await detail(headers, path);
    for (const res of [
      await call(headers, "PATCH", path, { basedOn: 3, name: "Late" }),
      await call(headers, "PATCH", path, { basedOn: 3, email: { en: mail() } }),
      await call(approverHeaders, "POST", `${path}/withdraw-approval`),
      await call(headers, "POST", `${path}/cancel`),
    ]) {
      expect([res.statusCode, reason(res)]).toEqual([409, "campaign_delivery_sent"]);
    }
    await stop(senderHeaders, path);
    expect(reason(await call(headers, "POST", `${path}/cancel`))).toBe("campaign_delivery_sent");
    expect(reason(await send(senderHeaders, path, 1))).toBe("campaign_delivery_sent");
    expect(await detail(headers, path)).toEqual({
      ...{ ...before, send: { ...before.send, status: "stopped" } },
    });
  });

  it("says in the list of deliveries which ones were sent", async () => {
    const { headers, id, deliveryId } = await started(1);
    const other = await call(headers, "POST", `/${id}/deliveries`, { kind: "email", name: "Mail" });
    const list = await call(headers, "GET", `/${id}/deliveries`);
    const sends = list.json().items.map((item: CampaignDelivery) => [item.id, item.send?.status]);
    expect(sends).toEqual([
      [other.json().id, undefined],
      [deliveryId, "sending"],
    ]);
  });

  it("needs campaigns:send for everything about the send", async () => {
    const { path, senderHeaders } = await ready(1);
    const others = asUser(
      await createUserWithCapabilities([
        ...[CAPABILITIES.CAMPAIGNS_READ, CAPABILITIES.CAMPAIGNS_WRITE],
        ...[CAPABILITIES.CAMPAIGNS_RENDER, CAPABILITIES.CAMPAIGNS_APPROVE],
        ...[CAPABILITIES.USERS_READ, CAPABILITIES.NOTIFICATIONS_SEND],
      ]),
    );
    const uses: [Method, string, Record<string, unknown>?][] = [
      ["GET", `${path}/recipients`],
      ["POST", `${path}/send`, { revision: 3, recipients: 1 }],
      ["GET", `${path}/send`],
      ["POST", `${path}/send/stop`],
    ];
    for (const [method, url, payload] of uses) {
      expect((await call({}, method, url, payload)).statusCode).toBe(401);
      expect((await call(others, method, url, payload)).statusCode, url).toBe(403);
      expect((await call(senderHeaders, method, url, payload)).statusCode, url).toBeLessThan(300);
    }
  });

  it("has no send to read or stop until it starts", async () => {
    const { senderHeaders, path } = await ready(1);
    for (const res of [
      await call(senderHeaders, "GET", `${path}/send`),
      await stop(senderHeaders, path),
    ]) {
      expect([res.statusCode, reason(res)]).toEqual([404, "campaign_send_not_found"]);
    }
  });
});
