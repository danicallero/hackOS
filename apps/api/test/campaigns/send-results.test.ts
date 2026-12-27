import "./env.js";
import type { CampaignSendResults } from "@hackos/shared/campaigns";
import { describe, expect, it, vi } from "vitest";
import { pool, withTransaction } from "../../src/db/pool.js";
import { withClosedEditionWrites } from "../../src/lib/edition.js";
import { asUser, createUser, useTestApp } from "../helpers.js";
import { emailEvents, PERMANENT, TEMPORARY } from "./email-event-fixtures.js";
import { agree } from "./fixtures.js";
import { dispatchCampaign, fakeRelay, makeMailDue, outbox, sesIdOf } from "./mail-fixtures.js";
import { sendWorld, statusOf } from "./send-fixtures.js";

const getApp = useTestApp();
const { started, state, call, withApprovedEmail, send } = sendWorld(getApp);
const { sent, drop, hold } = fakeRelay();
const { report } = emailEvents(getApp);

const NOTHING: CampaignSendResults = {
  ...{ delivered: 0, bouncedTemporary: 0, bouncedPermanent: 0 },
  ...{ rejected: 0, complained: 0, unreported: 0 },
};
const COMPLAINT = { complaintFeedbackType: "abuse" };

/** The key that travels with a message, as SES reads it from the headers. */
const keyOf = (headers: Record<string, string> | undefined) =>
  headers?.["X-SES-MESSAGE-TAGS"]?.replace("hackos-message=", "");

/** Everybody's message is already with the mail service. */
async function accepted(count: number) {
  const context = await started(count);
  await dispatchCampaign();
  expect(sent).toHaveLength(count);
  const results = async () => (await state(context.senderHeaders, context.path)).results;
  const about = (n: number) => ({ id: sesIdOf(n), to: sent[n]?.to });
  return { ...context, results, about, first: context.people[0] as number };
}

const consentOf = async (userId: number) =>
  (
    await pool.query(
      `SELECT enabled, decided_via, address_failed_at IS NOT NULL AS failed
         FROM notification_preferences WHERE user_id = $1 AND category = 'promotional'`,
      [userId],
    )
  ).rows[0];

const auditOfPerson = async (userId: number) =>
  (
    await pool.query(
      `SELECT action, actor_id, actor_kind, source, after, ip FROM audit_log
        WHERE entity_type = 'user' AND entity_id = $1 AND action LIKE 'promotional_mail.%'
        ORDER BY id`,
      [String(userId)],
    )
  ).rows;

const remove = async (userId: number, meanwhile?: () => Promise<void>) => {
  const { scrubRelationships } = await import("../../src/modules/account-removal/scrub.js");
  await withTransaction((client) =>
    withClosedEditionWrites(client, async () => {
      await client.query("SELECT 1 FROM users WHERE id = $1 FOR UPDATE", [userId]);
      await scrubRelationships(client, { id: userId } as never);
      await meanwhile?.();
    }),
  );
};

