import "./env.js";
import { describe, expect, it } from "vitest";
import { pool, withTransaction } from "../../src/db/pool.js";
import { useTestApp } from "../helpers.js";
import { mail } from "./email-fixtures.js";
import { agree, auditRows } from "./fixtures.js";
import { dispatch, dispatchCampaign, fakeRelay, makeMailDue, outbox } from "./mail-fixtures.js";
import { sendWorld, statusOf } from "./send-fixtures.js";
import { publishWinners, winnerWorld } from "./winner-fixtures.js";

const getApp = useTestApp();
const world = sendWorld(getApp);
const { call, started, state, stop, send, ready, rendered, create, approve } = world;
const { winner } = winnerWorld(world);
const { sent, fail, drop, hold } = fakeRelay();

const addressOf = async (userId: number | undefined): Promise<string> =>
  (await pool.query("SELECT email FROM users WHERE id = $1", [userId])).rows[0].email;
const lastAudit = async (deliveryId: number) =>
  (await auditRows(deliveryId, "campaign_delivery")).at(-1);
/** The next failure is the last one the outbox allows. */
const spendAttempts = () =>
  pool.query("UPDATE notification_outbox SET attempts = 53, next_attempt_at = now()");
/** Nobody's role reaches a closed edition, so this reads what the API would answer. */
const readState = async (deliveryId: number) => {
  const { readSend } = await import("../../src/modules/campaigns/send-state.js");
  return readSend(pool, deliveryId);
};
const closeEdition = () =>
  pool.query(
    `UPDATE editions SET status = 'closed', closed_at = now() WHERE event_key = current_edition()`,
  );

describe("each message of a send (H51, H52, #1420)", () => {
  it("goes to each person in their language, with their own way to unsubscribe", async () => {
    const { people, senderHeaders, path } = await started(2, () => ({
      es: mail({ subject: "Inscripciones abiertas" }),
      en: mail({ subject: "Applications are open" }),
    }));
    await pool.query("UPDATE users SET language = 'es' WHERE id = $1", [people[1]]);
    expect(await dispatchCampaign()).toMatchObject({ claimed: 2, sent: 2 });
    expect(sent.map(({ to, subject }) => [to, subject])).toEqual([
      [await addressOf(people[0]), "Applications are open"],
      [await addressOf(people[1]), "Inscripciones abiertas"],
    ]);
    const [first, second] = sent;
    expect(first?.headers).toMatchObject({
      "List-Unsubscribe": expect.stringMatching(
        new RegExp(`^<http.*/api/unsubscribe/${people[0]}\\.[\\w-]+>$`),
      ),
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      "Auto-Submitted": "auto-generated",
    });
    expect(first?.html).toContain(`/unsubscribe#token=${people[0]}.`);
    expect(first?.text).toContain(`/unsubscribe#token=${people[0]}.`);
    expect(second?.html).toContain(`/unsubscribe#token=${people[1]}.`);
    expect(first?.from).not.toBe("");
    expect(await state(senderHeaders, path)).toMatchObject({
      ...{ status: "finished", waiting: 0, accepted: 2, unconfirmed: 0, failed: 0 },
    });
    expect(await dispatchCampaign()).toMatchObject({ claimed: 0 });
  });

  it("does not reach who took consent back, lost the address or closed the account", async () => {
    const { people, senderHeaders, path } = await started(4);
    await agree([people[0] as number], false);
    await pool.query("UPDATE users SET email_verified = false WHERE id = $1", [people[1]]);
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [people[2]]);
    expect(await dispatchCampaign()).toMatchObject({ claimed: 4, sent: 1, superseded: 3 });
    expect(sent.map(({ to }) => to)).toEqual([await addressOf(people[3])]);
    const now = await state(senderHeaders, path);
    expect(now).toMatchObject({ status: "finished", accepted: 1 });
    expect(now.leftOut).toMatchObject({ no_consent: 1, no_verified_address: 1, review_account: 1 });
  });

  it("follows somebody who changed their address", async () => {
    const { people } = await started(1);
    await pool.query("UPDATE users SET email = 'moved@example.com' WHERE id = $1", [people[0]]);
    await dispatchCampaign();
    expect(sent.map(({ to }) => to)).toEqual(["moved@example.com"]);
  });
});

