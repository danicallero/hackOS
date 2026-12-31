"use client";

import type { CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { useRef } from "react";
import { apiErrorReason } from "@/lib/api-error-reason";
import { audienceFits, audienceWithout, peopleRefusedIn } from "@/lib/campaign-audience";
import {
  deliveriesApi,
  deliveryItems,
  type EmailDraftContent,
  emailChanges,
} from "@/lib/campaign-deliveries";
import { waitingSchedule } from "@/lib/campaign-schedule";
import { sendsApi } from "@/lib/campaign-sends";
import { nameFrom } from "@/lib/campaigns";
import { LANGS, useLocale } from "@/lib/i18n";
import { useDeliveryActions } from "./use-delivery-actions";
import type { EmailDraft } from "./use-email-draft";

/** The audience can stop being usable after it was saved, and the API then refuses the whole copy. */
const AUDIENCE_REFUSED: readonly (string | null)[] = [
  ERROR_REASONS.CAMPAIGN_AUDIENCE_GROUP_UNAVAILABLE,
  ERROR_REASONS.CAMPAIGN_AUDIENCE_APPLICATION_FORBIDDEN,
  ERROR_REASONS.CAMPAIGN_AUDIENCE_PEOPLE_FORBIDDEN,
  ERROR_REASONS.CAMPAIGN_AUDIENCE_EDITIONS_FORBIDDEN,
];

const firstSubject = ({ email }: EmailDraftContent) =>
  LANGS.map((language) => email[language]?.subject.trim()).find(Boolean);

export function useEmailActions(
  delivery: CampaignDeliveryDetail,
  draft: EmailDraft,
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
        ...nameFrom(delivery.name === t("campaignUntitledEmail"), firstSubject(sent)),
      });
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
      const target = copy.current;
      const fill = async (audience: EmailDraftContent["audience"]) => {
        const changes = emailChanges(
          { email: {}, files: content.files, audience: null },
          { ...content, audience },
        );
        return Object.keys(changes).length > 0
          ? deliveriesApi.save(target, target.revision, changes)
          : target;
      };
      const wanted = audienceFits(content.audience) ? content.audience : null;
      try {
        return { created: await fill(wanted) };
      } catch (error) {
        if (!wanted || !AUDIENCE_REFUSED.includes(apiErrorReason(error))) throw error;
        const gone = peopleRefusedIn(error);
        const left = gone.length > 0 ? audienceWithout(wanted, gone) : null;
        return {
          created: await fill(left),
          lost: left
            ? { message: "campaignEmailCreatedWithoutPeople", params: { count: gone.length } }
            : { message: "campaignEmailCreatedWithoutAudience" },
        };
      }
    },
  });
}
