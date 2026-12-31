import { isAccountMention, mentionsWrittenIn } from "@hackos/shared/campaign-mentions";
import {
  CAMPAIGN_ALT_TEXT_MAX_LENGTH,
  CAMPAIGN_NETWORK_RULES,
  CAMPAIGN_POST_TEXT_MAX_LENGTH,
  campaignPostProblems,
} from "@hackos/shared/campaign-networks";
import type { CampaignFormatId, CampaignRenderOutput } from "@hackos/shared/campaign-render";
import {
  CAMPAIGN_MAX_MENTIONS,
  CAMPAIGN_PLACEMENTS,
  CAMPAIGN_THREAD_TITLE_MAX_LENGTH,
  type CampaignAsset,
  type CampaignChannelList,
  type CampaignDelivery,
  type CampaignDeliveryDetail,
  type CampaignDeliveryProblem,
  type CampaignMention,
  type CampaignNetwork,
  type CampaignPlacement,
  type CampaignPost,
  type CampaignPublication,
  type CampaignPublicationRisk,
  type CampaignSchedule,
  type DiscordPerson,
  withCorrection,
} from "@hackos/shared/campaigns";
import { api } from "@/lib/api";
import { deliveryPath, type PostChanges } from "@/lib/campaign-deliveries";
import type { ServerStateKey } from "@/lib/server-state";

export interface PostFile {
  asset: CampaignAsset;
  altText: string;
}

/** What a person decides. The post is null until it has a channel. */
export interface PostDraftContent {
  post: CampaignPost | null;
  files: PostFile[];
}

export const postContentOf = ({ post, items, publication }: CampaignDeliveryDetail) =>
  ({
    post: post ? withCorrection(post, publication?.correction) : null,
    files: items.map(({ asset, altText = "" }) => ({ asset, altText })),
  }) satisfies PostDraftContent;

export const postItems = (files: readonly PostFile[]) =>
  files.map(({ asset, altText }) => ({
    assetId: asset.id,
    ...(altText.trim() && { altText: altText.trim() }),
  }));

const tagIdsOf = (post: CampaignPost | null | undefined) =>
  post?.thread?.tags.map(({ id }) => id) ?? [];

const mentionedIn = (post: CampaignPost | null | undefined) =>
  mentionsWrittenIn(post?.text ?? "", post?.mentions).map((mention) => {
    const { kind, id, name } = mention;
    return isAccountMention(mention) ? { kind, id, name } : { kind, id };
  });

const postInput = (post: CampaignPost | null): PostChanges["post"] =>
  post
    ? {
        channelId: post.channel.id,
        placement: post.placement,
        language: post.language,
        text: post.text,
        ...(post.thread && {
          thread: { title: post.thread.title, tagIds: tagIdsOf(post) },
        }),
        ...(mentionedIn(post).length > 0 && { mentions: mentionedIn(post) }),
      }
    : undefined;

export const samePost = (left: CampaignPost | null, right: CampaignPost | null): boolean =>
  JSON.stringify(postInput(left)) === JSON.stringify(postInput(right));

export const sameFiles = (left: readonly PostFile[], right: readonly PostFile[]): boolean =>
  JSON.stringify(postItems(left)) === JSON.stringify(postItems(right));

export const samePostDraft = (left: PostDraftContent, right: PostDraftContent): boolean =>
  samePost(left.post, right.post) && sameFiles(left.files, right.files);

/** What the person changed since `from`, on top of `latest`: the part they left alone is theirs. */
export const rebasePost = (
  from: PostDraftContent,
  to: PostDraftContent,
  latest: PostDraftContent,
): PostDraftContent => ({
  post: (samePost(from.post, to.post) ? latest : to).post,
  files: (sameFiles(from.files, to.files) ? latest : to).files,
});

export function postChanges(from: PostDraftContent, to: PostDraftContent): PostChanges {
  return {
    ...(!sameFiles(from.files, to.files) && { items: postItems(to.files) }),
    ...(!samePost(from.post, to.post) && { post: postInput(to.post) }),
  };
}

/** Whether the API would store it, even if the network would not take it. */
export const postFits = ({ post, files }: PostDraftContent): boolean =>
  (post?.text.length ?? 0) <= CAMPAIGN_POST_TEXT_MAX_LENGTH &&
  mentionedIn(post).length <= CAMPAIGN_MAX_MENTIONS &&
  (post?.thread?.title.length ?? 0) <= CAMPAIGN_THREAD_TITLE_MAX_LENGTH &&
  files.every(({ altText }) => altText.trim().length <= CAMPAIGN_ALT_TEXT_MAX_LENGTH);

export const placementsOf = (network: CampaignNetwork): CampaignPlacement[] =>
  CAMPAIGN_PLACEMENTS.filter((placement) => CAMPAIGN_NETWORK_RULES[network][placement]);

export const placementRule = ({ channel, placement }: CampaignPost) =>
  CAMPAIGN_NETWORK_RULES[channel.network][placement];

const FEED_FORMAT: Record<CampaignNetwork, CampaignFormatId> = {
  instagram: "instagram-post",
  linkedin: "link-preview",
  x: "x-landscape",
  discord: "x-landscape",
};

