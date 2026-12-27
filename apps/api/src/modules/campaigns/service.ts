import type { Campaign, CampaignPage, CampaignStatus } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { PoolClient } from "pg";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { isSyntheticOperator } from "../../lib/fixture-subject-scope.js";
import { ConflictError, NotFoundError } from "../../runtime/errors.js";
import { cancelScheduled } from "./publication-state.js";
import { announceRenders, cancelPendingRenders } from "./render-state.js";
import { cancelScheduledSends } from "./scheduled-send-state.js";
import type { CampaignListQuery, CreateCampaignInput, UpdateCampaignInput } from "./schemas.js";
import { stopSends } from "./send-state.js";

interface CampaignRow {
  id: number;
  name: string;
  objective: string | null;
  status: CampaignStatus;
  created_at: Date;
  updated_at: Date;
}

const COLUMNS = "c.id, c.name, c.objective, c.status, c.created_at, c.updated_at";

/** H54: a campaign is on the review-fixture side of whoever created it; `$1` is the caller's. */
const IN_SCOPE = `FROM campaigns c LEFT JOIN users author ON author.id = c.created_by
  WHERE c.event_key = current_edition() AND COALESCE(author.is_test_account, false) = $1`;

function present(row: CampaignRow): Campaign {
  return {
    id: row.id,
    name: row.name,
    objective: row.objective,
    status: row.status,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

async function findCampaign(
  db: Queryable,
  actorId: number,
  id: number,
  lock: "" | "FOR UPDATE OF c",
): Promise<Campaign> {
  const { rows } = await db.query<CampaignRow>(
    `SELECT ${COLUMNS} ${IN_SCOPE} AND c.id = $2 ${lock}`,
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

async function saveCampaign(client: PoolClient, campaign: Campaign): Promise<Campaign> {
  const { rows } = await client.query<CampaignRow>(
    `UPDATE campaigns c SET name = $2, objective = $3, status = $4 WHERE c.id = $1
     RETURNING ${COLUMNS}`,
    [campaign.id, campaign.name, campaign.objective, campaign.status],
  );
  return present(rows[0] as CampaignRow);
}

export async function listCampaigns(
  actorId: number,
  query: CampaignListQuery,
): Promise<CampaignPage> {
  const matching = `${IN_SCOPE} AND ($2::text IS NULL OR c.status = $2)`;
  const filter = [await isSyntheticOperator(pool, actorId), query.status ?? null];
  const { rows } = await pool.query<CampaignRow>(
    `SELECT ${COLUMNS} ${matching} ORDER BY c.created_at DESC, c.id DESC LIMIT $3 OFFSET $4`,
    [...filter, query.limit, query.offset],
  );
  const { rows: counted } = await pool.query<{ total: number }>(
    `SELECT count(*)::int AS total ${matching}`,
    filter,
  );
  return { items: rows.map(present), total: counted[0]?.total ?? 0 };
}

export async function getCampaign(actorId: number, id: number): Promise<Campaign> {
  return findCampaign(pool, actorId, id, "");
}

export async function createCampaign(
  actorId: number,
  input: CreateCampaignInput,
): Promise<Campaign> {
  return withTransaction(async (client) => {
    const { rows } = await client.query<CampaignRow>(
      `INSERT INTO campaigns AS c (name, objective, created_by) VALUES ($1, $2, $3)
       RETURNING ${COLUMNS}`,
      [input.name, input.objective ?? null, actorId],
    );
    const campaign = present(rows[0] as CampaignRow);
    await audit(client, {
      actorId,
      entityType: "campaign",
      entityId: campaign.id,
      action: "created",
      after: { status: campaign.status },
    });
    return campaign;
  });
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
    const campaign = await saveCampaign(client, {
      ...before,
      name: input.name ?? before.name,
      objective: input.objective === undefined ? before.objective : input.objective,
    });
    await audit(client, {
      actorId,
      entityType: "campaign",
      entityId: id,
      action: "updated",
      changedFields,
    });
    return campaign;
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
