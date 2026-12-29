import "./env.js";
import { isCampaignAudienceSurprise } from "@hackos/shared/campaigns";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { assignRole, createUser, useTestApp } from "../helpers.js";
import { agree, reason } from "./fixtures.js";
import { expectEveryLanguage, outbox } from "./mail-fixtures.js";
import {
  auditOf,
  closeEdition,
  force,
  inOrder,
  makeDue,
  scheduleWorld,
  sendsStarted,
  work,
} from "./schedule-fixtures.js";
import { allowPastEditions, createSender, removeAccount } from "./send-fixtures.js";

const getApp = useTestApp();
const world = scheduleWorld(getApp);
const { call, scheduled, due, state, send } = world;

type Scheduled = Awaited<ReturnType<typeof scheduled>>;

/** It ended without sending anything, with its reason, and these people were told. */
async function expectFailure({ last, deliveryId }: Scheduled, error: string, told: number[]) {
  expect(await last()).toMatchObject({
    ...{ status: "failed", error, finishedAt: expect.any(String) },
  });
  expect(await sendsStarted()).toBe(0);
  const rows = await outbox();
  expect(rows.every(({ category }) => category === "campaigns")).toBe(true);
  expect([...new Set(rows.map(({ user_id }) => user_id))]).toEqual(told);
  expect((await auditOf(deliveryId)).at(-1)).toMatchObject({
    ...{ actor_id: null, action: "send_schedule_failed" },
  });
  const { length } = rows;
  await work();
  expect(await outbox()).toHaveLength(length);
}

const loseRoles = (userId: number) =>
  pool.query("DELETE FROM user_roles WHERE user_id = $1", [userId]);
const waitingFor = (query: string) =>
  expect.poll(async () => {
    const { rows } = await pool.query(
      `SELECT pid FROM pg_stat_activity WHERE datname = current_database()
        AND wait_event_type = 'Lock' AND query LIKE $1`,
      [query],
    );
    return rows.map(({ pid }) => pid as number);
  });

describe("when the time comes (H51, H52, H53, #1420)", () => {
  it("sends to whoever the audience has then, in the name of who scheduled it", async () => {
    const { sender, senderHeaders, path, deliveryId, roleId, people, last } = await scheduled(2);
    await work();
    expect(await sendsStarted()).toBe(0);
    const late = await createUser();
    await assignRole(late, roleId);
    await agree([late]);
    await agree([people[0] as number], false);
    await makeDue();
    await work();
    expect((await outbox()).map(({ user_id }) => user_id)).toEqual([people[1], late]);
    expect(await last()).toMatchObject({ status: "started", error: null });
    expect(await state(senderHeaders, path)).toMatchObject({
      ...{ revision: 3, waiting: 2, startedBy: { name: "Test User" } },
    });
    const { rows } = await pool.query(
      `SELECT actor_id, actor_kind, initiated_by FROM audit_log
        WHERE action = 'send_started' AND entity_id = $1`,
      [String(deliveryId)],
    );
    expect(rows).toEqual([{ actor_id: null, actor_kind: "system", initiated_by: sender }]);
  });

  it("works in the edition of the delivery, whatever the current one is", async () => {
    const { deliveryId } = await due();
    const { rows } = await pool.query("SELECT event_key FROM campaigns");
    await pool.query(
      "INSERT INTO editions (event_key, name, status) VALUES ('next', 'Next', 'active')",
    );
    await work();
    const sends = await pool.query("SELECT event_key, delivery_id FROM campaign_sends");
    expect(sends.rows).toEqual([{ event_key: rows[0].event_key, delivery_id: deliveryId }]);
    expect(rows[0].event_key).not.toBe("next");
  });

  it("starts up to 15 minutes late, and then needs a person", async () => {
    const onTime = await due(1, "14 minutes 50 seconds");
    await work();
    expect(await onTime.last()).toMatchObject({ status: "started" });
    await pool.query("DELETE FROM campaigns");
    await pool.query("DELETE FROM notification_outbox");
    const late = await due(1, "15 minutes 10 seconds");
    await work();
    await expectFailure(late, "campaign_schedule_missed", [late.sender]);
    expect((await send(late.senderHeaders, late.path, 1)).statusCode).toBe(202);
  });

  it("leaves everything for another worker when it is told to stop", async () => {
    const { last } = await due();
    await work({ signal: AbortSignal.abort() });
    expect(await last()).toMatchObject({ status: "scheduled" });
  });
});

