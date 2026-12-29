import type { CampaignScheduledSend } from "@hackos/shared/campaigns";
import { expect } from "vitest";
import { pool, withTransaction } from "../../src/db/pool.js";
import { errorsCaptured } from "../../src/runtime/logging.js";
import type { useTestApp } from "../helpers.js";
import { auditRows, untilCampaignRequestsWait, whileCampaignIsLocked } from "./fixtures.js";
import type { Headers } from "./render-fixtures.js";
import { sendWorld } from "./send-fixtures.js";

const failures = async () =>
  (await errorsCaptured.get()).values.find(({ labels }) => labels.source === "worker")?.value ?? 0;

/** One tick of the worker process, which swallows its own bugs: they must fail the test. */
export async function work({ errors = 0, signal }: { errors?: number; signal?: AbortSignal } = {}) {
  const { processScheduledSends } = await import(
    "../../src/modules/campaigns/scheduled-send-worker.js"
  );
  const before = await failures();
  await processScheduledSends(signal);
  expect((await failures()) - before, "errors in the worker").toBe(errors);
}

/** Moves the time of whatever is scheduled to this long ago. */
export const makeDue = (late = "1 second") =>
  pool.query(
    `UPDATE campaign_scheduled_sends SET send_at = now() - $1::interval
      WHERE status = 'scheduled'`,
    [late],
  );

/** Past the rules of the database, for states that the code never leaves. */
export const force = (sql: string) =>
  withTransaction(async (client) => {
    await client.query("SET LOCAL session_replication_role = replica");
    await client.query(sql);
  });

export const closeEdition = () =>
  pool.query(
    `UPDATE editions SET status = 'closed', closed_at = now() WHERE event_key = current_edition()`,
  );

export const inHours = (hours: number) => ({
  at: new Date(Date.now() + hours * 3_600_000).toISOString(),
  timeZone: "Europe/Madrid",
});

/** The second one asks for the campaign while the first one is already waiting for it. */
export const inOrder = <A, B>(
  campaignId: number,
  first: () => Promise<A>,
  then: () => Promise<B>,
) =>
  whileCampaignIsLocked(campaignId, 2, async () => {
    const earlier = first();
    await untilCampaignRequestsWait(1);
    return Promise.all([earlier, then()]);
  });

export const sendsStarted = async (): Promise<number> =>
  (await pool.query("SELECT 1 FROM campaign_sends")).rows.length;

export const auditOf = (deliveryId: number) => auditRows(deliveryId, "campaign_delivery");

export function scheduleWorld(getApp: ReturnType<typeof useTestApp>) {
  const world = sendWorld(getApp);
  const { call, ready, detail } = world;

  const schedule = (headers: Headers, path: string, change: Record<string, unknown> = {}) =>
    call(headers, "POST", `${path}/scheduled-sends`, {
      ...{ revision: 3, recipients: 1, schedule: inHours(1) },
      ...change,
    });

  /** An approved email for `count` people that goes out in an hour. */
  async function scheduled(count = 1) {
    const context = await ready(count);
    const res = await schedule(context.senderHeaders, context.path, { recipients: count });
    expect(res.statusCode, res.body).toBe(201);
    const { id: scheduledSendId }: CampaignScheduledSend = res.json();
    const at = `${context.path}/scheduled-sends/${scheduledSendId}`;
    return {
      ...context,
      ...{ at, scheduledSendId },
      cancel: () => call(context.senderHeaders, "POST", `${at}/cancel`),
      reschedule: (change: Record<string, unknown> = {}) =>
        call(context.senderHeaders, "POST", `${at}/reschedule`, {
          ...{ recipients: count, schedule: inHours(2) },
          ...change,
        }),
      last: async () => (await detail(context.headers, context.path)).scheduledSend,
    };
  }

  async function due(count = 1, late?: string) {
    const context = await scheduled(count);
    await makeDue(late);
    return context;
  }

  return { ...world, schedule, scheduled, due };
}
