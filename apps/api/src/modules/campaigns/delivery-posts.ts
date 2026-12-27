import { campaignPostProblems } from "@hackos/shared/campaign-networks";
import type {
  CampaignDelivery,
  CampaignDeliveryDetail,
  CampaignDeliveryItem,
  CampaignDeliveryProblem,
  CampaignForumTag,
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
  /** Null out of a forum. */
  title: string | null;
  tags: CampaignForumTag[];
}

export async function readPost(
  db: Queryable,
  { id, kind }: CampaignDelivery,
): Promise<CampaignPost | undefined> {
  if (kind !== "social") return undefined;
  const { rows } = await db.query<PostRow>(
    `SELECT channel_id, network, channel_name, placement, language, text, title, tags
       FROM campaign_delivery_posts WHERE delivery_id = $1`,
    [id],
  );
  if (!rows[0]) return undefined;
  const { channel_id, network, channel_name, placement, language, text, title, tags } = rows[0];
  return {
    ...{ channel: { id: channel_id, network, name: channel_name }, placement, language, text },
    ...(title !== null && { thread: { title, tags } }),
  };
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

/** A channel to write a post for. `tags` is null out of a forum. */
interface Destination {
  channel: CampaignPost["channel"];
  tags: readonly CampaignForumTag[] | null;
}

async function channelUsedIn(campaignId: number, channelId: string): Promise<Destination | null> {
  const { rows } = await pool.query<Pick<PostRow, "network" | "channel_name" | "title" | "tags">>(
    `SELECT p.network, p.channel_name, p.title, p.tags FROM campaign_delivery_posts p
       JOIN campaign_deliveries d ON d.id = p.delivery_id
      WHERE d.event_key = current_edition() AND d.campaign_id = $1 AND p.channel_id = $2
      ORDER BY d.id DESC LIMIT 1`,
    [campaignId, channelId],
  );
  if (!rows[0]) return null;
  const { network, channel_name: name, title, tags } = rows[0];
  return { channel: { id: channelId, network, name }, tags: title === null ? null : tags };
}

async function channelAtProvider(actorId: number, channelId: string): Promise<Destination | null> {
  const found = await findCampaignChannel(actorId, channelId);
  if (!found) return null;
  const { id, network, name, forum } = found;
  return { channel: { id, network, name }, tags: forum?.tags ?? null };
}

type PostInput = NonNullable<UpdateDeliveryInput["post"]>;

/** Null when the channel does not have one of the tags, or is not a forum. */
function writtenFor(
  { channel, tags: known }: Destination,
  { placement, language, text, thread }: Omit<PostInput, "channelId">,
): CampaignPost | null {
  const post = { channel, placement, language, text };
  if (!known) return thread ? null : post;
  const { title, tagIds } = thread ?? { title: "", tagIds: [] };
  const tags = known.filter(({ id }) => tagIds.includes(id));
  return tags.length === tagIds.length ? { ...post, thread: { title, tags } } : null;
}

/**
 * Asks the provider only for a channel or a tag the delivery does not have yet, so never in a transaction.
 * One that another post of the campaign has can be written again without it: that is how a copy
 * keeps its text. If it is gone, `channel_missing` still stops the post.
 */
export async function postToSave(
  actorId: number,
  { kind, campaignId, post: saved }: CampaignDeliveryDetail,
  { channelId, ...content }: PostInput,
): Promise<CampaignPost> {
  if (kind !== "social") throw deliveryNotSocial();
  if (saved?.channel.id === channelId) {
    const tags = saved.thread?.tags ?? null;
    const same = writtenFor({ channel: saved.channel, tags }, content);
    if (same) return same;
  }
  const used = await channelUsedIn(campaignId, channelId);
  const listed = await channelAtProvider(actorId, channelId).catch((error) => {
    if (used) return null;
    throw error;
  });
  const destination = listed ?? used;
  if (!destination) {
    throw new BadRequestError("The channel is not connected at the social provider", {
      code: ERROR_REASONS.CAMPAIGN_CHANNEL_UNKNOWN,
    });
  }
  const post = writtenFor(destination, content);
  if (!post) {
    throw new BadRequestError("The channel is not a forum with those tags", {
      code: ERROR_REASONS.CAMPAIGN_FORUM_TAG_UNKNOWN,
    });
  }
  return post;
}

export async function savePost(
  client: PoolClient,
  deliveryId: number,
  { channel, placement, language, text, thread }: CampaignPost,
): Promise<void> {
  await client.query("DELETE FROM campaign_delivery_posts WHERE delivery_id = $1", [deliveryId]);
  await client.query(
    `INSERT INTO campaign_delivery_posts
       (delivery_id, channel_id, network, channel_name, placement, language, text, title, tags)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      ...[deliveryId, channel.id, channel.network, channel.name, placement, language, text],
      ...[thread?.title ?? null, JSON.stringify(thread?.tags ?? [])],
    ],
  );
}

function channelReason(
  { channel, thread }: CampaignPost,
  channels: ChannelsNow | null,
): CampaignDeliveryProblem["reason"] | null {
  const listed = channels?.get(channel.network);
  if (!listed) return null;
  const now = listed.find(({ id }) => id === channel.id);
  if (!now) return "channel_missing";
  if (now.status !== "connected") return "channel_disconnected";
  if (!thread) return null;
  const { tags = [], needsTag = false } = now.forum ?? {};
  if (!thread.tags.every((chosen) => tags.some(({ id }) => id === chosen.id))) {
    return "tag_unavailable";
  }
  return needsTag && thread.tags.length === 0 ? "tag_missing" : null;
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
  const { channel, placement, text, thread } = post;
  return [
    ...(reason ? [{ assetId: null, reason }] : []),
    ...campaignPostProblems({ network: channel.network, placement, text, files, thread }),
  ];
}
