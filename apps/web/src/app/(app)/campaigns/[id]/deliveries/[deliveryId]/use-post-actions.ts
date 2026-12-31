"use client";

import type { CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { useRef } from "react";
import { deliveriesApi } from "@/lib/campaign-deliveries";
import { postChanges, postItems, publicationsApi, waitingPublication } from "@/lib/campaign-posts";
import { nameFrom } from "@/lib/campaigns";
import { useLocale } from "@/lib/i18n";
import { useDeliveryActions } from "./use-delivery-actions";
import type { PostDraft } from "./use-post-draft";

export function usePostActions(
  delivery: CampaignDeliveryDetail,
  draft: PostDraft,
  onStale: () => void,
) {
  const { t } = useLocale();
  // A retry goes on with the copy that was already created.
  const copy = useRef<CampaignDeliveryDetail | null>(null);

  return useDeliveryActions(delivery, draft, onStale, {
    save: async (onto) => {
      const sent = draft.content;
      const saved = await deliveriesApi.save(delivery, onto.revision, {
        ...draft.changes(onto),
        ...nameFrom(delivery.name === t("campaignUntitledPost"), sent.post?.text),
      });
      draft.saved(saved, sent);
      return saved;
    },
    unschedule: async () => {
      const waiting = waitingPublication(delivery);
      if (!waiting) return delivery;
      return { ...delivery, publication: await publicationsApi.cancel(delivery, waiting) };
    },
    copy: async () => {
      const { content } = draft;
      const { campaignId, name } = delivery;
      copy.current ??= await deliveriesApi.create(campaignId, {
        kind: "social",
        name,
        items: postItems(content.files),
      });
      const { post } = postChanges({ post: null, files: content.files }, content);
      return {
        created: post
          ? await deliveriesApi.save(copy.current, copy.current.revision, { post })
          : copy.current,
      };
    },
  });
}
