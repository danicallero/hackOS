import { isDeepStrictEqual } from "node:util";
import type { AuditActionOf } from "@hackos/shared/audit-events";
import type {
  CampaignAuthor,
  CampaignDelivery,
  CampaignDeliveryDetail,
  CampaignDeliveryKind,
  CampaignDeliveryPage,
  CampaignDeliveryProblem,
  CampaignDeliveryStatus,
  CampaignPost,
  CampaignStatus,
} from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import type { PoolClient } from "pg";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import type { AuthorizationContext } from "../../lib/capabilities.js";
import { broadcast } from "../../lib/sse.js";
import { ConflictError, NotFoundError } from "../../runtime/errors.js";
import { AUTHOR_COLUMNS, type AuthorRow, joinAuthor, joinPerson, presentAuthor } from "./author.js";
import { askAgain, readCompanyReviews } from "./company-review-state.js";
import { audienceChanges, readAudience, saveAudience } from "./delivery-audiences.js";
import { emailChanges, readEmail, saveEmail } from "./delivery-emails.js";
import { assertNotGoingOut, deliveryNotReady } from "./delivery-errors.js";
import { deliveryProblems, insertItems, readItems } from "./delivery-items.js";
import { postToSave, readPost, savePost } from "./delivery-posts.js";
import { PLACE_REMINDER_AUDIENCE, placeReminderEmail } from "./place-reminder.js";
import { readLastPublication, readLastPublicationStates } from "./publication-state.js";
import { assertEditionOpen } from "./renders.js";
import { readLastScheduledSends } from "./scheduled-send-state.js";
import type {
  ApproveDeliveryInput,
  CreateDeliveryInput,
  DeliveryItemInput,
  DeliveryListQuery,
  DeliveryParams,
  NewDeliveryInput,
  PlanDeliveryInput,
  UpdateDeliveryInput,
} from "./schemas.js";
import { readSendStatuses } from "./send-state.js";
import { assertNotTemplate, findCampaign, getCampaign, lockActiveCampaign } from "./service.js";
import { type ChannelsNow, channelsNow } from "./social/channels.js";

interface DeliveryRow extends AuthorRow {
  id: number;
  campaign_id: number;
  kind: CampaignDeliveryKind;
  name: string;
  status: CampaignDeliveryStatus;
  revision: number;
  approver: CampaignAuthor | null;
  approved_at: Date | null;
  approved_unpublished_result: boolean;
  approved_hidden_company: boolean;
  planned_on: string | null;
  created_at: Date;
  updated_at: Date;
}

const FROM_DELIVERIES = `FROM campaign_deliveries d
  ${joinAuthor("d")} ${joinPerson("approver", "d.approved_by")}
  WHERE d.event_key = current_edition()`;

const SELECT_DELIVERY = `SELECT d.id, d.campaign_id, d.kind, d.name, d.status, d.revision,
    d.approved_at, d.approved_unpublished_result, d.approved_hidden_company,
    to_char(d.planned_on, 'YYYY-MM-DD') AS planned_on, d.created_at, d.updated_at, ${AUTHOR_COLUMNS},
    CASE WHEN approver.id IS NOT NULL
      THEN jsonb_build_object('name', approver.name, 'surname', approver.surname) END AS approver
  ${FROM_DELIVERIES}`;

async function present(db: Queryable, rows: DeliveryRow[]): Promise<CampaignDelivery[]> {
  const ids = rows.map(({ id }) => id);
  const scheduled = await readLastScheduledSends(db, ids);
  const sends = await readSendStatuses(db, ids);
  const publications = await readLastPublicationStates(db, ids);
  return rows.map((row) => ({
    id: row.id,
    campaignId: row.campaign_id,
    kind: row.kind,
    name: row.name,
    status: row.status,
    revision: row.revision,
    author: presentAuthor(row),
    approval: row.approved_at && {
      by: row.approver,
      at: row.approved_at.toISOString(),
      unpublishedResult: row.approved_unpublished_result,
      hiddenCompany: row.approved_hidden_company,
    },
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    plannedOn: row.planned_on,
    scheduledSend: scheduled.get(row.id) ?? null,
    send: sends.get(row.id) ?? null,
    ...(row.kind === "social" && { publication: publications.get(row.id) ?? null }),
  }));
}

