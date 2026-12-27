"use client";

import { CAMPAIGN_MENTIONS_OF_ALL, type CampaignMention } from "@hackos/shared/campaigns";
import { Alert } from "@/components/ui/alert";
import { useLocale } from "@/lib/i18n";

/** The widest one of `@everyone` and `@here` that the post notifies. */
export const mentionOfAll = (mentions: readonly CampaignMention[] = []) =>
  CAMPAIGN_MENTIONS_OF_ALL.find((all) =>
    mentions.some(({ kind, id }) => kind === "all" && id === all),
  );

export function OnlyUrgent({ mentions }: { mentions?: readonly CampaignMention[] }) {
  const { t } = useLocale();
  const all = mentionOfAll(mentions);
  return all ? <Alert variant="warning">{t(`campaignPostOnlyUrgent_${all}`)}</Alert> : null;
}