describe("a relay or a worker that fails (H52, #1420)", () => {
  it("tries again after a refusal, and gives up after the last attempt", async () => {
    const { people, senderHeaders, path } = await started(1);
    fail("451 try later", { responseCode: 451 });
    expect(await dispatchCampaign()).toMatchObject({ failed: 1 });
    expect(await state(senderHeaders, path)).toMatchObject({ status: "sending", waiting: 1 });
    await spendAttempts();
    fail("connect ECONNREFUSED");
    expect(await dispatchCampaign()).toMatchObject({ parked: 1 });
    expect(await statusOf(people[0] as number)).toEqual({ status: "failed", reason: null });
    expect(await state(senderHeaders, path)).toMatchObject({ status: "finished", failed: 1 });
    expect(sent).toEqual([]);
  });

  it("delivers it once when a later attempt works", async () => {
    const { senderHeaders, path } = await started(1);
    fail("connect ECONNREFUSED");
    await dispatchCampaign();
    await makeMailDue();
    await dispatchCampaign();
    await makeMailDue();
    await dispatchCampaign();
    expect(sent).toHaveLength(1);
    expect(await state(senderHeaders, path)).toMatchObject({ accepted: 1, failed: 0 });
  });

  it("never repeats a message the relay may already have", async () => {
    const { senderHeaders, path } = await started(1);
    drop();
    expect(await dispatchCampaign()).toMatchObject({ parked: 1 });
    await makeMailDue();
    await dispatchCampaign();
    expect(sent).toEqual([]);
    expect(await state(senderHeaders, path)).toMatchObject({
      ...{ status: "finished", unconfirmed: 1, accepted: 0, waiting: 0 },
    });
  });

  it("does not repeat the message of a worker that died half way", async () => {
    const { senderHeaders, path } = await started(2);
    let release = () => {};
    const isHeld = new Promise<void>((resolve) => {
      hold(() => {
        resolve();
        return new Promise<void>((done) => {
          release = done;
        });
      });
    });
    const dying = dispatchCampaign();
    await isHeld;
    // Its lease ends while it hangs, and another worker takes over.
    await makeMailDue();
    expect(await dispatchCampaign()).toMatchObject({ claimed: 2, sent: 1, superseded: 1 });
    expect(await state(senderHeaders, path)).toMatchObject({ accepted: 1, unconfirmed: 1 });
    expect(sent).toHaveLength(1);
    release();
    await dying;
    // It was alive after all, and its message did leave.
    expect(sent).toHaveLength(2);
    expect(await state(senderHeaders, path)).toMatchObject({ accepted: 2, unconfirmed: 0 });
  });
});

describe("an attempt that breaks before its turn (H52, #1420)", () => {
  /** One turn while the content of the email cannot be read. */
  async function dispatchBroken() {
    await pool.query("ALTER TABLE campaign_delivery_emails RENAME TO unreadable_emails");
    try {
      return await dispatchCampaign();
    } finally {
      await pool.query("ALTER TABLE unreadable_emails RENAME TO campaign_delivery_emails");
    }
  }
  /** As a worker leaves it when it dies with the message at the relay. */
  const dieSending = () => pool.query("UPDATE campaign_send_recipients SET status = 'sending'");

  it("never sends again what an earlier one may have delivered", async () => {
    const { people, senderHeaders, path } = await started(1);
    await dieSending();
    expect(await dispatchBroken()).toMatchObject({ failed: 1 });
    expect(await statusOf(people[0] as number)).toEqual({ status: "sending", reason: null });
    await makeMailDue();
    expect(await dispatchCampaign()).toMatchObject({ sent: 0, superseded: 1 });
    expect(sent).toEqual([]);
    expect(await state(senderHeaders, path)).toMatchObject({ status: "finished", unconfirmed: 1 });
  });

  it("goes on later for somebody who was still waiting", async () => {
    const { senderHeaders, path } = await started(1);
    expect(await dispatchBroken()).toMatchObject({ failed: 1 });
    expect(await state(senderHeaders, path)).toMatchObject({ status: "sending", waiting: 1 });
    await makeMailDue();
    expect(await dispatchCampaign()).toMatchObject({ sent: 1 });
  });

  it("leaves nobody half way when it was the last one", async () => {
    const { people, senderHeaders, path } = await started(2);
    await dieSending();
    await pool.query("UPDATE campaign_send_recipients SET status = 'waiting' WHERE user_id = $1", [
      people[1],
    ]);
    await spendAttempts();
    expect(await dispatchBroken()).toMatchObject({ parked: 2 });
    expect(await state(senderHeaders, path)).toMatchObject({
      ...{ status: "finished", unconfirmed: 1, failed: 1, waiting: 0 },
    });
  });
});

