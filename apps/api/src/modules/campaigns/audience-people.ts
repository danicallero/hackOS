import type { CampaignAudience, CampaignAudiencePerson } from "@hackos/shared/campaign-audience";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { pool, type Queryable } from "../../db/pool.js";
import { type AuthorizationContext, userHasCapability } from "../../lib/capabilities.js";
import { likeTokens, matchesAllTokens } from "../../lib/like.js";
import { liveUserSql } from "../../lib/sql-predicates.js";
import { BadRequestError, ForbiddenError } from "../../runtime/errors.js";
import { type AudienceScope, readScope } from "./audience.js";
import type { AudiencePeopleQuery } from "./schemas.js";
import { getCampaign } from "./service.js";

const PEOPLE_FOUND_MAX = 20;

/** H54: a review account's campaign sees review accounts, and any other one sees the rest. */
const AVAILABLE_SQL = `${liveUserSql()} AND u.is_test_account = $1`;

/** People to choose by hand: the ones with these ids, or the first that match a text. */
export async function findAudiencePeople(
  actorId: number,
  campaignId: number,
  wanted: AudiencePeopleQuery,
): Promise<{ items: CampaignAudiencePerson[] }> {
  await getCampaign(actorId, campaignId);
  const { synthetic } = await readScope(pool, campaignId);
  const byId = "ids" in wanted;
  const matches = byId
    ? "u.id = ANY($2::int[])"
    : `${matchesAllTokens("concat_ws(' ', u.name, u.surname, u.email)", "$2")}
       ORDER BY u.surname NULLS LAST, u.name NULLS LAST, u.id LIMIT ${PEOPLE_FOUND_MAX}`;
  const { rows } = await pool.query<CampaignAudiencePerson>(
    `SELECT u.id, u.name, u.surname, u.email FROM users u WHERE ${AVAILABLE_SQL} AND ${matches}`,
    [synthetic, byId ? wanted.ids : likeTokens(wanted.q)],
  );
  return { items: rows };
}

const chosenIn = (groups: CampaignAudience["include"]) =>
  groups.flatMap((group) => (group.type === "people" ? group.userIds : []));

/** Whoever cannot know who receives an email (H51) can keep or take out people, not name them. */
export async function assertCanAddPeople(
  auth: AuthorizationContext,
  saved: CampaignAudience | null,
  wanted: CampaignAudience,
): Promise<void> {
  const adds = (["include", "exclude"] as const).some((side) => {
    const before = new Set(chosenIn(saved?.[side] ?? []));
    return chosenIn(wanted[side]).some((id) => !before.has(id));
  });
  if (!adds || (await userHasCapability(auth, CAPABILITIES.CAMPAIGNS_SEND))) return;
  throw new ForbiddenError("Choosing people by hand needs campaigns:send", {
    code: ERROR_REASONS.CAMPAIGN_AUDIENCE_PEOPLE_FORBIDDEN,
  });
}

/**
 * Only when an audience is saved: an account that is closed later just gets nothing, and there is
 * nobody left to protect in a list of excluded people.
 */
export async function assertPeopleAvailable(
  db: Queryable,
  { synthetic }: AudienceScope,
  { include, exclude }: CampaignAudience,
): Promise<void> {
  const chosen = chosenIn([...include, ...exclude]);
  if (chosen.length === 0) return;
  const { rows } = await db.query<{ id: number }>(
    `SELECT u.id FROM users u WHERE ${AVAILABLE_SQL} AND u.id = ANY($2::int[])`,
    [synthetic, chosen],
  );
  const available = new Set(rows.map(({ id }) => id));
  const userIds = [...new Set(chosen)].filter((id) => !available.has(id));
  if (userIds.length === 0) return;
  throw new BadRequestError("The audience names someone who is not available", {
    code: ERROR_REASONS.CAMPAIGN_AUDIENCE_GROUP_UNAVAILABLE,
    userIds,
  });
}
