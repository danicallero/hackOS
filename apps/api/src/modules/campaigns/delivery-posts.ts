import { isAccountMention, mentionsWrittenIn } from "@hackos/shared/campaign-mentions";
import { campaignPostProblems } from "@hackos/shared/campaign-networks";
import {
  CAMPAIGN_MENTIONS_OF_ALL,
  type CampaignDelivery,
  type CampaignDeliveryDetail,
  type CampaignDeliveryItem,
  type CampaignDeliveryProblem,
  type CampaignForumTag,
  type CampaignMention,
  type CampaignPost,
  canNotify,
} from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { PoolClient } from "pg";
import { pool, type Queryable } from "../../db/pool.js";
import { BadRequestError } from "../../runtime/errors.js";
import type { DeliveryParams, UpdateDeliveryInput } from "./schemas.js";
import { assertCanPublishOn, type ChannelsNow, findCampaignChannel } from "./social/channels.js";
import { findDiscordPerson } from "./social/discord-people.js";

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
  mentions: CampaignMention[];
}

export async function readPost(
  db: Queryable,
  { id, kind }: CampaignDelivery,
): Promise<CampaignPost | undefined> {
  if (kind !== "social") return undefined;
  const { rows } = await db.query<PostRow>(
    `SELECT channel_id, network, channel_name, placement, language, text, title, tags,
            mentions
       FROM campaign_delivery_posts WHERE delivery_id = $1`,
    [id],
  );
  if (!rows[0]) return undefined;
  const { channel_id, network, channel_name, placement, language, text } = rows[0];
  const { title, tags, mentions } = rows[0];
  return {
    ...{ channel: { id: channel_id, network, name: channel_name }, placement, language, text },
    ...(title !== null && { thread: { title, tags } }),
    ...(mentions.length > 0 && { mentions }),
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
  /** Who is known to be there. Any other person has to be asked for. */
  mentions: readonly CampaignMention[];
}

async function channelUsedIn(campaignId: number, channelId: string): Promise<Destination | null> {
  const { rows } = await pool.query<
    Pick<PostRow, "network" | "channel_name" | "title" | "tags" | "mentions">
  >(
    `SELECT p.network, p.channel_name, p.title, p.tags, p.mentions FROM campaign_delivery_posts p
       JOIN campaign_deliveries d ON d.id = p.delivery_id
      WHERE d.event_key = current_edition() AND d.campaign_id = $1 AND p.channel_id = $2
      ORDER BY d.id DESC LIMIT 1`,
    [campaignId, channelId],
  );
  if (!rows[0]) return null;
  const { network, channel_name: name, title, tags, mentions } = rows[0];
  const channel = { id: channelId, network, name };
  return { channel, tags: title === null ? null : tags, mentions };
}

async function channelAtProvider(actorId: number, channelId: string): Promise<Destination | null> {
  const found = await findCampaignChannel(actorId, channelId);
  if (!found) return null;
  const { id, network, name, forum, roles = [] } = found;
  const mentions = [
    ...CAMPAIGN_MENTIONS_OF_ALL.map((all) => ({ kind: "all" as const, id: all, name: all })),
    ...roles.map((role) => ({ kind: "role" as const, ...role })),
  ].filter((mention) => canNotify(found, mention));
  return { channel: { id, network, name }, tags: forum?.tags ?? null, mentions };
}

type PostInput = NonNullable<UpdateDeliveryInput["post"]>;

/** Null when the channel does not have one of the tags, or is not a forum. */
function writtenFor(
  { channel, tags: known }: Destination,
  { placement, language, text, thread }: Omit<PostInput, "channelId" | "mentions">,
): CampaignPost | null {
  const post = { channel, placement, language, text };
  if (!known) return thread ? null : post;
  const { title, tagIds } = thread ?? { title: "", tagIds: [] };
  const tags = known.filter(({ id }) => tagIds.includes(id));
  return tags.length === tagIds.length ? { ...post, thread: { title, tags } } : null;
}

type Mentioned = PostInput["mentions"][number];

const isSame = (left: Pick<CampaignMention, "kind" | "id">, right: typeof left) =>
  left.kind === right.kind && left.id === right.id;

/** Null when one of them is not known. */
function namesOf(
  known: readonly CampaignMention[],
  wanted: readonly Mentioned[],
): CampaignMention[] | null {
  const named = wanted.flatMap((one) => known.find((mention) => isSame(mention, one)) ?? []);
  return named.length === wanted.length ? named : null;
}

/** The people nobody has named yet, by the name they have in the server now. */
async function peopleAmong(
  { mentions: known }: Destination,
  wanted: readonly Mentioned[],
): Promise<CampaignMention[]> {
  const unknown = wanted.filter(
    (one) => one.kind === "person" && !known.some((mention) => isSame(mention, one)),
  );
  const found = await Promise.all(unknown.map(({ id }) => findDiscordPerson(id)));
  return found.flatMap((person) =>
    person ? [{ kind: "person" as const, id: person.id, name: person.name }] : [],
  );
}

/** Whoever is in the server can be notified in any of its channels. */
const isPerson = ({ kind }: CampaignMention) => kind === "person";

const withMentions = (post: CampaignPost, mentions: CampaignMention[]): CampaignPost =>
  mentions.length > 0 ? { ...post, mentions } : post;

/** Who a post there can name: nobody by id on Instagram and X, where the handle is enough. */
async function knownMentions(
  destination: Destination,
  saved: CampaignPost | undefined,
  wanted: readonly Mentioned[],
  accounts: readonly CampaignMention[],
): Promise<readonly CampaignMention[]> {
  const { network } = destination.channel;
  if (network === "linkedin") return accounts;
  if (network !== "discord") return [];
  const known = [...destination.mentions, ...(saved?.mentions ?? []).filter(isPerson)];
  return [...known, ...(await peopleAmong({ ...destination, mentions: known }, wanted))];
}

/**
 * Asks the provider only for a channel, a tag or somebody to notify the delivery does not have yet, so never in a transaction.
 * One that another post of the campaign has can be written again without it: that is how a copy
 * keeps its text. If it is gone, `channel_missing` still stops the post.
 */
export async function postToSave(
  actorId: number,
  { kind, campaignId, post: saved }: CampaignDeliveryDetail,
  { channelId, mentions, ...content }: PostInput,
): Promise<CampaignPost> {
  if (kind !== "social") throw deliveryNotSocial();
  const accounts = mentionsWrittenIn(content.text, mentions.filter(isAccountMention));
  const wanted: Mentioned[] = [
    ...mentions.filter((mention) => !isAccountMention(mention)),
    ...accounts,
  ];
  if (saved?.channel.id === channelId) {
    const tags = saved.thread?.tags ?? null;
    const isOnLinkedin = saved.channel.network === "linkedin";
    const known = isOnLinkedin ? accounts : (saved.mentions ?? []);
    const same = writtenFor({ channel: saved.channel, tags, mentions: known }, content);
    const named = namesOf(known, wanted);
    if (same && named) return withMentions(same, named);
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
  const named = namesOf(await knownMentions(destination, saved, wanted, accounts), wanted);
  if (!named) {
    throw new BadRequestError("The channel cannot notify one of those roles or people", {
      code: ERROR_REASONS.CAMPAIGN_MENTION_UNKNOWN,
    });
  }
  return withMentions(post, named);
}

export async function savePost(
  client: PoolClient,
  deliveryId: number,
  { channel, placement, language, text, thread, mentions = [] }: CampaignPost,
): Promise<void> {
  await client.query("DELETE FROM campaign_delivery_posts WHERE delivery_id = $1", [deliveryId]);
  await client.query(
    `INSERT INTO campaign_delivery_posts
       (delivery_id, channel_id, network, channel_name, placement, language, text, title, tags,
        mentions)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      ...[deliveryId, channel.id, channel.network, channel.name, placement, language, text],
      ...[thread?.title ?? null, JSON.stringify(thread?.tags ?? []), JSON.stringify(mentions)],
    ],
  );
}

function channelReason(
  { channel, thread, mentions = [] }: CampaignPost,
  channels: ChannelsNow | null,
): CampaignDeliveryProblem["reason"] | null {
  const listed = channels?.get(channel.network);
  if (!listed) return null;
  const now = listed.find(({ id }) => id === channel.id);
  if (!now) return "channel_missing";
  if (now.status !== "connected") return "channel_disconnected";
  const notified = mentions.filter((mention) => !isAccountMention(mention));
  if (!notified.every((mention) => canNotify(now, mention))) return "mention_unavailable";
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
  const { channel, placement, text, thread, mentions } = post;
  return [
    ...(reason ? [{ assetId: null, reason }] : []),
    ...campaignPostProblems({ network: channel.network, placement, text, files, thread, mentions }),
  ];
}