describe("what the mail service says about a send (H52, #1420)", () => {
  it("ignores messages that are not of a campaign", async () => {
    const { results } = await accepted(1);
    await report("Delivery", { id: "account-mail" });
    await report("Complaint", { id: "account-mail", key: crypto.randomUUID() });
    await report("Bounce", { id: "account-mail", key: "not a key", bounce: PERMANENT });
    expect(await results()).toEqual({ ...NOTHING, unreported: 1 });
  });

  it("counts each person once, and says what it does not know", async () => {
    const { results, about, senderHeaders, path } = await accepted(6);
    expect(await results()).toEqual({ ...NOTHING, unreported: 6 });
    await report("Delivery", about(0));
    await report("Bounce", { ...about(1), bounce: TEMPORARY });
    await report("Bounce", { ...about(2), bounce: PERMANENT });
    await report("Reject", about(3));
    await report("Complaint", { ...about(4), complaint: COMPLAINT });
    expect(await results()).toEqual({
      ...{ delivered: 1, bouncedTemporary: 1, bouncedPermanent: 1 },
      ...{ rejected: 1, complained: 1, unreported: 1 },
    });
    expect(await state(senderHeaders, path)).toMatchObject({ accepted: 6, unconfirmed: 0 });
  });

  it("has no evidence, and not zero, when nobody reports", async () => {
    const { config } = await import("../../src/config.js");
    config.MAIL_SES_EVENTS_TOPIC_ARN = undefined;
    const { results } = await accepted(2);
    expect(sent[0]?.headers).not.toHaveProperty("X-SES-MESSAGE-TAGS");
    expect(await results()).toBeNull();
    config.MAIL_SES_EVENTS_TOPIC_ARN = "arn:aws:sns:eu-north-1:123456789012:hackos-test";
    config.MAIL_SES_CONFIGURATION_SET = undefined;
    // Turning it on later does not make up what happened before.
    expect(await results()).toBeNull();
  });

  it("never goes back, whatever the order and however many times it is told", async () => {
    const { results, about } = await accepted(2);
    await report("Bounce", { ...about(0), bounce: PERMANENT });
    await report("Delivery", about(0));
    await report("Bounce", { ...about(0), bounce: TEMPORARY });
    await report("Complaint", { ...about(1), complaint: COMPLAINT });
    await report("Delivery", about(1));
    await report("Bounce", { ...about(1), bounce: PERMANENT });
    expect(await results()).toEqual({ ...NOTHING, bouncedPermanent: 1, complained: 1 });
  });

  it("does not take an automatic answer or a report that is not a complaint for one", async () => {
    const { results, about, first } = await accepted(1);
    await report("Delivery", about(0));
    const bounce = { bounceType: "Transient", bounceSubType: "AutoReply" };
    await report("Bounce", { ...about(0), bounce });
    for (const complaintFeedbackType of ["not-spam", "auth-failure"]) {
      await report("Complaint", { ...about(0), complaint: { complaintFeedbackType } });
    }
    expect(await results()).toEqual({ ...NOTHING, delivered: 1 });
    expect(await consentOf(first)).toMatchObject({ enabled: true, failed: false });
  });

  it("knows the message before its id is saved, and keeps what it learned", async () => {
    const { people, senderHeaders, path } = await started(1);
    const { rows } = await pool.query("SELECT message_key FROM campaign_send_recipients");
    hold(() => report("Delivery", { id: sesIdOf(0), key: rows[0].message_key }));
    await dispatchCampaign();
    expect(keyOf(sent[0]?.headers)).toBe(rows[0].message_key);
    expect(await statusOf(people[0] as number)).toEqual({ status: "accepted", reason: null });
    expect((await state(senderHeaders, path)).results).toEqual({ ...NOTHING, delivered: 1 });
  });

  it("settles who was left without an answer, and does not write to them again", async () => {
    const { senderHeaders, path } = await started(1);
    const { rows } = await pool.query("SELECT message_key FROM campaign_send_recipients");
    drop();
    await dispatchCampaign();
    expect(await state(senderHeaders, path)).toMatchObject({ unconfirmed: 1, results: null });
    await report("Delivery", { id: "late", key: rows[0].message_key });
    // The id is known now, so the key alone is not enough.
    await report("Reject", { id: "forged", key: rows[0].message_key });
    await makeMailDue();
    await dispatchCampaign();
    expect(sent).toEqual([]);
    expect(await state(senderHeaders, path)).toMatchObject({
      ...{ unconfirmed: 0, accepted: 1, results: { ...NOTHING, delivered: 1 } },
    });
  });

  it("still counts after the edition closed", async () => {
    const { about, deliveryId, first } = await accepted(1);
    await pool.query(
      "UPDATE editions SET status = 'closed', closed_at = now() WHERE event_key = current_edition()",
    );
    await report("Complaint", { ...about(0), complaint: COMPLAINT });
    const { readSend } = await import("../../src/modules/campaigns/send-state.js");
    expect((await readSend(pool, deliveryId))?.results).toEqual({ ...NOTHING, complained: 1 });
    expect(await consentOf(first)).toMatchObject({ enabled: false });
  });
});

