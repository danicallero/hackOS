import { linkedinAccountUrl } from "@hackos/shared/campaign-mentions";
import type { CampaignMention } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { pool } from "../../../db/pool.js";
import { likeTokens, matchesAllTokens } from "../../../lib/like.js";
import { BadRequestError } from "../../../runtime/errors.js";
import { findCampaignChannel, socialUnavailable } from "./channels.js";
import { socialProvider } from "./index.js";
import { SocialProviderError } from "./provider.js";

const MAX_FOUND = 8;

/** The provider cannot search by name, so a name only finds who the edition already mentioned. */
async function mentionedBefore(q: string): Promise<CampaignMention[]> {
  const { rows } = await pool.query<CampaignMention>(
    `SELECT kind, id, name FROM (
       SELECT DISTINCT ON (m.id) m.kind, m.id, m.name
         FROM campaign_delivery_posts p
         JOIN campaign_deliveries d ON d.id = p.delivery_id
        CROSS JOIN LATERAL jsonb_to_recordset(p.mentions) AS m(kind text, id text, name text)
        WHERE d.event_key = current_edition() AND p.network = 'linkedin'
          AND ${matchesAllTokens("m.name", "$1")}
        ORDER BY m.id, p.delivery_id DESC
     ) found ORDER BY name, id LIMIT $2`,
    [likeTokens(q), MAX_FOUND],
  );
  return rows;
}

async function accountAt(channelId: string, url: string) {
  try {
    const provider = await socialProvider("linkedin");
    return (await provider.findAccount?.({ channelId, url })) ?? "unknown";
  } catch (error) {
    throw error instanceof SocialProviderError ? socialUnavailable(error) : error;
  }
}

/** #1420: who a post of this channel can name. H54: a review account has no channels. */
export async function searchAccounts(
  actorId: number,
  { channelId, q }: { channelId: string; q: string },
): Promise<{ items: CampaignMention[] }> {
  const channel = await findCampaignChannel(actorId, channelId);
  if (!channel) {
    throw new BadRequestError("The channel is not connected at the social provider", {
      code: ERROR_REASONS.CAMPAIGN_CHANNEL_UNKNOWN,
    });
  }
  if (channel.network !== "linkedin") return { items: [] };
  const url = linkedinAccountUrl(q);
  if (!url) return { items: await mentionedBefore(q) };
  const found = await accountAt(channelId, url);
  if (found === "refused") {
    throw new BadRequestError("LinkedIn only finds people for who administers a page", {
      code: ERROR_REASONS.CAMPAIGN_ACCOUNT_LOOKUP_REFUSED,
    });
  }
  return { items: found === "unknown" ? [] : [found] };
}