describe("one start and no more (#1420)", () => {
  it("starts once with two workers at the same time", async () => {
    const { id, last } = await due(2);
    await inOrder(id, work, work);
    expect(await sendsStarted()).toBe(1);
    expect(await outbox()).toHaveLength(2);
    expect(await last()).toMatchObject({ status: "started" });
  });

  it("does not start what was canceled a moment before", async () => {
    const { id, cancel, last } = await due();
    const [res] = await inOrder(id, cancel, work);
    expect(res.statusCode).toBe(200);
    expect(await last()).toMatchObject({ status: "canceled" });
    expect(await outbox()).toEqual([]);
  });

  it("does not start what was moved a moment before", async () => {
    const { id, reschedule, last } = await due();
    const [res] = await inOrder(id, reschedule, work);
    expect(res.statusCode, res.body).toBe(200);
    expect(await last()).toMatchObject({ status: "scheduled" });
    expect(await outbox()).toEqual([]);
  });

  it.each([
    "cancel",
    "reschedule",
  ] as const)("refuses to %s what has just started", async (what) => {
    const context = await due();
    const [, res] = await inOrder(context.id, work, context[what]);
    expect([res.statusCode, res.json().error.details]).toEqual([
      ...[409, { code: "campaign_send_not_scheduled", status: "started" }],
    ]);
    expect(await sendsStarted()).toBe(1);
  });

  it("answers an edit and a send by hand that arrive with the start", async () => {
    const { id, headers, senderHeaders, path } = await due();
    const [, edit] = await inOrder(id, work, () =>
      call(headers, "PATCH", path, { basedOn: 3, name: "Late" }),
    );
    expect(reason(edit)).toBe("campaign_delivery_sent");
    expect(reason(await send(senderHeaders, path, 1))).toBe("campaign_delivery_sent");
    expect(await outbox()).toHaveLength(1);
  });

  it("leaves nothing behind when the worker dies half way, and starts later", async () => {
    const { people, last } = await due(2);
    const holder = await pool.connect();
    try {
      await holder.query("BEGIN");
      await holder.query("SELECT 1 FROM users WHERE id = $1 FOR UPDATE", [people[1]]);
      const dying = work({ errors: 1 });
      await waitingFor("%ANY($1::int[]) ORDER BY id FOR SHARE%").toHaveLength(1);
      await pool.query(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'`,
      );
      await dying;
    } finally {
      holder.release(true);
    }
    expect(await last()).toMatchObject({ status: "scheduled" });
    expect([await sendsStarted(), await outbox()]).toEqual([0, []]);
    await work();
    // The job of a worker that died right after saving runs again.
    await work();
    expect(await sendsStarted()).toBe(1);
    expect(await outbox()).toHaveLength(2);
  });
});