/** In no order. */
export async function readDeliveries(
  db: Queryable,
  ids: readonly number[],
): Promise<CampaignDelivery[]> {
  const { rows } = await db.query<DeliveryRow>(`${SELECT_DELIVERY} AND d.id = ANY($1::int[])`, [
    ids,
  ]);
  return present(db, rows);
}

const notFound = () =>
  new NotFoundError("Delivery not found", { code: ERROR_REASONS.CAMPAIGN_DELIVERY_NOT_FOUND });

/** What stops a delivery only until its approver says that it goes out all the same (H45, H60). */
const CONFIRMABLE = [
  {
    reason: "result_not_public",
    confirmed: "unpublishedResult",
    code: ERROR_REASONS.CAMPAIGN_RESULT_NOT_PUBLIC,
    message: "The delivery tells a result that is not public yet",
  },
  {
    reason: "company_not_public",
    confirmed: "hiddenCompany",
    code: ERROR_REASONS.CAMPAIGN_COMPANY_NOT_PUBLIC,
    message: "The delivery shows a company that is hidden",
  },
] as const;

type Confirmations = Record<(typeof CONFIRMABLE)[number]["confirmed"], boolean>;

export async function findDelivery(
  db: Queryable,
  { id: campaignId, deliveryId }: DeliveryParams,
  channels: ChannelsNow | null,
): Promise<CampaignDeliveryDetail> {
  const { rows } = await db.query<DeliveryRow>(
    `${SELECT_DELIVERY} AND d.campaign_id = $1 AND d.id = $2`,
    [campaignId, deliveryId],
  );
  const [listed] = await present(db, rows);
  if (!listed) throw notFound();
  const { publication: _, ...delivery } = listed;
  const items = await readItems(db, delivery);
  const email = await readEmail(db, delivery);
  const audience = email && (await readAudience(db, delivery));
  const post = await readPost(db, delivery);
  const publication =
    delivery.kind === "social" ? await readLastPublication(db, delivery.id) : undefined;
  const content = {
    ...{ ...delivery, items },
    ...(email && { email, audience }),
    ...(post && { post }),
    ...(publication !== undefined && { publication }),
    ...(delivery.kind === "social" && {
      companyReviews: await readCompanyReviews(db, delivery.id),
    }),
  };
  // A canceled delivery never goes out, so nothing can stop it.
  const found = delivery.status === "canceled" ? [] : await deliveryProblems(db, content, channels);
  const accepted = CONFIRMABLE.filter(({ confirmed }) => delivery.approval?.[confirmed]);
  const problems = found.filter((problem) =>
    accepted.every(({ reason }) => problem.reason !== reason),
  );
  return { ...content, problems };
}

/** Outside the transaction, and only for a post that can still go out. */
export async function channelsFor({ id, deliveryId }: DeliveryParams): Promise<ChannelsNow | null> {
  const { rowCount } = await pool.query(
    `SELECT 1 FROM campaign_deliveries
      WHERE event_key = current_edition() AND campaign_id = $1 AND id = $2
        AND kind = 'social' AND status <> 'canceled'`,
    [id, deliveryId],
  );
  return rowCount ? channelsNow() : null;
}

/** Null unless it waits for its time. A post without a zone goes out at once. */
const SCHEDULED_FOR = `COALESCE(
  (SELECT s.send_at FROM campaign_scheduled_sends s
    WHERE s.delivery_id = d.id AND s.status = 'scheduled'),
  (SELECT p.publish_at FROM campaign_publications p
    WHERE p.delivery_id = d.id AND p.status = 'scheduled' AND p.time_zone IS NOT NULL))`;

