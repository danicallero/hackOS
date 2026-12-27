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
import { pool, type Queryable } from "../../db/pool.js";
import { BadRequestError } from "../../runtime/errors.js";
import type { DeliveryParams, UpdateDeliveryInput } from "./schemas.js";
import { assertCanPublishOn, type ChannelsNow, findCampaignChannel } from "./social/channels.js";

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

/** 503 when this deployment cannot publish where the post goes. Without a post, nothing to say. */
export async function assertCanPublish({ id: campaignId, deliveryId }: DeliveryParams) {
  const { rows } = await pool.query<Pick<PostRow, "network">>(
    `SELECT p.network FROM campaign_delivery_posts p
       JOIN campaign_deliveries d ON d.id = p.delivery_id
      WHERE d.event_key = current_edition() AND d.campaign_id = $1 AND d.id = $2`,
    [campaignId, deliveryId],
  );
  if (rows[0]) await assertCanPublishOn(rows[0].network);
}

async function channelUsedIn(
  campaignId: number,
  channelId: string,
): Promise<CampaignPost["channel"] | null> {
  const { rows } = await pool.query<Pick<PostRow, "network" | "channel_name">>(
    `SELECT p.network, p.channel_name FROM campaign_delivery_posts p
       JOIN campaign_deliveries d ON d.id = p.delivery_id
      WHERE d.event_key = current_edition() AND d.campaign_id = $1 AND p.channel_id = $2
      ORDER BY d.id DESC LIMIT 1`,
    [campaignId, channelId],
  );
  return rows[0] ? { id: channelId, network: rows[0].network, name: rows[0].channel_name } : null;
}

async function channelAtProvider(
  actorId: number,
  channelId: string,
): Promise<CampaignPost["channel"] | null> {
  const found = await findCampaignChannel(actorId, channelId);
  return found ? { id: found.id, network: found.network, name: found.name } : null;
}

/**
 * Asks the provider only for a channel the delivery does not have yet, so never in a transaction.
 * One that another post of the campaign has can be written again without it: that is how a copy
 * keeps its text. If it is gone, `channel_missing` still stops the post.
 */
export async function postToSave(
  actorId: number,
  { kind, campaignId, post: saved }: CampaignDeliveryDetail,
  { channelId, ...content }: NonNullable<UpdateDeliveryInput["post"]>,
): Promise<CampaignPost> {
  if (kind !== "social") throw deliveryNotSocial();
  if (saved?.channel.id === channelId) return { channel: saved.channel, ...content };
  const used = await channelUsedIn(campaignId, channelId);
  const listed = await channelAtProvider(actorId, channelId).catch((error) => {
    if (used) return null;
    throw error;
  });
  const channel = listed ?? used;
  if (!channel) {
    throw new BadRequestError("The channel is not connected at the social provider", {
      code: ERROR_REASONS.CAMPAIGN_CHANNEL_UNKNOWN,
    });
  }
  return { channel, ...content };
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
  channels: ChannelsNow | null,
): CampaignDeliveryProblem["reason"] | null {
  const listed = channels?.get(channel.network);
  if (!listed) return null;
  const now = listed.find(({ id }) => id === channel.id);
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
  channels: ChannelsNow | null,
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