describe("a schedule that cannot start (H52, H53, H54, #1420)", () => {
  it("ends when the delivery lost what it needs, and tells who scheduled it", async () => {
    const context = await due();
    await pool.query("UPDATE roles SET deleted_at = now() WHERE id = $1", [context.roleId]);
    await work();
    await expectFailure(context, "campaign_delivery_not_ready", [context.sender]);
    const [row] = await outbox();
    expect(row).toMatchObject({
      payload: {
        ...{ campaignId: context.id, deliveryId: context.deliveryId },
        template: "campaign.scheduleFailed",
        vars: { deliveryName: "Post", reasonCode: "campaign_delivery_not_ready" },
      },
    });
  });

  it.each([
    ["campaign_archived", "UPDATE campaigns SET status = 'archived'"],
    [
      "campaign_delivery_not_approved",
      "UPDATE campaign_deliveries SET status = 'draft', approved_by = NULL, approved_at = NULL",
    ],
    ["campaign_delivery_changed", "UPDATE campaign_deliveries SET revision = 4"],
  ])("ends with %s if that ever gets past the locks", async (error, change) => {
    const context = await due();
    await force(change);
    await work();
    await expectFailure(context, error, [context.sender]);
  });

  it("ends as soon as the edition closes, even if it opens again", async () => {
    const context = await scheduled();
    await closeEdition();
    await work();
    await pool.query("UPDATE editions SET status = 'active', closed_at = NULL");
    await expectFailure(context, "edition_closed", [context.sender]);
  });

  it("does not go out without the permission of whoever scheduled it", async () => {
    const context = await due();
    const other = await createSender();
    await loseRoles(context.sender);
    await work();
    await expectFailure(context, "campaign_schedule_unauthorized", [other]);
  });

  it("needs campaigns:past-editions when it is scheduled and when it goes out (H8, #2139)", async () => {
    const { headers, path, sender, senderHeaders } = await world.readyForPast(2);
    const ask = () => world.schedule(senderHeaders, path, { revision: 4, recipients: 2 });
    expect(reason(await ask())).toBe("campaign_audience_editions_forbidden");
    const roleId = await allowPastEditions(sender);
    expect((await ask()).statusCode).toBe(201);
    await pool.query("DELETE FROM user_roles WHERE role_id = $1", [roleId]);
    await makeDue();
    await work();
    expect((await world.detail(headers, path)).scheduledSend).toMatchObject({
      ...{ status: "failed", error: "campaign_audience_editions_forbidden" },
    });
    expect(await sendsStarted()).toBe(0);
  });

  it("does not wait for its time once whoever scheduled it removed the account", async () => {
    const context = await scheduled();
    const other = await createSender();
    await loseRoles(context.sender);
    await removeAccount(context.sender);
    await work();
    await expectFailure(context, "campaign_schedule_unauthorized", [other]);
    expect(await context.last()).toMatchObject({ author: null });
  });

  it("tries again what broke, without stopping the others, until its window ends", async () => {
    const broken = await due();
    const fine = await due();
    await pool.query(
      `ALTER TABLE campaign_send_recipients
         ADD CONSTRAINT broken CHECK (user_id <> ${broken.people[0]}) NOT VALID`,
    );
    try {
      await work({ errors: 1 });
      expect(await fine.last()).toMatchObject({ status: "started" });
      await work({ errors: 1 });
      expect(await broken.last()).toMatchObject({ status: "scheduled", error: null });
      await makeDue("16 minutes");
      await work();
      expect(await broken.last()).toMatchObject({
        ...{ status: "failed", error: "campaign_schedule_missed" },
      });
    } finally {
      await pool.query("ALTER TABLE campaign_send_recipients DROP CONSTRAINT broken");
    }
  });

  it("waits for an account that is being removed before it touches the campaign", async () => {
    const context = await due();
    const other = await createSender();
    const removal = await pool.connect();
    try {
      await removal.query("BEGIN");
      await removal.query("SELECT 1 FROM users WHERE id = $1 FOR UPDATE", [context.sender]);
      const working = work();
      await waitingFor("SELECT 1 FROM users%").toHaveLength(1);
      await removal.query("SELECT 1 FROM campaigns WHERE id = $1 FOR UPDATE NOWAIT", [context.id]);
      await removal.query("UPDATE campaign_scheduled_sends SET scheduled_by = NULL");
      await removal.query("DELETE FROM user_roles WHERE user_id = $1", [context.sender]);
      await removal.query("COMMIT");
      await working;
    } finally {
      removal.release();
    }
    await expectFailure(context, "campaign_schedule_unauthorized", [other]);
  });

  it("tells only review accounts about theirs", async () => {
    const context = await due();
    const reviewer = await createSender();
    await pool.query("UPDATE users SET is_test_account = true");
    await createSender();
    await loseRoles(context.sender);
    await work();
    await expectFailure(context, "campaign_schedule_unauthorized", [reviewer]);
  });

  it.each([
    "campaign_schedule_missed",
    "a_code_without_copy",
  ])("writes the notice in every language with its reason: %s", (reasonCode) => {
    expectEveryLanguage("campaign.scheduleFailed", reasonCode);
  });
});

describe("an audience that is not the confirmed one (H51, #1420)", () => {
  const confirm = (people: number) =>
    pool.query("UPDATE campaign_scheduled_sends SET confirmed_recipients = $1", [people]);

  it("stops many more or many fewer people, or nobody at all", async () => {
    const context = await due(1);
    await confirm(200);
    await work();
    await expectFailure(context, "campaign_send_recipients_changed", [context.sender]);
    await pool.query("DELETE FROM notification_outbox");

    const empty = await due(1);
    await agree(empty.people, false);
    await work();
    await expectFailure(empty, "campaign_send_recipients_changed", [empty.sender]);
  });

  it("is more than a half and more than 5 people away", () => {
    const usual = [
      ...[
        [1, 6],
        [6, 1],
        [40, 60],
        [40, 20],
        [100, 150],
        [100, 50],
        [1000, 1500],
        [1000, 500],
      ],
    ] as const;
    const surprising = [
      ...[
        [1, 7],
        [7, 1],
        [40, 61],
        [40, 19],
        [100, 151],
        [100, 49],
        [1000, 1501],
        [1000, 499],
        [1, 0],
      ],
    ] as const;
    expect(usual.filter(([was, now]) => isCampaignAudienceSurprise(was, now))).toEqual([]);
    expect(surprising.filter(([was, now]) => !isCampaignAudienceSurprise(was, now))).toEqual([]);
  });
});