export async function listDeliveries(
  actorId: number,
  campaignId: number,
  { status, kind, scheduled, limit, offset }: DeliveryListQuery,
): Promise<CampaignDeliveryPage> {
  await getCampaign(actorId, campaignId);
  const matching = `AND d.campaign_id = $1
    AND ($2::text IS NULL OR d.status = $2) AND ($3::text IS NULL OR d.kind = $3)
    AND ($4::boolean IS NULL OR $4 = (${SCHEDULED_FOR} IS NOT NULL))`;
  const filter = [campaignId, status ?? null, kind ?? null, scheduled ?? null];
  const { rows } = await pool.query<DeliveryRow>(
    `${SELECT_DELIVERY} ${matching}
      ORDER BY CASE WHEN $4 THEN ${SCHEDULED_FOR} END, d.id DESC LIMIT $5 OFFSET $6`,
    [...filter, limit, offset],
  );
  const { rows: counted } = await pool.query<{ total: number }>(
    `SELECT count(*)::int AS total ${FROM_DELIVERIES} ${matching}`,
    filter,
  );
  return { items: await present(pool, rows), total: counted[0]?.total ?? 0 };
}

export async function getDelivery(
  actorId: number,
  params: DeliveryParams,
): Promise<CampaignDeliveryDetail> {
  await getCampaign(actorId, params.id);
  return findDelivery(pool, params, await channelsFor(params));
}

export const itemsOf = ({ items }: CampaignDeliveryDetail): DeliveryItemInput[] =>
  items.map(({ asset: { id: assetId }, altText }) =>
    altText ? { assetId, altText } : { assetId },
  );

/** H53: the files and the channel too, because a later edit replaces them and nothing else remembers. */
const auditState = (delivery: CampaignDeliveryDetail) => ({
  status: delivery.status,
  revision: delivery.revision,
  ...(delivery.plannedOn && { plannedOn: delivery.plannedOn }),
  assetIds: delivery.items.map(({ asset }) => asset.id),
  ...(delivery.approval?.unpublishedResult && { unpublishedResult: true }),
  ...(delivery.approval?.hiddenCompany && { hiddenCompany: true }),
  ...(delivery.post && {
    post: {
      channelId: delivery.post.channel.id,
      network: delivery.post.channel.network,
      placement: delivery.post.placement,
      language: delivery.post.language,
    },
  }),
});

export async function createDelivery(
  auth: AuthorizationContext,
  actorId: number,
  campaignId: number,
  input: CreateDeliveryInput,
): Promise<CampaignDeliveryDetail> {
  return withTransaction(async (client) => {
    await lockActiveCampaign(client, actorId, campaignId);
    return createIn(client, auth, actorId, campaignId, input);
  });
}

/** In a campaign that this transaction already holds. */
export async function createIn(
  client: PoolClient,
  auth: AuthorizationContext,
  actorId: number,
  campaignId: number,
  { kind, name, items = [], startFrom, plannedOn }: NewDeliveryInput,
): Promise<CampaignDeliveryDetail> {
  const deliveryId = await insertDelivery(client, actorId, { campaignId, kind, name, plannedOn });
  await insertItems(client, { id: deliveryId, campaignId, kind }, items);
  if (startFrom) {
    const empty = await findDelivery(client, { id: campaignId, deliveryId }, null);
    await saveEmail(client, deliveryId, emailChanges(empty, await placeReminderEmail(client)));
    await saveAudience(client, auth, empty, PLACE_REMINDER_AUDIENCE);
  }
  return findDelivery(client, { id: campaignId, deliveryId }, null);
}

