"use client";

import type { CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { useRef } from "react";
import { audienceFits } from "@/lib/campaign-audience";
import { deliveriesApi, deliveryItems, emailChanges } from "@/lib/campaign-deliveries";
import { waitingSchedule } from "@/lib/campaign-schedule";
import { sendsApi } from "@/lib/campaign-sends";
import { useDeliveryActions } from "./use-delivery-actions";
import type { EmailDraft } from "./use-email-draft";

export function useEmailActions(
  delivery: CampaignDeliveryDetail,
  draft: EmailDraft,
  onStale: () => void,
) {
  // A retry goes on with the copy that was already created.
  const copy = useRef<CampaignDeliveryDetail | null>(null);

  return useDeliveryActions(delivery, draft, onStale, {
    save: async (basedOn) => {
      const sent = draft.content;
      const saved = await deliveriesApi.save(delivery, basedOn, draft.changes());
      draft.saved(saved, sent);
      return saved;
    },
    unschedule: async () => {
      const waiting = waitingSchedule(delivery);
      if (!waiting) return delivery;
      return { ...delivery, scheduledSend: await sendsApi.unschedule(delivery, waiting) };
    },
    copy: async () => {
      const { content } = draft;
      const { campaignId, name } = delivery;
      copy.current ??= await deliveriesApi.create(campaignId, {
        kind: "email",
        name,
        items: deliveryItems(content.files),
      });
      const changes = emailChanges(
        { email: {}, files: content.files, audience: null },
        audienceFits(content.audience) ? content : { ...content, audience: null },
      );
      return Object.keys(changes).length > 0
        ? await deliveriesApi.save(copy.current, copy.current.revision, changes)
        : copy.current;
    },
  });
}
