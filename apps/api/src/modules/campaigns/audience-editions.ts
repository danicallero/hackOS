import type { CampaignAudience, CampaignAudienceEdition } from "@hackos/shared/campaign-audience";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { Queryable } from "../../db/pool.js";
import { type AuthorizationContext, userHasCapability } from "../../lib/capabilities.js";
import { ForbiddenError } from "../../runtime/errors.js";

type Groups = CampaignAudience["include"];

/** The editions these groups read. People chosen by hand belong to none. */
export function editionsRead(groups: Groups, eventKey: string): string[] {
  const read = groups.flatMap((group) => {
    if (group.type === "people") return [];
    return ("editions" in group && group.editions) || [eventKey];
  });
  return [...new Set(read)];
}

/** #2139: a draft is nobody's past, and an edition without dates counts once it is closed. */
export async function readPastEditions(
  db: Queryable,
  eventKey: string,
): Promise<CampaignAudienceEdition[]> {
  const { rows } = await db.query<CampaignAudienceEdition>(
    `SELECT e.event_key AS "eventKey", e.name
       FROM editions e JOIN editions own ON own.event_key = $1
      WHERE e.event_key <> own.event_key AND e.status <> 'draft'
        AND (e.status = 'closed' OR e.starts_at < own.starts_at)
      ORDER BY e.starts_at DESC NULLS LAST, e.event_key`,
    [eventKey],
  );
  return rows;
}

export async function readEditions(
  db: Queryable,
  eventKeys: string[],
): Promise<CampaignAudienceEdition[]> {
  const { rows } = await db.query<CampaignAudienceEdition>(
    `SELECT event_key AS "eventKey", name FROM editions WHERE event_key = ANY($1::text[])
      ORDER BY starts_at DESC NULLS LAST, event_key`,
    [eventKeys],
  );
  return rows;
}

export const canUsePastEditions = (auth: AuthorizationContext) =>
  userHasCapability(auth, CAPABILITIES.CAMPAIGNS_PAST_EDITIONS);

/**
 * H8: roles are given per edition, so a permission of the campaign's says nothing about the people
 * of another. Excluding them needs it too, because it shows who was there.
 */
export async function assertCanUseEditions(
  auth: AuthorizationContext,
  { eventKey }: { eventKey: string },
  { include, exclude }: CampaignAudience,
): Promise<void> {
  if (editionsRead([...include, ...exclude], eventKey).every((key) => key === eventKey)) return;
  if (await canUsePastEditions(auth)) return;
  throw new ForbiddenError("Writing to people of past editions needs campaigns:past-editions", {
    code: ERROR_REASONS.CAMPAIGN_AUDIENCE_EDITIONS_FORBIDDEN,
  });
}
