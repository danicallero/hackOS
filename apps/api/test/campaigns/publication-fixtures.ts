import type { CampaignPublication } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, expect } from "vitest";
import { pool, withTransaction } from "../../src/db/pool.js";
import { errorsCaptured } from "../../src/runtime/logging.js";
import { asUser, createUserWithCapabilities, type useTestApp } from "../helpers.js";
import { deliveryWorld } from "./delivery-fixtures.js";
import type { Headers } from "./render-fixtures.js";
import { useFakeSocialProvider } from "./social-fixtures.js";

const failures = async () =>
  (await errorsCaptured.get()).values.find(({ labels }) => labels.source === "worker")?.value ?? 0;

/** One tick of the worker process, which swallows its own bugs: they must fail the test. */
export async function work(signal?: AbortSignal): Promise<void> {
  const { processCampaignPublications } = await import(
    "../../src/modules/campaigns/publication-worker.js"
  );
  const before = await failures();
  await processCampaignPublications(signal);
  expect(await failures(), "unexpected errors in the worker").toBe(before);
}

/** Writes what no code can, such as moving the past, so without the table's guards. */
async function force(change: string, values: unknown[] = []): Promise<void> {
  await withTransaction(async (client) => {
    await client.query("SET LOCAL session_replication_role = replica");
    await client.query(`UPDATE campaign_publications SET ${change}`, values);
  });
}

export const makeDue = () => force("due_at = now() WHERE due_at IS NOT NULL");

/** As if everything about the publication had happened this long before, with its look due. */
export const letTimePass = (interval: string) =>
  force(
    `due_at = CASE WHEN due_at IS NOT NULL THEN now() END, publish_at = publish_at - $1::interval, called_at = called_at - $1::interval`,
    [interval],
  );

/** Its worker disappeared and its lease has ended, before or after calling the provider. */
export const killWorker = (when: "before" | "after") =>
  force(
    `status = 'publishing', due_at = now(), lease_token = gen_random_uuid(),
     provider_post_id = NULL, called_at = ${when === "after" ? "now() - interval '2 minutes'" : "NULL"}`,
  );

export async function savedPublication(id: number) {
  const { rows } = await pool.query(
    `SELECT status, error, attempt_key AS key, content, lease_token IS NOT NULL AS "isLeased",
            round(extract(epoch FROM due_at - now()))::int AS wait
       FROM campaign_publications WHERE id = $1`,
    [id],
  );
  return rows[0];
}

export const inAnHour = () => new Date(Date.now() + 3_600_000).toISOString();

export function publicationWorld(getApp: ReturnType<typeof useTestApp>) {
  const fake = useFakeSocialProvider();
  const world = deliveryWorld(getApp);
  const { call, withDraft, withApproved } = world;

  beforeEach(() => {
    fake.connect({ id: "account-x", platform: "twitter", displayName: "examplehack" });
  });

  async function createSender() {
    const sender = await createUserWithCapabilities([
      CAPABILITIES.CAMPAIGNS_READ,
      CAPABILITIES.CAMPAIGNS_SEND,
    ]);
    return { sender, senderHeaders: asUser(sender) };
  }

  const publish = (headers: Headers, path: string, schedule?: object, revision = 2) =>
    call(headers, "POST", `${path}/publications`, { revision, ...(schedule && { schedule }) });

  async function ready() {
    return { ...(await withApproved()), ...(await createSender()) };
  }

  /** Approved and asked to go out, now or later; the worker has not seen it. */
  async function requested(schedule?: object) {
    const context = await ready();
    const res = await publish(context.senderHeaders, context.path, schedule);
    expect(res.statusCode, res.body).toBe(202);
    const publication: CampaignPublication = res.json();
    const own = `${context.path}/publications/${publication.id}`;
    const act = (action: string, body?: Record<string, unknown>) =>
      call(context.senderHeaders, "POST", `${own}/${action}`, body);
    const now = async (): Promise<CampaignPublication> => {
      const list = await call(context.senderHeaders, "GET", `${context.path}/publications`);
      return list.json().items.find(({ id }: CampaignPublication) => id === publication.id);
    };
    return { ...context, publication, act, now };
  }

  const scheduled = () => requested({ at: inAnHour(), timeZone: "Europe/Madrid" });

  /** The provider took the post, or not, and nobody knows. */
  async function inDoubt(isOut: boolean) {
    const context = await requested();
    fake.failNext("POST /posts", isOut ? "publish_then_cut" : "cut");
    await work();
    expect(await context.now()).toMatchObject({ status: "unknown", risk: "may_be_published" });
    return context;
  }

  async function accepted() {
    const context = await requested();
    await work();
    expect(await context.now()).toMatchObject({ status: "accepted" });
    const { key } = await savedPublication(context.publication.id);
    return { ...context, key };
  }

  async function published() {
    const context = await accepted();
    fake.settle(context.key, "published");
    await makeDue();
    await work();
    expect(await context.now()).toMatchObject({ status: "published" });
    return context;
  }

  const sent = () => fake.requests("POST /posts");

  return {
    ...world,
    ...{ fake, withDraft, createSender, publish, ready, requested, scheduled, inDoubt },
    ...{ accepted, published, sent },
  };
}
