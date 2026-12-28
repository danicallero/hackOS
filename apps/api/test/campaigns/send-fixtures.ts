import type { CampaignAudience } from "@hackos/shared/campaign-audience";
import type { CampaignEmail, CampaignSend } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { expect } from "vitest";
import { pool, withTransaction } from "../../src/db/pool.js";
import {
  assignRole,
  asUser,
  createRole,
  createUser,
  createUserWithCapabilities,
  type useTestApp,
} from "../helpers.js";
import { emailWorld } from "./email-fixtures.js";
import { agree } from "./fixtures.js";
import type { Headers } from "./render-fixtures.js";

export const createSender = () =>
  createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_READ, CAPABILITIES.CAMPAIGNS_SEND]);

/** People who agreed and were accredited in an edition that is over (#2139). */
export async function pastAttendees(count: number): Promise<number[]> {
  await pool.query("INSERT INTO editions (event_key, name) VALUES ('e2025', 'E2025')");
  await pool.query("UPDATE editions SET status = 'active' WHERE event_key = 'e2025'");
  const people: number[] = [];
  for (let n = 0; n < count; n += 1) people.push(await createUser({ name: `Past ${n}` }));
  await agree(people);
  await pool.query(
    "INSERT INTO check_in_logs (user_id, event_key) SELECT unnest($1::int[]), 'e2025'",
    [people],
  );
  await pool.query(
    "UPDATE editions SET status = 'closed', closed_at = now() WHERE event_key = 'e2025'",
  );
  return people;
}

/** The role that gives it, to take it away again. */
export async function allowPastEditions(userId: number): Promise<number> {
  const roleId = await createRole([CAPABILITIES.CAMPAIGNS_PAST_EDITIONS]);
  await assignRole(userId, roleId);
  return roleId;
}

export const fromPastEdition: CampaignAudience = {
  ...{ version: 1, exclude: [] },
  include: [{ type: "checked_in", editions: ["e2025"] }],
};

export function sendWorld(getApp: ReturnType<typeof useTestApp>) {
  const world = emailWorld(getApp);
  const { call, approve, withEmail, withApprovedEmail } = world;

  /** Members of a new role who have agreed to promotional email. */
  async function reachable(count: number) {
    const roleId = await createRole();
    const people: number[] = [];
    for (let n = 0; n < count; n += 1) people.push(await createUser({ name: `Person ${n}` }));
    for (const id of people) await assignRole(id, roleId);
    await agree(people);
    const audience: CampaignAudience = {
      ...{ version: 1, exclude: [] },
      include: [{ type: "role", roleIds: [roleId] }],
    };
    return { roleId, people, audience };
  }

  /** An approved email, at its revision 3, for `count` people. */
  async function ready(count: number, email?: (assetId: number) => CampaignEmail) {
    const group = await reachable(count);
    const sender = await createSender();
    const context = await withApprovedEmail(email, group.audience);
    return { ...context, ...group, sender, senderHeaders: asUser(sender) };
  }

  /** An approved email, at its revision 4, for `count` people of a past edition. */
  async function readyForPast(count: number) {
    const context = await withEmail();
    const { headers, approverHeaders, path, producer } = context;
    const people = await pastAttendees(count);
    await allowPastEditions(producer);
    const chosen = await call(headers, "PATCH", path, { basedOn: 2, audience: fromPastEdition });
    expect(chosen.statusCode, chosen.body).toBe(200);
    expect((await approve(approverHeaders, path, 3)).statusCode).toBe(200);
    const sender = await createSender();
    return { ...context, people, sender, senderHeaders: asUser(sender) };
  }

  const send = (headers: Headers, path: string, recipients: number, revision = 3) =>
    call(headers, "POST", `${path}/send`, { revision, recipients });

  async function started(count: number, email?: (assetId: number) => CampaignEmail) {
    const context = await ready(count, email);
    const res = await send(context.senderHeaders, context.path, count);
    expect(res.statusCode, res.body).toBe(202);
    return context;
  }

  const state = async (headers: Headers, path: string): Promise<CampaignSend> =>
    (await call(headers, "GET", `${path}/send`)).json();

  const stop = (headers: Headers, path: string) => call(headers, "POST", `${path}/send/stop`);

  return { ...world, reachable, ready, readyForPast, send, started, state, stop };
}

export async function statusOf(userId: number) {
  const { rows } = await pool.query(
    "SELECT status, reason FROM campaign_send_recipients WHERE user_id = $1",
    [userId],
  );
  return rows[0] ?? null;
}

/** What removing an account does to the rows that point at it, with its account locked first. */
export async function removeAccount(userId: number | undefined): Promise<void> {
  const { scrubRelationships } = await import("../../src/modules/account-removal/scrub.js");
  await withTransaction(async (client) => {
    await client.query("SELECT 1 FROM users WHERE id = $1 FOR UPDATE", [userId]);
    await scrubRelationships(client, { id: userId } as never);
  });
}
