import { campaignPostProblems } from "@hackos/shared/campaign-networks";
import type {
  CampaignDelivery,
  CampaignDeliveryDetail,
  CampaignDeliveryItem,
  CampaignDeliveryProblem,
  CampaignPost,
} from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { PoolClient } from "pg";
import type { Queryable } from "../../db/pool.js";
import { BadRequestError } from "../../runtime/errors.js";
import type { UpdateDeliveryInput } from "./schemas.js";
import { type ChannelsNow, listCampaignChannels } from "./social/channels.js";

export const deliveryNotSocial = () =>
  new BadRequestError("Only a social delivery has a post and alternative texts", {
    code: ERROR_REASONS.CAMPAIGN_DELIVERY_NOT_SOCIAL,
  });

interface PostRow {
  channel_id: string;
  network: CampaignPost["channel"]["network"];
  channel_name: string;
  placement: CampaignPost["placement"];
  language: CampaignPost["language"];
  text: string;
}

export async function readPost(
  db: Queryable,
  { id, kind }: CampaignDelivery,
): Promise<CampaignPost | undefined> {
  if (kind !== "social") return undefined;
  const { rows } = await db.query<PostRow>(
    `SELECT channel_id, network, channel_name, placement, language, text
       FROM campaign_delivery_posts WHERE delivery_id = $1`,
    [id],
  );
  if (!rows[0]) return undefined;
  const { channel_id, network, channel_name, placement, language, text } = rows[0];
  return { channel: { id: channel_id, network, name: channel_name }, placement, language, text };
}

/** Asks the provider only for a channel the delivery does not have yet, so never in a transaction. */
export async function postToSave(
  actorId: number,
  { kind, post: saved }: CampaignDeliveryDetail,
  { channelId, ...content }: NonNullable<UpdateDeliveryInput["post"]>,
): Promise<CampaignPost> {
  if (kind !== "social") throw deliveryNotSocial();
  if (saved?.channel.id === channelId) return { channel: saved.channel, ...content };
  const { items } = await listCampaignChannels(actorId);
  const chosen = items.find(({ id }) => id === channelId);
  if (!chosen) {
    throw new BadRequestError("The channel is not connected at the social provider", {
      code: ERROR_REASONS.CAMPAIGN_CHANNEL_UNKNOWN,
    });
  }
  const { id, network, name } = chosen;
  return { channel: { id, network, name }, ...content };
}

export async function savePost(
  client: PoolClient,
  deliveryId: number,
  { channel, placement, language, text }: CampaignPost,
): Promise<void> {
  await client.query("DELETE FROM campaign_delivery_posts WHERE delivery_id = $1", [deliveryId]);
  await client.query(
    `INSERT INTO campaign_delivery_posts
       (delivery_id, channel_id, network, channel_name, placement, language, text)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [deliveryId, channel.id, channel.network, channel.name, placement, language, text],
  );
}

function channelReason(
  { channel }: CampaignPost,
  channels: ChannelsNow,
): CampaignDeliveryProblem["reason"] | null {
  if (!channels) return null;
  const now = channels.find(({ id }) => id === channel.id);
  if (!now) return "channel_missing";
  return now.status === "connected" ? null : "channel_disconnected";
}

/** H54: also stops a post that reached a review account's campaign in any other way. */
async function isReviewCampaign(db: Queryable, campaignId: number): Promise<boolean> {
  const { rowCount } = await db.query(
    `SELECT 1 FROM campaigns c JOIN users author ON author.id = c.created_by
      WHERE c.id = $1 AND author.is_test_account`,
    [campaignId],
  );
  return rowCount === 1;
}

interface SocialContent {
  campaignId: number;
  post?: CampaignPost;
  items: readonly CampaignDeliveryItem[];
}

export async function postProblems(
  db: Queryable,
  { campaignId, post, items }: SocialContent,
  channels: ChannelsNow,
): Promise<CampaignDeliveryProblem[]> {
  if (!post) return [{ assetId: null, reason: "channel_not_chosen" }];
  const reason = (await isReviewCampaign(db, campaignId))
    ? "channel_missing"
    : channelReason(post, channels);
  const files = items.map(({ asset, altText }) => ({ ...asset, altText }));
  const { channel, placement, text } = post;
  return [
    ...(reason ? [{ assetId: null, reason }] : []),
    ...campaignPostProblems({ network: channel.network, placement, text, files }),
  ];
}