describe("stopping a send (H52, H53, #1420)", () => {
  it("keeps what has not left from leaving, once", async () => {
    const { sender, senderHeaders, path, deliveryId, id } = await started(3);
    // The first message is at the relay while somebody stops the send.
    hold(async () => {
      const res = await stop(senderHeaders, path);
      expect(res.json()).toMatchObject({ status: "stopped", waiting: 1 });
    });
    expect(await dispatchCampaign()).toMatchObject({ claimed: 3, sent: 1, superseded: 2 });
    expect(sent).toHaveLength(1);
    const now = await state(senderHeaders, path);
    expect(now).toMatchObject({
      ...{ status: "stopped", stopReason: "requested", stoppedAt: expect.any(String) },
      ...{ waiting: 0, accepted: 1, leftOut: expect.objectContaining({ stopped: 2 }) },
    });
    expect((await stop(senderHeaders, path)).json()).toEqual(now);
    const stops = (await auditRows(deliveryId, "campaign_delivery")).filter(
      ({ action }) => action === "send_stopped",
    );
    expect(stops).toEqual([
      expect.objectContaining({
        actor_id: sender,
        after: { campaignId: id, notSent: 2 },
      }),
    ]);
  });

  it("does not try again a message that failed while the send was being stopped", async () => {
    const { senderHeaders, path } = await started(2);
    fail("451 try later", { responseCode: 451 });
    hold(() => stop(senderHeaders, path));
    await dispatchCampaign();
    await makeMailDue();
    await dispatchCampaign();
    expect(sent).toEqual([]);
    expect(await state(senderHeaders, path)).toMatchObject({
      ...{ waiting: 0, leftOut: expect.objectContaining({ stopped: 2 }) },
    });
  });

  it("stops a send with only the message that is leaving", async () => {
    const { senderHeaders, path } = await started(1);
    fail("451 try later", { responseCode: 451 });
    hold(async () => {
      expect((await stop(senderHeaders, path)).json()).toMatchObject({ status: "stopped" });
    });
    await dispatchCampaign();
    await makeMailDue();
    await dispatchCampaign();
    expect(sent).toEqual([]);
    expect(await state(senderHeaders, path)).toMatchObject({
      ...{ status: "stopped", stopReason: "requested", waiting: 0 },
      ...{ leftOut: expect.objectContaining({ stopped: 1 }) },
    });
  });

  it("changes nothing in a send that finished", async () => {
    const { headers, id, senderHeaders, path } = await started(1);
    await dispatchCampaign();
    const finished = await state(senderHeaders, path);
    expect((await stop(senderHeaders, path)).json()).toEqual(finished);
    await call(headers, "POST", `/${id}/archive`);
    expect(await state(senderHeaders, path)).toEqual(finished);
  });

  it("stops with its campaign, and restoring the campaign does not bring it back", async () => {
    const { headers, id, senderHeaders, path, producer, deliveryId } = await started(2);
    await call(headers, "POST", `/${id}/archive`);
    expect(await lastAudit(deliveryId)).toMatchObject({ actor_id: producer });
    await call(headers, "POST", `/${id}/restore`);
    expect(await dispatchCampaign()).toMatchObject({ sent: 0, superseded: 2 });
    expect(await state(senderHeaders, path)).toMatchObject({
      ...{ status: "stopped", stopReason: "campaign_archived", waiting: 0 },
    });
  });

  it("stops by itself when its edition closes", async () => {
    const { deliveryId } = await started(2);
    await closeEdition();
    expect(await dispatchCampaign()).toMatchObject({ sent: 0, superseded: 2 });
    expect(sent).toEqual([]);
    expect(await readState(deliveryId)).toMatchObject({
      ...{ status: "stopped", stopReason: "edition_closed", waiting: 0 },
    });
    expect(await lastAudit(deliveryId)).toMatchObject({ actor_id: null, action: "send_stopped" });
  });

  it("still records the message that was leaving when the edition closed", async () => {
    const { deliveryId } = await started(1);
    hold(closeEdition);
    expect(await dispatchCampaign()).toMatchObject({ sent: 1 });
    expect(await readState(deliveryId)).toMatchObject({ status: "finished", accepted: 1 });
  });

  it("does not leave anybody half way when the edition closes after a worker died", async () => {
    const { deliveryId } = await started(1);
    hold(async () => {
      await closeEdition();
      await makeMailDue();
      expect(await dispatchCampaign()).toMatchObject({ sent: 0, superseded: 1 });
      expect(await readState(deliveryId)).toMatchObject({ status: "stopped", unconfirmed: 1 });
    });
    await dispatchCampaign();
    expect(sent).toHaveLength(1);
  });

  it("stops by itself when one of its images is not public any more (H18, H60)", async () => {
    const context = await winner();
    await publishWinners(true);
    const { headers, id } = context;
    const made = await rendered(headers, id, context.winners);
    const { audience, senderHeaders, approverHeaders } = await ready(2);
    const { id: deliveryId } = await create(headers, id, [made], "email");
    const path = `/${id}/deliveries/${deliveryId}`;
    const email = { es: mail({ body: `![Ganador](asset:${made})` }) };
    await call(headers, "PATCH", path, { basedOn: 1, email, audience });
    expect((await approve(approverHeaders, path, 2)).statusCode).toBe(200);
    expect((await send(senderHeaders, path, 2)).statusCode).toBe(202);
    await publishWinners(false);
    expect(await dispatchCampaign()).toMatchObject({ sent: 0, superseded: 2 });
    expect(await state(senderHeaders, path)).toMatchObject({
      ...{ status: "stopped", stopReason: "not_public", waiting: 0 },
    });
  });
});

