"use client";

import type { CampaignAsset, CampaignDeliveryDetail, CampaignPost } from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import {
  type PostDraftContent,
  placementsOf,
  postChanges,
  postContentOf,
  postFits,
  sameFiles,
  samePost,
  samePostDraft,
} from "@/lib/campaign-posts";
import { type DraftRules, useRevisionDraft } from "./use-revision-draft";

const RULES: DraftRules<PostDraftContent> = {
  contentOf: postContentOf,
  same: samePostDraft,
  afterSave: (now, sent, saved) => ({
    post: samePost(now.post, sent.post) ? saved.post : now.post,
    files: sameFiles(now.files, sent.files) ? saved.files : now.files,
  }),
};

export function usePostDraft(latest: CampaignDeliveryDetail) {
  const { change, ...draft } = useRevisionDraft(latest, RULES);
  const { content, base } = draft;

  return {
    ...draft,
    /** Whether the API would store it. */
    fits: postFits(content),
    changes: () => postChanges(postContentOf(base), content),
    /** Keeps the text: it is what takes the longest to write. */
    postOn: (channel: CampaignPost["channel"], language: Language) =>
      change(({ post }) => {
        const placements = placementsOf(channel.network);
        const [first = "feed"] = placements;
        const placement = post && placements.includes(post.placement) ? post.placement : first;
        return { post: { language, text: "", ...post, channel, placement } };
      }),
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
