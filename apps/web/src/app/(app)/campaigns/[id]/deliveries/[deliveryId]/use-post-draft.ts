"use client";

import { isAccountMention } from "@hackos/shared/campaign-mentions";
import {
  type CampaignAsset,
  type CampaignChannel,
  type CampaignDeliveryDetail,
  type CampaignPost,
  type CampaignThread,
  canNotify,
} from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import {
  type PostDraftContent,
  placementsOf,
  postChanges,
  postContentOf,
  postFits,
  rebasePost,
  samePostDraft,
} from "@/lib/campaign-posts";
import { type DraftRules, useRevisionDraft } from "./use-revision-draft";

const RULES: DraftRules<PostDraftContent> = {
  contentOf: postContentOf,
  same: samePostDraft,
  rebase: rebasePost,
};

export function usePostDraft(latest: CampaignDeliveryDetail) {
  const { change, over, ...draft } = useRevisionDraft(latest, RULES);
  // A correction is not another revision, so the draft would keep the text from before.
  const isCorrected = !draft.dirty && Boolean(latest.publication?.correction);
  const content = isCorrected ? postContentOf(latest) : draft.content;

  return {
    ...draft,
    content,
    /** Whether the API would store it. */
    fits: postFits(content),
    changes: (onto: CampaignDeliveryDetail) => postChanges(postContentOf(onto), over(onto)),
    /**
     * Keeps the text and the title, which are what takes the longest to write, and who is notified,
     * except the ones that the channel cannot notify.
     */
    postOn: (
      {
        id,
        network,
        name,
        forum,
        ...reach
      }: CampaignPost["channel"] & Pick<CampaignChannel, "forum" | "roles" | "canNotifyAll">,
      language: Language,
    ) =>
      change(({ post }) => {
        const placements = placementsOf(network);
        const [first = "feed"] = placements;
        const placement = post && placements.includes(post.placement) ? post.placement : first;
        const thread = forum && { title: post?.thread?.title ?? "", tags: [] };
        const channel = { id, network, name };
        const mentions = post?.mentions?.filter((mention) =>
          isAccountMention(mention)
            ? network === "linkedin"
            : network === "discord" && canNotify(reach, mention),
        );
        return { post: { language, text: "", ...post, channel, placement, thread, mentions } };
      }),
    writeThread: (part: Partial<CampaignThread>) =>
      change(({ post }) => ({
        post: post && { ...post, thread: { title: "", tags: [], ...post.thread, ...part } },
      })),
    write: (part: Partial<Omit<CampaignPost, "channel">>) =>
      change(({ post }) => ({ post: post && { ...post, ...part } })),
    attach: (asset: CampaignAsset) =>
      change(({ files }) => ({ files: [...files, { asset, altText: "" }] })),
    detach: (assetId: number) =>
      change(({ files }) => ({ files: files.filter(({ asset }) => asset.id !== assetId) })),
    describe: (assetId: number, altText: string) =>
      change(({ files }) => ({
        files: files.map((file) => (file.asset.id === assetId ? { ...file, altText } : file)),
      })),
    move: (index: number, by: -1 | 1) =>
      change(({ files }) => {
        const moved = files.filter((_, position) => position !== index);
        moved.splice(index + by, 0, ...files.slice(index, index + 1));
        return { files: moved };
      }),
  };
}

export type PostDraft = ReturnType<typeof usePostDraft>;
