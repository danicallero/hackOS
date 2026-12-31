"use client";

import type { CampaignDeliveryDetail, CampaignPublication } from "@hackos/shared/campaigns";
import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import { PaperPlaneTiltIcon } from "@phosphor-icons/react/dist/csr/PaperPlaneTilt";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { CampaignStateBadge } from "@/components/campaigns/state-badge";
import { ContextualError } from "@/components/common/contextual-error";
import { PageSection } from "@/components/common/page-section";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { LinkButton } from "@/components/ui/link-button";
import { apiReasonText } from "@/lib/api-error-text";
import { deliveryProblemText, NETWORK, publicationState } from "@/lib/campaign-delivery-copy";
import { authorName } from "@/lib/campaign-pieces";
import { waitingPublication } from "@/lib/campaign-posts";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import type { SendMoment } from "./send-review";
import type { DeliveryActions } from "./use-delivery-actions";

/** Where the last attempt is, and the way to start one for an approved post. */
export function PostPublishing({
  delivery,
  canPublish,
  canHoldBack,
  canResolve,
  canCorrect,
  onReview,
  onResolve,
  onCorrect,
  actions,
}: {
  delivery: CampaignDeliveryDetail;
  canPublish: boolean;
  /** It is to go out at once and still has not. */
  canHoldBack: boolean;
  canResolve: boolean;
  canCorrect: boolean;
  onReview: (moment: SendMoment) => void;
  onResolve: (outcome: "published" | "not_published") => void;
  onCorrect: () => void;
  actions: DeliveryActions;
}) {
  const { t } = useLocale();
  const { problems } = delivery;
  const publication = delivery.publication?.status === "canceled" ? null : delivery.publication;
  const isOnlyWaiting = Boolean(waitingPublication(delivery)?.schedule) && !publication?.error;
  if ((!publication || isOnlyWaiting) && !canPublish) return null;
  return (
    <PageSection prominent title={t("campaignPublish")}>
      <div className="space-y-4">
        {publication && (
          <Attempt
            delivery={delivery}
            publication={publication}
            onCorrect={canCorrect ? onCorrect : null}
          />
        )}
        {canHoldBack && (
          <Button
            type="button"
            variant="outline"
            loading={actions.pending === "unschedule"}
            onClick={() => void actions.holdBack()}
          >
            {t("campaignPublicationHoldBack")}
          </Button>
        )}
        {canResolve && publication?.status === "unknown" && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => onResolve("published")}>
              {t("campaignPublicationIsOut")}
            </Button>
            <Button type="button" variant="outline" onClick={() => onResolve("not_published")}>
              {t("campaignPublicationIsNotOut")}
            </Button>
          </div>
        )}
        {canPublish && problems.length > 0 && (
          <ContextualError
            title={t("campaignPublishBlocked")}
            message={
              <ul className="space-y-1">
                {problems.map((problem) => (
                  <li key={`${problem.reason}-${problem.assetId}`}>
                    {deliveryProblemText(problem, t)}
                  </li>
                ))}
              </ul>
            }
          />
        )}
        {canPublish && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={problems.length > 0} onClick={() => onReview("now")}>
              <PaperPlaneTiltIcon aria-hidden="true" />
              {t("campaignPublishReview")}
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
        )}
      </div>
    </PageSection>
  );
}

function Attempt({
  delivery,
  publication,
  onCorrect,
}: {
  delivery: CampaignDeliveryDetail;
  publication: CampaignPublication;
  onCorrect: (() => void) | null;
}) {
  const { t, language } = useLocale();
  const { status, error, providerReason, risk, url, author, createdAt, correction } = publication;
  const channel = publication.content?.channel ?? delivery.post?.channel;
  const reason = apiReasonText(error, t);
  const sentence = (text: string) => text.replace(/\.$/, "");
  const failure =
    reason && providerReason
      ? t("campaignPublicationProviderSays", {
          failure: sentence(reason),
          reason: sentence(providerReason),
        })
      : (reason ?? t("campaignPublicationFailedHint"));
  return (
    <div className="space-y-3">
      <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <CampaignStateBadge state={publicationState(publication)} />
        <span className="text-muted-foreground">
          {t("campaignSendStartedBy", {
            name: authorName(author, t),
            date: formatEventDate(publication.finishedAt ?? createdAt, language, "dateTime"),
          })}
        </span>
      </p>
      {status === "failed" && (
        <p className="text-sm text-pretty wrap-anywhere text-muted-foreground">{failure}</p>
      )}
      {status === "scheduled" && reason && (
        <p className="text-sm text-pretty text-muted-foreground">
          {t("campaignPublicationWaitsFor", { reason })}
        </p>
      )}
      {status === "accepted" && (
        <p className="text-sm text-pretty text-muted-foreground">
          {t("campaignPublicationAcceptedHint")}
        </p>
      )}
      {correction && correction.isConfirmed !== null && (
        <p className="text-sm text-muted-foreground">
          {t("campaignPostCorrectedBy", {
            name: authorName(correction.author, t),
            date: formatEventDate(correction.createdAt, language, "dateTime"),
          })}
        </p>
      )}
      {correction?.isConfirmed === false && (
        <Alert variant="warning">{t("campaignPostCorrectionInDoubt")}</Alert>
      )}
      {risk && <p className="text-sm text-pretty">{t(`campaignPublicationRisk_${risk}`)}</p>}
      {(url || onCorrect) && (
        <div className="flex flex-wrap gap-2">
          {url && channel && (
            <LinkButton href={url} newTab variant="outline">
              {t("campaignPublicationSee", { network: NETWORK[channel.network] })}
            </LinkButton>
          )}
          {onCorrect && (
            <Button type="button" variant="outline" onClick={onCorrect}>
              <PencilSimpleIcon aria-hidden="true" />
              {t("campaignPostCorrect")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
