import { isDeepStrictEqual } from "node:util";
import type { CampaignAudience } from "@hackos/shared/campaign-audience";
import type { CampaignDelivery, CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import type { PoolClient } from "pg";
import type { Queryable } from "../../db/pool.js";
import type { AuthorizationContext } from "../../lib/capabilities.js";
import { BadRequestError, ForbiddenError } from "../../runtime/errors.js";
import { assertCanUseAudience, assertGroupsAvailable, readScope } from "./audience.js";
import { assertCanAddPeople, assertPeopleAvailable } from "./audience-people.js";
import { deliveryNotEmail } from "./delivery-errors.js";

export async function readAudience(
  db: Queryable,
  { id }: CampaignDelivery,
): Promise<CampaignAudience | null> {
  const { rows } = await db.query<{ audience: CampaignAudience }>(
    "SELECT audience FROM campaign_delivery_audiences WHERE delivery_id = $1",
    [id],
  );
  return rows[0]?.audience ?? null;
}

/** Whether `wanted` is not what the delivery already has. Null takes the audience away. */
export function audienceChanges(
  { kind, audience = null }: CampaignDeliveryDetail,
  wanted: CampaignAudience | null | undefined,
): wanted is CampaignAudience | null {
  if (wanted === undefined) return false;
  if (kind !== "email") throw deliveryNotEmail();
  return !isDeepStrictEqual(wanted, audience);
}

/**
 * H54: a copy must not give somebody an audience they could not choose, nor one that is gone. The
 * email then says that it has no audience.
 */
export async function audienceToCopy(
  client: PoolClient,
  auth: AuthorizationContext,
  campaignId: number,
  audience: CampaignAudience | null | undefined,
): Promise<CampaignAudience | null> {
  if (!audience) return null;
  try {
    await assertAudience(client, auth, campaignId, { saved: null, audience });
    return audience;
  } catch (err) {
    if (err instanceof ForbiddenError || err instanceof BadRequestError) return null;
    throw err;
  }
}

async function assertAudience(
  client: PoolClient,
  auth: AuthorizationContext,
  campaignId: number,
  { saved, audience }: { saved: CampaignAudience | null; audience: CampaignAudience },
): Promise<void> {
  const scope = await readScope(client, campaignId);
  await assertCanUseAudience(auth, scope, audience);
  await assertCanAddPeople(auth, saved, audience);
  await assertGroupsAvailable(client, scope, audience);
  await assertPeopleAvailable(client, scope, audience);
}

export async function saveAudience(
  client: PoolClient,
  auth: AuthorizationContext,
  { id, campaignId, audience: saved = null }: CampaignDeliveryDetail,
  audience: CampaignAudience | null,
): Promise<void> {
  if (audience) await assertAudience(client, auth, campaignId, { saved, audience });
  await client.query("DELETE FROM campaign_delivery_audiences WHERE delivery_id = $1", [id]);
  if (!audience) return;
  await client.query(
    "INSERT INTO campaign_delivery_audiences (delivery_id, audience) VALUES ($1, $2::jsonb)",
    [id, JSON.stringify(audience)],
  );
}