describe("somebody who does not want or cannot get more (H51, #1420)", () => {
  it("takes consent back with a complaint, once, and only for promotional email", async () => {
    const { about, first, audience, sender } = await accepted(2);
    await report("Complaint", { ...about(0), complaint: COMPLAINT });
    expect(await consentOf(first)).toEqual({
      ...{ enabled: false, decided_via: "complaint", failed: false },
    });
    expect(await auditOfPerson(first)).toEqual([
      {
        ...{ action: "promotional_mail.stopped", actor_id: null, actor_kind: "system" },
        ...{ source: "system", ip: null, after: { promotionalMail: false, method: "complaint" } },
      },
    ]);
    // The next campaign leaves them out, and account mail still reaches them.
    const next = await withApprovedEmail(undefined, audience);
    const res = await send(asUser(sender), next.path, 1);
    expect(res.json().leftOut).toMatchObject({ no_consent: 1, address_bounced: 0 });
    const { notify } = await import("../../src/modules/notifications/service.js");
    const payload = { template: "auth.verify", vars: { url: "https://example.com/verify" } };
    await notify(pool, { userId: first, category: "auth", channels: ["email"], payload });
    expect((await outbox()).at(-1)).toMatchObject({ user_id: first, category: "auth" });

    // The link of an email does not undo it. They say yes again: an old complaint told twice does not undo it.
    const { undoPromotionalStop } = await import(
      "../../src/modules/notifications/promotional-consent.js"
    );
    expect(await withTransaction((client) => undoPromotionalStop(client, first))).toBe(false);
    await agree([first]);
    await report("Complaint", { ...about(0), complaint: COMPLAINT });
    expect(await consentOf(first)).toMatchObject({ enabled: true });
  });

  it("leaves no way back through a link for somebody who had already unsubscribed", async () => {
    const { about, first, results } = await accepted(1);
    const { stopPromotionalMail, undoPromotionalStop } = await import(
      "../../src/modules/notifications/promotional-consent.js"
    );
    await withTransaction((client) => stopPromotionalMail(client, first, "one_click"));
    await report("Complaint", { ...about(0), complaint: COMPLAINT });
    expect(await consentOf(first)).toMatchObject({ enabled: false, decided_via: "complaint" });
    expect(await withTransaction((client) => undoPromotionalStop(client, first))).toBe(false);
    expect((await auditOfPerson(first)).map(({ after }) => after.method)).toEqual([
      "one_click",
      "complaint",
    ]);
    expect(await results()).toEqual({ ...NOTHING, complained: 1 });
  });

  it("stops writing to an address that does not exist, until the person changes it", async () => {
    const { about, first, audience, sender } = await accepted(2);
    // The same mailbox, in another account of the audience.
    const twin = await createUser({ email: String(sent[0]?.to).toUpperCase() });
    await agree([twin]);
    await report("Bounce", { ...about(1), bounce: TEMPORARY });
    await report("Bounce", { ...about(0), bounce: PERMANENT });
    await report("Bounce", { ...about(0), bounce: PERMANENT });
    for (const id of [first, twin]) {
      expect(await consentOf(id)).toMatchObject({ enabled: true, failed: true });
      expect(await auditOfPerson(id)).toEqual([
        expect.objectContaining({ action: "promotional_mail.address_failed", actor_id: null }),
      ]);
    }
    const headers = asUser(sender);
    const next = await withApprovedEmail(undefined, audience);
    const list = async () => (await call(headers, "GET", `${next.path}/recipients`)).json();
    expect(await list()).toMatchObject({ total: 1, leftOut: { address_bounced: 1 } });
    const { promotionalMailRecipients } = await import(
      "../../src/modules/notifications/promotional-consent.js"
    );
    expect(await promotionalMailRecipients(pool, [first])).toEqual(new Set());

    await pool.query("UPDATE users SET email = initcap(email), name = 'Same' WHERE id = $1", [
      first,
    ]);
    expect(await list()).toMatchObject({ total: 1 });
    await pool.query("UPDATE users SET email = 'moved@example.com' WHERE id = $1", [first]);
    expect(await list()).toMatchObject({ total: 2, leftOut: { address_bounced: 0 } });
  });

  it("does not blame the new address for what the old one did", async () => {
    const { about, first, results } = await accepted(1);
    await pool.query("UPDATE users SET email = 'moved@example.com' WHERE id = $1", [first]);
    await report("Bounce", { ...about(0), bounce: PERMANENT });
    expect(await results()).toEqual({ ...NOTHING, bouncedPermanent: 1 });
    expect(await consentOf(first)).toMatchObject({ failed: false });
  });

  it("checks the address again right before the message leaves", async () => {
    const { about, audience, sender } = await accepted(2);
    const next = await withApprovedEmail(undefined, audience);
    expect((await send(asUser(sender), next.path, 2)).statusCode).toBe(202);
    await report("Bounce", { ...about(0), bounce: PERMANENT });
    expect(await dispatchCampaign()).toMatchObject({ sent: 1, superseded: 1 });
    expect((await state(asUser(sender), next.path)).leftOut).toMatchObject({ address_bounced: 1 });
  });
});