describe("accounts removed around a send (H54, #1420)", () => {
  const remove = async (userId: number | undefined) => {
    const { scrubRelationships } = await import("../../src/modules/account-removal/scrub.js");
    await withTransaction(async (client) => {
      await client.query("SELECT 1 FROM users WHERE id = $1 FOR UPDATE", [userId]);
      await scrubRelationships(client, { id: userId } as never);
    });
  };

  it("forgets who the recipients and the sender were and keeps the counts", async () => {
    const { people, sender } = await started(3);
    await remove(people[2]);
    await dispatchCampaign();
    await remove(people[0]);
    expect(sent).toHaveLength(2);
    const { rows } = await pool.query(
      "SELECT user_id, status, reason FROM campaign_send_recipients ORDER BY id",
    );
    expect(rows).toEqual([
      { user_id: null, status: "accepted", reason: null },
      { user_id: people[1], status: "accepted", reason: null },
      { user_id: null, status: "left_out", reason: "account_closed" },
    ]);
    await remove(sender);
    const { rows: sends } = await pool.query("SELECT created_by FROM campaign_sends");
    expect(sends).toEqual([{ created_by: null }]);
  });

  it("does not wait for good for somebody removed while the relay refused their message", async () => {
    const { people, senderHeaders, path } = await started(1);
    fail("451 try later", { responseCode: 451 });
    hold(() => remove(people[0]));
    await dispatchCampaign();
    expect(await state(senderHeaders, path)).toMatchObject({
      ...{ status: "finished", waiting: 0, leftOut: { account_closed: 1 } },
    });
  });
});

describe("campaign email never delays the rest (H52, #1420)", () => {
  it("lets an account verification leave first with thousands of messages waiting", async () => {
    const { people } = await started(1);
    await pool.query(
      `INSERT INTO notification_outbox (user_id, category, channel, payload)
       SELECT $1, 'promotional', 'email', '{"template": "campaign.email"}'
         FROM generate_series(1, 5000)`,
      [people[0]],
    );
    const { notify } = await import("../../src/modules/notifications/service.js");
    const template = "auth.verify";
    const payload = { template, vars: { url: "https://example.com/verify" } };
    await notify(pool, {
      ...{ userId: people[0] as number, category: "auth", channels: ["email"], payload },
    });
    expect(await dispatch()).toMatchObject({ claimed: 1, sent: 1 });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.headers).not.toHaveProperty("List-Unsubscribe");
    const waiting = (await outbox()).filter(({ status }) => status === "queued");
    expect(waiting).toHaveLength(5001);
  });

  it("leaves at the configured pace, and rows with nothing to send do not use it up", async () => {
    const { people, senderHeaders, path } = await started(8);
    await agree(people.slice(0, 3), false);
    const { config } = await import("../../src/config.js");
    const before = config.CAMPAIGN_EMAIL_PER_MINUTE;
    try {
      // Two every ten seconds.
      config.CAMPAIGN_EMAIL_PER_MINUTE = 12;
      expect(await dispatchCampaign()).toMatchObject({ claimed: 5, sent: 2, superseded: 3 });
    } finally {
      config.CAMPAIGN_EMAIL_PER_MINUTE = before;
    }
    expect(await state(senderHeaders, path)).toMatchObject({ waiting: 3, accepted: 2 });
  });

  it("hands its work back when the worker is asked to stop", async () => {
    await started(3);
    const stopping = new AbortController();
    hold(async () => stopping.abort());
    expect(await dispatchCampaign(stopping.signal)).toMatchObject({ claimed: 1, sent: 1 });
  });
});