/** The file a design has to become for this post. */
export function postFileShape(post: CampaignPost | null | undefined): {
  format: CampaignFormatId;
  output: CampaignRenderOutput;
} {
  if (!post) return { format: "square", output: "png" };
  const { placement, channel } = post;
  if (placement === "feed") return { format: FEED_FORMAT[channel.network], output: "png" };
  return { format: "story", output: placement === "reel" ? "mp4" : "png" };
}

type Reason = CampaignDeliveryProblem["reason"];

/** What only the API knows. The rest is worked out here while the person writes. */
const ABOUT_CHANNEL: readonly Reason[] = ["channel_missing", "channel_disconnected"];
const ABOUT_TAGS: readonly Reason[] = ["tag_missing", "tag_unavailable"];
const ABOUT_FILE: readonly Reason[] = [
  "file_archived",
  "piece_archived",
  "source_unknown",
  "name_not_public",
  "result_not_public",
  "company_not_public",
  "may_carry_location",
];

/** What stops the post as it is on screen. */
export function postDraftProblems(
  { post: saved, problems }: CampaignDeliveryDetail,
  { post, files }: PostDraftContent,
): CampaignDeliveryProblem[] {
  const isSameChannel = saved?.channel.id === post?.channel.id;
  const hasSameTags = isSameChannel && tagIdsOf(saved).join() === tagIdsOf(post).join();
  const hasSameMentions = JSON.stringify(mentionedIn(saved)) === JSON.stringify(mentionedIn(post));
  const known = problems.filter(({ reason, assetId }) => {
    if (ABOUT_CHANNEL.includes(reason)) return isSameChannel;
    if (ABOUT_TAGS.includes(reason)) return hasSameTags;
    if (reason === "company_review_pending") return true;
    if (reason === "mention_unavailable") return isSameChannel && hasSameMentions;
    return ABOUT_FILE.includes(reason) && files.some(({ asset }) => asset.id === assetId);
  });
  if (!post) return [{ assetId: null, reason: "channel_not_chosen" }, ...known];
  const { channel, placement, text, thread, mentions } = post;
  return [
    ...known,
    ...campaignPostProblems({
      network: channel.network,
      ...{ placement, mentions },
      text: text.trim(),
      thread: thread && { ...thread, title: thread.title.trim() },
      files: files.map(({ asset, altText }) => ({ ...asset, altText: altText.trim() })),
    }),
  ];
}

export const channelsKey: ServerStateKey = ["campaigns", "channels"];

/** The one that has not left yet, which is what stops the post from changing. */
export const waitingPublication = ({
  publication,
}: CampaignDeliveryDetail): CampaignPublication | null =>
  publication?.status === "scheduled" ? publication : null;

/** Nothing of the delivery is out, or on its way. */
export const isUnpublished = ({ publication }: Pick<CampaignDelivery, "publication">): boolean =>
  !publication || publication.status === "failed" || publication.status === "canceled";

const publicationsPath = (delivery: CampaignDelivery) => `${deliveryPath(delivery)}/publications`;
const publicationPath = (delivery: CampaignDelivery, { id }: CampaignPublication) =>
  `${publicationsPath(delivery)}/${id}`;

/** What somebody saw when they looked at the network. */
export type PublicationOutcome =
  | { outcome: "published"; url?: string }
  | { outcome: "not_published"; acceptedRisk?: CampaignPublicationRisk };

export const publicationsApi = {
  channels: (signal?: AbortSignal) =>
    api.get<CampaignChannelList>("/api/campaigns/channels", { signal }),
  accounts: (channelId: string, q: string, signal?: AbortSignal) =>
    api.get<{ items: CampaignMention[] }>("/api/campaigns/accounts", {
      signal,
      query: { channelId, q },
    }),
  discordPeople: (q: string, signal?: AbortSignal) =>
    api.get<{ items: DiscordPerson[] }>("/api/campaigns/discord/people", { signal, query: { q } }),
  /** At once without a time. Moves the one that waits, if there is one. */
  publish: (delivery: CampaignDeliveryDetail, schedule: CampaignSchedule | null) => {
    const waiting = waitingPublication(delivery);
    return waiting
      ? api.post<CampaignPublication>(`${publicationPath(delivery, waiting)}/reschedule`, {
          schedule,
        })
      : api.post<CampaignPublication>(publicationsPath(delivery), {
          revision: delivery.revision,
          schedule,
        });
  },
  cancel: (delivery: CampaignDelivery, publication: CampaignPublication) =>
    api.post<CampaignPublication>(`${publicationPath(delivery, publication)}/cancel`),
  resolve: (
    delivery: CampaignDelivery,
    publication: CampaignPublication,
    outcome: PublicationOutcome,
  ) => api.post<CampaignPublication>(`${publicationPath(delivery, publication)}/resolve`, outcome),
  correct: (
    delivery: CampaignDelivery,
    publication: CampaignPublication,
    changed: { text: string; title?: string },
  ) =>
    api.post<CampaignPublication>(`${publicationPath(delivery, publication)}/correct`, {
      ...changed,
      basedOn: publication.correction?.id ?? null,
    }),
};