describe("removed accounts (H54, #1420)", () => {
  it("forgets which message it was, and keeps what had already been counted", async () => {
    const { about, results, people } = await accepted(3);
    await report("Delivery", about(0));
    await remove(people[0] as number);
    await remove(people[1] as number);
    expect(await results()).toEqual({ ...NOTHING, delivered: 1, unreported: 1 });
    await report("Complaint", { ...about(0), complaint: COMPLAINT });
    await report("Bounce", { ...about(1), bounce: PERMANENT });
    expect(await results()).toEqual({ ...NOTHING, delivered: 1, unreported: 1 });
    const { rows } = await pool.query(
      `SELECT message_key, provider_message_id FROM campaign_send_recipients
        WHERE user_id IS NULL`,
    );
    const forgotten = { message_key: null, provider_message_id: null };
    expect(rows).toEqual([forgotten, forgotten]);
  });

  it("does not save the id of somebody removed while their message was leaving", async () => {
    const { people } = await started(1);
    hold(() => remove(people[0] as number));
    await dispatchCampaign();
    const { rows } = await pool.query(
      "SELECT status, provider_message_id FROM campaign_send_recipients",
    );
    expect(rows).toEqual([{ status: "accepted", provider_message_id: null }]);
  });

  it("does not give the id back to an account removed while the report arrived", async () => {
    const { about, first, results } = await accepted(1);
    let late: Promise<void> | undefined;
    await remove(first, async () => {
      late = report("Delivery", about(0));
      await vi.waitFor(async () => {
        const { rows } = await pool.query(
          `SELECT 1 FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'`,
        );
        expect(rows).toHaveLength(1);
      });
    });
    await late;
    const { rows } = await pool.query("SELECT provider_message_id FROM campaign_send_recipients");
    expect(rows).toEqual([{ provider_message_id: null }]);
    expect(await results()).toEqual({ ...NOTHING, delivered: 1 });
  });

  it("keeps no address, subject or event anywhere", async () => {
    const { about } = await accepted(1);
    await report("Bounce", { ...about(0), bounce: PERMANENT });
    const { rows } = await pool.query(
      `SELECT to_jsonb(r)::text || (SELECT string_agg(to_jsonb(p)::text, '')
                                      FROM notification_preferences p) AS stored
         FROM campaign_send_recipients r`,
    );
    expect(rows[0].stored).not.toContain("@");
    const { rows: audited } = await pool.query(
      "SELECT to_jsonb(a)::text AS entry FROM audit_log a WHERE action LIKE 'promotional_mail.%'",
    );
    for (const { entry } of audited) expect(entry).not.toContain(String(sent[0]?.to));
  });
});
