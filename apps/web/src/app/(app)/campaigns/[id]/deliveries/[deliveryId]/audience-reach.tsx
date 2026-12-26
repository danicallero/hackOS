"use client";

import {
  CAMPAIGN_AUDIENCE_LEFT_OUT_REASONS,
  type CampaignAudience,
} from "@hackos/shared/campaign-audience";
import { ContextualError } from "@/components/common/contextual-error";
import { FigureList } from "@/components/common/figure-list";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { audienceApi, audienceCountKey, chosenByHand } from "@/lib/campaign-audience";
import { leftOutText, rangeText } from "@/lib/campaign-audience-copy";
import { useLocale } from "@/lib/i18n";

/** The API counts 30 times a minute for one person. */
export const COUNT_PAUSE_MS = 2_000;

/** H54: about how many people an audience reaches; the exact number is for whoever can send. */
export function AudienceReach({
  campaignId,
  audience,
}: {
  campaignId: number;
  audience: CampaignAudience;
}) {
  const { t } = useLocale();
  const wanted = JSON.stringify(audience);
  const asked = useDebouncedValue(wanted, COUNT_PAUSE_MS);
  const count = useServerResource(audienceCountKey(campaignId, asked), (signal) =>
    audienceApi.count(campaignId, JSON.parse(asked) as CampaignAudience, signal),
  );
  if (count.error) {
    return (
      <ContextualError
        message={apiErrorText(count.error, t, t("couldNotCountCampaignAudience"))}
        error={count.error}
        onRetry={() => void count.reload()}
        retrying={count.loading}
      />
    );
  }
  const current = asked === wanted ? count.data : null;
  if (!current) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {t("campaignAudienceCounting")}
      </p>
    );
  }
  const { recipients, leftOut, smallGroups } = current;
  const byHand = chosenByHand([...audience.include, ...audience.exclude]);
  const reasons = CAMPAIGN_AUDIENCE_LEFT_OUT_REASONS.filter((reason) => leftOut[reason].from > 0);
  return (
    <div className="space-y-2">
      <p role="status" className="type-row-title">
        {recipients.from > 0
          ? t("campaignAudienceReach", { from: recipients.from, to: recipients.to })
          : t("campaignAudienceReachFew", { max: recipients.to + 1 })}
      </p>
      {smallGroups > 0 && (
        <p className="type-meta text-pretty">
          {t("campaignAudienceReachUncounted", {
            parts: t("campaignAudienceSmallGroups", { count: smallGroups }),
          })}
        </p>
      )}
      {byHand > 0 && (
        <p className="type-meta text-pretty">
          {t("campaignAudiencePeopleApart", { count: byHand })}
        </p>
      )}
      {reasons.length > 0 && (
        <div className="max-w-md">
          <p className="type-meta">{t("campaignLeftOut")}</p>
          <FigureList
            size="sm"
            items={reasons.map((reason) => ({
              id: reason,
              label: leftOutText(reason, t),
              value: rangeText(leftOut[reason], t),
            }))}
          />
        </div>
      )}
    </div>
  );
}
