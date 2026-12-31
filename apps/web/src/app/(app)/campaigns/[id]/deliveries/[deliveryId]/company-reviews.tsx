"use client";

import type { CampaignCompanyReview, CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { useId, useState } from "react";
import { CampaignStateBadge } from "@/components/campaigns/state-badge";
import { ContextualError } from "@/components/common/contextual-error";
import { EntityCombobox } from "@/components/common/entity-combobox";
import { PageSection, RowList } from "@/components/common/page-section";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorReason } from "@/lib/api-error-reason";
import { apiErrorText } from "@/lib/api-error-text";
import { deliveriesApi, storeDelivery } from "@/lib/campaign-deliveries";
import { authorName, CAMPAIGN_COMPANIES_KEY, fetchCampaignCompanies } from "@/lib/campaign-pieces";
import { COMPANY_REVIEW_STATUS } from "@/lib/company-posts";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { CHANGED_ELSEWHERE } from "./use-delivery-actions";

/** #2207: the companies that have to approve the post before it goes out. */
export function CompanyReviews({
  delivery,
  canAsk,
  unsaved,
  onStale,
}: {
  delivery: CampaignDeliveryDetail;
  canAsk: boolean;
  /** The company would see what is saved, not what is on screen. */
  unsaved: boolean;
  onStale: () => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const reviews = delivery.companyReviews ?? [];
  const companies = useServerResource(CAMPAIGN_COMPANIES_KEY, fetchCampaignCompanies, {
    enabled: canAsk,
  });
  const [chosen, setChosen] = useState("");
  const [pending, setPending] = useState<number | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const others = (companies.data?.items ?? []).filter(
    ({ enterpriseId }) => !reviews.some((review) => review.enterpriseId === enterpriseId),
  );
  const canAdd = canAsk && others.length > 0;
  if (reviews.length === 0 && !canAdd) return null;

  async function change(enterpriseId: number, task: () => Promise<CampaignDeliveryDetail>) {
    setPending(enterpriseId);
    setFailure(null);
    try {
      storeDelivery(await task());
      setChosen("");
    } catch (error) {
      if (CHANGED_ELSEWHERE.includes(apiErrorReason(error))) onStale();
      setFailure(error);
    } finally {
      setPending(null);
    }
  }

  return (
    <PageSection prominent title={t("companyReviewTitle")}>
      <div className="space-y-4">
        {reviews.length > 0 && (
          <RowList>
            {reviews.map((review) => (
              <ReviewRow
                key={review.enterpriseId}
                review={review}
                pending={pending === review.enterpriseId}
                onRemove={
                  canAsk
                    ? () =>
                        void change(review.enterpriseId, () =>
                          deliveriesApi.stopAskingCompany(delivery, review.enterpriseId),
                        )
                    : undefined
                }
              />
            ))}
          </RowList>
        )}
        {failure !== null && (
          <ContextualError message={apiErrorText(failure, t, t("couldNotChangeCompanyReview"))} />
        )}
        {canAdd && (
          <div className="grid gap-2">
            <Label id={`${id}-label`} htmlFor={id}>
              {t("enterpriseLabel")}
            </Label>
            <div className="flex flex-wrap items-center gap-2">
              <EntityCombobox
                id={id}
                aria-labelledby={`${id}-label`}
                className="min-w-0 flex-1 basis-56"
                options={others}
                value={chosen}
                onChange={setChosen}
                getId={({ enterpriseId }) => enterpriseId}
                getLabel={({ name, isPublic }) =>
                  isPublic ? name : t("campaignCompanyHiddenName", { name })
                }
              />
              <Button
                type="button"
                variant="outline"
                disabled={!chosen || unsaved}
                loading={pending !== null && pending === Number(chosen)}
                onClick={() =>
                  void change(Number(chosen), () =>
                    deliveriesApi.askCompany(delivery, Number(chosen)),
                  )
                }
              >
                {t("companyReviewAsk")}
              </Button>
            </div>
            {chosen && unsaved && (
              <p className="text-sm text-muted-foreground">{t("companyReviewSaveFirst")}</p>
            )}
          </div>
        )}
      </div>
    </PageSection>
  );
}

function ReviewRow({
  review: { name, status, comment, decidedAt, decidedBy },
  pending,
  onRemove,
}: {
  review: CampaignCompanyReview;
  pending: boolean;
  onRemove?: () => void;
}) {
  const { t, language } = useLocale();
  return (
    <div className="flex items-center gap-3 px-1 py-2.5">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="type-subheading wrap-anywhere">{name}</span>
          <CampaignStateBadge state={COMPANY_REVIEW_STATUS[status]} />
        </p>
        {comment && <p className="text-sm whitespace-pre-wrap wrap-anywhere">{comment}</p>}
        {decidedAt && (
          <p className="type-meta">
            {t("campaignSendStartedBy", {
              name: authorName(decidedBy, t),
              date: formatEventDate(decidedAt, language, "dateTime"),
            })}
          </p>
        )}
      </div>
      {onRemove && (
        <Button type="button" variant="ghost" loading={pending} onClick={onRemove}>
          {t("remove")} <span className="sr-only">{name}</span>
        </Button>
      )}
    </div>
  );
}
