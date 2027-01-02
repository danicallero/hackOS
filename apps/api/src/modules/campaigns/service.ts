import type {
  Campaign,
  CampaignPage,
  CampaignStarter,
  CampaignStatus,
  CampaignSummary,
} from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { PoolClient } from "pg";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { isSyntheticOperator } from "../../lib/fixture-subject-scope.js";
import { campaignFilesPrefix } from "../../lib/profile-files.js";
import { deletePrefix } from "../../lib/storage.js";
import { ConflictError, NotFoundError } from "../../runtime/errors.js";
import { OUT_AT } from "./delivery-time.js";
import { cancelScheduled } from "./publication-state.js";
import { announceRenders, cancelPendingRenders } from "./render-state.js";
import { cancelScheduledSends } from "./scheduled-send-state.js";
import type { CampaignsQuery, CreateCampaignInput, UpdateCampaignInput } from "./schemas.js";
import { stopSends } from "./send-state.js";

interface CampaignRow {
  id: number;
  name: string;
  objective: string | null;
  status: CampaignStatus;
  is_template: boolean;
  created_at: Date;
  updated_at: Date;
}

interface SummaryRow extends CampaignRow {
  emails: number;
  posts: number;
  pieces: number;
  next_out_at: Date | null;
}

const SUMMARY = `LEFT JOIN LATERAL (
    SELECT count(*) FILTER (WHERE d.kind = 'email')::int AS emails,
           count(*) FILTER (WHERE d.kind = 'social')::int AS posts,
           min(${OUT_AT}) FILTER (WHERE ${OUT_AT} > now()) AS next_out_at
      FROM campaign_deliveries d
     WHERE d.campaign_id = c.id AND d.status <> 'canceled') deliveries ON true
  LEFT JOIN LATERAL (
    SELECT count(*)::int AS pieces FROM campaign_pieces p
     WHERE p.campaign_id = c.id AND p.status = 'active') pieces ON true`;

const COLUMNS = "c.id, c.name, c.objective, c.status, c.is_template, c.created_at, c.updated_at";

/** H54: a campaign is on the review-fixture side of whoever created it; `$1` is the caller's. */
const inScope = (joined = "") => `FROM campaigns c
  LEFT JOIN users author ON author.id = c.created_by ${joined}
  WHERE c.event_key = current_edition() AND COALESCE(author.is_test_account, false) = $1`;

