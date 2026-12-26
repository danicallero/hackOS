"use client";

import type { CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { PaperPlaneTiltIcon } from "@phosphor-icons/react/dist/csr/PaperPlaneTilt";
import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { PageSection } from "@/components/common/page-section";
import { Button } from "@/components/ui/button";
import { deliveryProblemText } from "@/lib/campaign-delivery-copy";
import { recipientsKey } from "@/lib/campaign-sends";
import { useLocale } from "@/lib/i18n";
import { expireServerStatePrefix } from "@/lib/server-state";
import { SendReview } from "./send-review";

/** Only for an approved email: nothing leaves without somebody seeing who gets it (H52). */
export function EmailSend({
  delivery,
  onStale,
}: {
  delivery: CampaignDeliveryDetail;
  onStale: () => void;
}) {
  const { t } = useLocale();
  const [reviewing, setReviewing] = useState(false);
  const { problems } = delivery;
  return (
    <PageSection prominent title={t("campaignSend")}>
      <div className="space-y-4">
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
        <Button
          type="button"
          disabled={problems.length > 0}
          onClick={() => {
            expireServerStatePrefix(recipientsKey(delivery.id));
            setReviewing(true);
          }}
        >
          <PaperPlaneTiltIcon aria-hidden="true" />
          {t("campaignSendReview")}
        </Button>
      </div>
      {reviewing && (
        <SendReview delivery={delivery} onClose={() => setReviewing(false)} onStale={onStale} />
      )}
    </PageSection>
  );
}