export async function insertDelivery(
  client: PoolClient,
  actorId: number,
  {
    campaignId,
    kind,
    name,
    plannedOn,
  }: Pick<CampaignDelivery, "campaignId" | "kind" | "name"> & { plannedOn?: string },
): Promise<number> {
  const { rows } = await client.query<{ id: number }>(
    `INSERT INTO campaign_deliveries (campaign_id, kind, name, created_by, planned_on)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [campaignId, kind, name, actorId, plannedOn ?? null],
  );
  return (rows[0] as { id: number }).id;
}

/** The approval belongs to one exact content, so every change of state or content rewrites it. */
async function writeDelivery(
  client: PoolClient,
  { id }: CampaignDelivery,
  {
    status,
    name,
    approvedBy,
    confirmed,
  }: {
    status: CampaignDeliveryStatus;
    name: string;
    approvedBy?: number;
    confirmed?: Confirmations;
  },
): Promise<void> {
  await client.query(
    `UPDATE campaign_deliveries
        SET status = $2, name = $3, revision = revision + 1, approved_by = $4,
            approved_at = CASE WHEN $2 = 'approved' THEN now() END,
            approved_unpublished_result = $5, approved_hidden_company = $6
      WHERE id = $1`,
    [
      ...[id, status, name, approvedBy ?? null],
      ...[confirmed?.unpublishedResult ?? false, confirmed?.hiddenCompany ?? false],
    ],
  );
}

export function assertNotCanceled({ status }: CampaignDelivery): void {
  if (status === "canceled") {
    throw new ConflictError("Delivery is canceled", {
      code: ERROR_REASONS.CAMPAIGN_DELIVERY_CANCELED,
    });
  }
}

export function assertSeen({ revision }: CampaignDelivery, seen: number): void {
  if (revision !== seen) {
    throw new ConflictError("The delivery changed since it was read", {
      code: ERROR_REASONS.CAMPAIGN_DELIVERY_CHANGED,
      revision,
    });
  }
}

/** H53: nobody has to answer for how a draft was written, only for what was approved and went out. */
const isDraftWork = ({ status }: CampaignDelivery, action: AuditActionOf<"campaign_delivery">) =>
  action === "planned" || (action === "updated" && status === "draft");

/**
 * Runs one change with the campaign locked, which puts edits, approvals and archives in a single
 * line. `change` returns what was done, or null when there is nothing to change.
 */
export async function changeDelivery(
  actorId: number,
  params: DeliveryParams,
  change: (
    client: PoolClient,
    before: CampaignDeliveryDetail,
  ) => Promise<{
    action: AuditActionOf<"campaign_delivery">;
    changedFields?: string[];
    /** What else the entry is about. */
    about?: { enterpriseId: number };
  } | null>,
): Promise<CampaignDeliveryDetail> {
  const channels = await channelsFor(params);
  return withTransaction(async (client) => {
    await lockActiveCampaign(client, actorId, params.id);
    const before = await findDelivery(client, params, channels);
    // What is about to go out, or did, has to stay as it was approved.
    assertNotGoingOut(before);
    const done = await change(client, before);
    if (!done) return before;
    const { about, ...entry } = done;
    const after = await findDelivery(client, params, channels);
    if (isDraftWork(before, entry.action)) return after;
    await audit(client, {
      actorId,
      entityType: "campaign_delivery",
      entityId: params.deliveryId,
      ...entry,
      before: auditState(before),
      after: { campaignId: params.id, ...about, ...auditState(after) },
    });
    return after;
  });
}

async function replaceItems(
  client: PoolClient,
  delivery: CampaignDelivery,
  items: readonly DeliveryItemInput[],
): Promise<void> {
  await client.query("DELETE FROM campaign_delivery_items WHERE delivery_id = $1", [delivery.id]);
  await insertItems(client, delivery, items);
}

const POST_FIELDS = ["channel", "placement", "language", "text", "thread", "mentions"] as const;

const postChanges = (saved: CampaignPost | undefined, wanted: CampaignPost | undefined) =>
  POST_FIELDS.filter((field) => wanted && !isDeepStrictEqual(wanted[field], saved?.[field])).map(
    (field) => `post.${field}`,
  );

/** An approved delivery goes back to draft in the same step, before its content changes. */
export async function updateDelivery(
  auth: AuthorizationContext,
  actorId: number,
  params: DeliveryParams,
  { basedOn, name, items, email, audience, post: chosen }: UpdateDeliveryInput,
): Promise<CampaignDeliveryDetail> {
  const post = chosen && (await postToSave(actorId, await getDelivery(actorId, params), chosen));
  const updated = await changeDelivery(actorId, params, async (client, before) => {
    assertNotCanceled(before);
    assertSeen(before, basedOn);
    const changesName = name !== undefined && name !== before.name;
    const changesItems = items && !isDeepStrictEqual(items, itemsOf(before));
    const changesEmail = emailChanges(before, email);
    const changesAudience = audienceChanges(before, audience);
    const changesPost = postChanges(before.post, post);
    const changedFields = [
      ...(changesName ? ["name"] : []),
      ...(changesItems ? ["items"] : []),
      ...changesEmail.map(([language]) => `email.${language}`),
      ...(changesAudience ? ["audience"] : []),
      ...changesPost,
    ];
    if (changedFields.length === 0) return null;
    await writeDelivery(client, before, { status: "draft", name: name ?? before.name });
    if (changesItems) await replaceItems(client, before, items);
    await saveEmail(client, before.id, changesEmail);
    if (changesAudience) await saveAudience(client, auth, before, audience);
    if (post && changesPost.length > 0) await savePost(client, before.id, post);
    if (changesItems || changesPost.length > 0) await askAgain(client, before.id, actorId);
    if (before.status === "approved") changedFields.push("status");
    return { action: "updated", changedFields };
  });
  if (updated.companyReviews?.length) {
    await broadcast(SSE_TOPICS.SPONSORS, EVENTS.DOMAIN_CHANGED, {});
  }
  return updated;
}

export async function assertCanGoOut(
  client: PoolClient,
  problems: readonly CampaignDeliveryProblem[],
): Promise<void> {
  await assertEditionOpen(client);
  if (problems.length > 0) throw deliveryNotReady(problems);
}

/**
 * H45, H60: what goes out while its result or its company is hidden, at once or at the time somebody
 * schedules, is the approver's explicit decision. It belongs to this approval, so an edit asks for
 * it again.
 */
export async function approveDelivery(
  actorId: number,
  params: DeliveryParams,
  {
    revision,
    confirmUnpublishedResult = false,
    confirmHiddenCompany = false,
  }: ApproveDeliveryInput,
): Promise<CampaignDeliveryDetail> {
  const accepts: Confirmations = {
    unpublishedResult: confirmUnpublishedResult,
    hiddenCompany: confirmHiddenCompany,
  };
  return changeDelivery(actorId, params, async (client, before) => {
    assertNotCanceled(before);
    assertSeen(before, revision);
    if (before.status === "approved") return null;
    assertNotTemplate(await findCampaign(client, actorId, params.id));
    const { name, problems } = before;
    await assertCanGoOut(
      client,
      problems.filter((problem) => CONFIRMABLE.every(({ reason }) => problem.reason !== reason)),
    );
    const confirmed: Confirmations = { unpublishedResult: false, hiddenCompany: false };
    for (const { reason, confirmed: what, code, message } of CONFIRMABLE) {
      const hidden = problems.filter((problem) => problem.reason === reason);
      if (hidden.length > 0 && !accepts[what]) {
        throw new ConflictError(message, { code, problems: hidden });
      }
      confirmed[what] = hidden.length > 0;
    }
    await writeDelivery(client, before, {
      status: "approved",
      name,
      approvedBy: actorId,
      confirmed,
    });
    return { action: "approved" };
  });
}

/** Repeating it returns the delivery without a second audit entry. */
export async function withdrawApproval(
  actorId: number,
  params: DeliveryParams,
): Promise<CampaignDeliveryDetail> {
  return changeDelivery(actorId, params, async (client, before) => {
    assertNotCanceled(before);
    if (before.status === "draft") return null;
    await writeDelivery(client, before, { status: "draft", name: before.name });
    return { action: "approval_withdrawn" };
  });
}

/**
 * Only what never went out. Its designs and files stay in the campaign, and can then be deleted.
 */
export async function deleteDelivery(actorId: number, params: DeliveryParams): Promise<void> {
  const reviewed = await withTransaction(async (client) => {
    await lockActiveCampaign(client, actorId, params.id);
    const delivery = await findDelivery(client, params, null);
    assertNotGoingOut(delivery);
    if (delivery.status === "approved") {
      throw new ConflictError("An approved delivery has to be canceled first", {
        code: ERROR_REASONS.CAMPAIGN_DELIVERY_APPROVED,
      });
    }
    await client.query("DELETE FROM campaign_deliveries WHERE id = $1", [params.deliveryId]);
    await audit(client, {
      actorId,
      entityType: "campaign_delivery",
      entityId: params.deliveryId,
      action: "deleted",
      before: { campaignId: params.id, kind: delivery.kind, ...auditState(delivery) },
    });
    return Boolean(delivery.companyReviews?.length);
  });
  if (reviewed) await broadcast(SSE_TOPICS.SPONSORS, EVENTS.DOMAIN_CHANGED, {});
}

/** Repeating it returns the delivery without a second audit entry. */
export async function cancelDelivery(
  actorId: number,
  params: DeliveryParams,
): Promise<CampaignDeliveryDetail> {
  return changeDelivery(actorId, params, async (client, before) => {
    if (before.status === "canceled") return null;
    await writeDelivery(client, before, { status: "canceled", name: before.name });
    return { action: "canceled" };
  });
}

/** It is not content, so neither the revision nor the approval changes. */
export async function planDelivery(
  actorId: number,
  params: DeliveryParams,
  { plannedOn }: PlanDeliveryInput,
): Promise<CampaignDeliveryDetail> {
  return changeDelivery(actorId, params, async (client, before) => {
    assertNotCanceled(before);
    assertNotTemplate(await findCampaign(client, actorId, params.id));
    if (before.plannedOn === plannedOn) return null;
    await client.query("UPDATE campaign_deliveries SET planned_on = $2 WHERE id = $1", [
      before.id,
      plannedOn,
    ]);
    return { action: "planned", changedFields: ["plannedOn"] };
  });
}

/**
 * #1420, H18, H60: the only way for a delivery to go out. Whoever sends or publishes calls it
 * right before, in the transaction that records the send and in the delivery's edition: approval
 * can be old, and since then a file may have been archived or a result hidden. The campaign stays
 * locked, so until that transaction ends nobody edits, withdraws, cancels or archives anything.
 * For a post, give it what `channelsNow` said before the transaction.
 */
export async function lockDeliveryToSend(
  client: PoolClient,
  deliveryId: number,
  channels: ChannelsNow | null = null,
): Promise<CampaignDeliveryDetail> {
  const { rows } = await client.query<{ id: number; status: CampaignStatus }>(
    `SELECT c.id, c.status FROM campaigns c
      WHERE c.event_key = current_edition()
        AND c.id = (SELECT campaign_id FROM campaign_deliveries WHERE id = $1) FOR UPDATE`,
    [deliveryId],
  );
  const [campaign] = rows;
  if (!campaign) throw notFound();
  if (campaign.status === "archived") {
    throw new ConflictError("Campaign is archived", { code: ERROR_REASONS.CAMPAIGN_ARCHIVED });
  }
  const delivery = await findDelivery(client, { id: campaign.id, deliveryId }, channels);
  if (delivery.status !== "approved") {
    throw new ConflictError("Delivery is not approved", {
      code: ERROR_REASONS.CAMPAIGN_DELIVERY_NOT_APPROVED,
    });
  }
  // A worker calls it for a post whose publication has already started, and checks that one itself.
  assertNotGoingOut({ ...delivery, publication: null });
  await assertCanGoOut(client, delivery.problems);
  return delivery;
}