function present(row: CampaignRow): Campaign {
  return {
    id: row.id,
    name: row.name,
    objective: row.objective,
    status: row.status,
    isTemplate: row.is_template,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

const presentSummary = (row: SummaryRow): CampaignSummary => ({
  ...present(row),
  emails: row.emails,
  posts: row.posts,
  pieces: row.pieces,
  nextOutAt: row.next_out_at?.toISOString() ?? null,
});

export async function findCampaign(
  db: Queryable,
  actorId: number,
  id: number,
  lock: "" | "FOR UPDATE OF c" = "",
): Promise<Campaign> {
  const { rows } = await db.query<CampaignRow>(
    `SELECT ${COLUMNS} ${inScope()} AND c.id = $2 ${lock}`,
    [await isSyntheticOperator(db, actorId), id],
  );
  if (!rows[0]) {
    throw new NotFoundError("Campaign not found", { code: ERROR_REASONS.CAMPAIGN_NOT_FOUND });
  }
  return present(rows[0]);
}

/** Every write to something inside a campaign goes through this lock, which also orders them. */
export async function lockActiveCampaign(
  client: PoolClient,
  actorId: number,
  id: number,
): Promise<Campaign> {
  const campaign = await findCampaign(client, actorId, id, "FOR UPDATE OF c");
  if (campaign.status === "archived") {
    throw new ConflictError("Campaign is archived", { code: ERROR_REASONS.CAMPAIGN_ARCHIVED });
  }
  return campaign;
}

export function assertNotTemplate({ isTemplate }: Campaign): void {
  if (isTemplate) {
    throw new ConflictError("A template is copied, never sent", {
      code: ERROR_REASONS.CAMPAIGN_IS_TEMPLATE,
    });
  }
}

async function saveCampaign(client: PoolClient, campaign: Campaign): Promise<Campaign> {
  const { rows } = await client.query<CampaignRow>(
    `UPDATE campaigns c SET name = $2, objective = $3, status = $4 WHERE c.id = $1
     RETURNING ${COLUMNS}`,
    [campaign.id, campaign.name, campaign.objective, campaign.status],
  );
  return present(rows[0] as CampaignRow);
}

export async function listCampaigns(actorId: number, query: CampaignsQuery): Promise<CampaignPage> {
  const matching =
    "AND ($2::text IS NULL OR c.status = $2) AND ($3 = 'all' OR c.is_template = ($3 = 'true'))";
  const filter = [await isSyntheticOperator(pool, actorId), query.status ?? null, query.template];
  const { rows } = await pool.query<SummaryRow>(
    `SELECT ${COLUMNS}, deliveries.*, pieces.pieces ${inScope(SUMMARY)} ${matching} ORDER BY c.created_at DESC, c.id DESC LIMIT $4 OFFSET $5`,
    [...filter, query.limit, query.offset],
  );
  const { rows: counted } = await pool.query<{ total: number }>(
    `SELECT count(*)::int AS total ${inScope()} ${matching}`,
    filter,
  );
  return { items: rows.map(presentSummary), total: counted[0]?.total ?? 0 };
}

export async function getCampaign(actorId: number, id: number): Promise<Campaign> {
  return findCampaign(pool, actorId, id);
}

export type NewCampaign = CreateCampaignInput & { starter?: CampaignStarter | null };

export async function createCampaign(
  actorId: number,
  input: CreateCampaignInput,
): Promise<Campaign> {
  return withTransaction((client) => insertCampaign(client, actorId, input));
}

export async function insertCampaign(
  client: PoolClient,
  actorId: number,
  { name, objective = null, isTemplate, starter = null }: NewCampaign,
): Promise<Campaign> {
  const { rows } = await client.query<CampaignRow>(
    `INSERT INTO campaigns AS c (name, objective, is_template, starter, created_by)
     VALUES ($1, $2, $3, $4, $5) RETURNING ${COLUMNS}`,
    [name, objective, isTemplate, starter, actorId],
  );
  return present(rows[0] as CampaignRow);
}

export async function updateCampaign(
  actorId: number,
  id: number,
  input: UpdateCampaignInput,
): Promise<Campaign> {
  return withTransaction(async (client) => {
    const before = await lockActiveCampaign(client, actorId, id);
    const changedFields = (["name", "objective"] as const).filter(
      (field) => input[field] !== undefined && input[field] !== before[field],
    );
    if (changedFields.length === 0) return before;
    return saveCampaign(client, {
      ...before,
      name: input.name ?? before.name,
      objective: input.objective === undefined ? before.objective : input.objective,
    });
  });
}

/** Repeating it, or losing the race for it, returns the campaign without a second audit entry. */
export async function setCampaignStatus(
  actorId: number,
  id: number,
  status: CampaignStatus,
): Promise<Campaign> {
  let canceled: number[] = [];
  const campaign = await withTransaction(async (client) => {
    const before = await findCampaign(client, actorId, id, "FOR UPDATE OF c");
    if (before.status === status) return before;
    if (status === "archived") {
      const reason = ERROR_REASONS.CAMPAIGN_ARCHIVED;
      canceled = await cancelPendingRenders(client, { campaignId: id }, reason);
      await cancelScheduledSends(client, { campaignId: id }, { actorId, error: reason });
      await stopSends(client, { campaignId: id }, { actorId, reason });
      await cancelScheduled(client, { campaignId: id }, { actorId, reason });
    }
    const campaign = await saveCampaign(client, { ...before, status });
    await audit(client, {
      actorId,
      entityType: "campaign",
      entityId: id,
      action: status === "archived" ? "archived" : "restored",
      before: { status: before.status },
      after: { status },
    });
    return campaign;
  });
  await announceRenders(canceled);
  return campaign;
}

/**
 * Only a template: nothing in one ever goes out, while a campaign keeps what was sent. The objects
 * go last: if storage fails, the rows stay and deleting can be tried again.
 */
export async function deleteTemplate(actorId: number, id: number): Promise<void> {
  await withTransaction(async (client) => {
    const { isTemplate, status } = await findCampaign(client, actorId, id, "FOR UPDATE OF c");
    if (!isTemplate) {
      throw new ConflictError("Only a template can be deleted whole", {
        code: ERROR_REASONS.CAMPAIGN_NOT_TEMPLATE,
      });
    }
    await client.query("DELETE FROM campaigns WHERE id = $1", [id]);
    await audit(client, {
      actorId,
      entityType: "campaign",
      entityId: id,
      action: "deleted",
      before: { status },
    });
    await deletePrefix(campaignFilesPrefix(id));
  });
}
