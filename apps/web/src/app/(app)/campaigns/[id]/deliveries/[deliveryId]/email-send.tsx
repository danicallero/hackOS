"use client";

import type { CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import { PaperPlaneTiltIcon } from "@phosphor-icons/react/dist/csr/PaperPlaneTilt";
import { ContextualError } from "@/components/common/contextual-error";
import { PageSection } from "@/components/common/page-section";
import { Button } from "@/components/ui/button";
import { apiReasonText } from "@/lib/api-error-text";
import { deliveryProblemText } from "@/lib/campaign-delivery-copy";
import { failedSchedule } from "@/lib/campaign-schedule";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import type { SendMoment } from "./send-review";

/** Only for an approved email: nothing leaves without somebody seeing who gets it (H52). */
export function EmailSend({
  delivery,
  onReview,
}: {
  delivery: CampaignDeliveryDetail;
  onReview: (moment: SendMoment) => void;
}) {
  const { t, language } = useLocale();
  const { problems } = delivery;
  const failure = failedSchedule(delivery);
  return (
    <PageSection prominent title={t("campaignSend")}>
      <div className="space-y-4">
        {failure && (
          <ContextualError
            title={t("campaignScheduleFailed", {
              date: formatEventDate(failure.schedule.at, language, "dateTime"),
            })}
            message={apiReasonText(failure.error, t) ?? t("campaignScheduleFailedHint")}
          />
        )}
        {problems.length > 0 ? (
          <ContextualError
            title={t("campaignSendBlocked")}
            message={
              <ul className="space-y-1">
                {problems.map((problem) => (
                  <li key={`${problem.reason}-${problem.language}-${problem.assetId}`}>
                    {deliveryProblemText(problem, t)}
                  </li>
                ))}
              </ul>
            }
          />
        ) : (
          <p className="text-sm text-muted-foreground text-pretty">{t("campaignSendHint")}</p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={problems.length > 0} onClick={() => onReview("now")}>
            <PaperPlaneTiltIcon aria-hidden="true" />
            {t("campaignSendReview")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={problems.length > 0}
            onClick={() => onReview("later")}
          >
            <ClockIcon aria-hidden="true" />
            {t("campaignSchedule")}
          </Button>
        </div>
      </div>
    </PageSection>
  );
}
