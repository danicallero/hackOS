"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { useParams } from "next/navigation";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { IconButton } from "@/components/common/icon-button";
import { PageHeader } from "@/components/common/page-header";
import { VisibilityBadge } from "@/components/common/publication-status";
import { KeyFacts } from "@/components/common/record-layout";
import { Spinner } from "@/components/common/spinner";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLiveQuery } from "@/hooks/use-live-query";
import { api, isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type Challenge, textForDisplay } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";
import { sponsorLogisticsHref } from "@/lib/sponsor-logistics";
import { ChallengeAlertDialog } from "./challenge-alert-dialog";
import { EditCard } from "./challenge-cards";

export default function ChallengeDetailPage() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const { t, language } = useLocale();
  const { canAny, me } = useSessionContext();
  const canAdmin = canAny(
    CAPABILITIES.SPONSORS_MANAGE,
    CAPABILITIES.QUEUE_ADMIN,
    CAPABILITIES.CHALLENGES_MANAGE,
  );
  const canAlert = canAdmin || Boolean(me?.isSponsorRep);
  // Staff return to the Challenges list; a representative to their portal.
  const backHref = canAdmin ? "/challenges" : sponsorLogisticsHref("challenges");
  const validId = Number.isFinite(id);
  // Soft, in-place refresh when another admin edits this challenge elsewhere.
  // A failed background refetch keeps the loaded challenge (#1012).
  const {
    data: challenge,
    error,
    stale,
    refetch,
  } = useLiveQuery(
    (signal) => api.get<Challenge>(`/api/challenges/${id}`, { signal }),
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { enabled: validId, resourceKey: ["challenge", id] },
  );
  const shownError = error && (challenge === null || isNotFoundError(error)) ? error : null;
  const notFound = !validId || isNotFoundError(shownError);
  const errorMsg = shownError ? apiErrorText(shownError, t, t("couldNotLoadChallenge")) : "";

  if (validId && !shownError && !challenge) {
    return (
      <div className="flex items-center justify-center py-20">
        <Spinner className="size-6" />
      </div>
    );
  }

  if (!validId || shownError || !challenge) {
    if (!notFound) {
      return (
        <ContextualError
          message={errorMsg || t("couldNotLoadChallenge")}
          onRetry={() => refetch()}
        />
      );
    }
    return (
      <div className="space-y-6">
        <BackLink href={backHref} label={t("challenges")} />
        <EmptyState
          art="warning"
          title={t("challengeNotFoundTitle")}
          description={errorMsg || t("challengeNotLoadedDesc")}
        />
      </div>
    );
  }

  const title = textForDisplay(challenge.title_i18n ?? challenge.title, language);

  return (
    <EditCard
      challenge={challenge}
      canAdmin={canAdmin}
      canEditTiming={Boolean(canAdmin || me?.isSponsorRep || me?.isEnterpriseJudge)}
      showJudgingRecord={canAny(CAPABILITIES.QUEUE_ADMIN) || Boolean(me?.isSponsorRep)}
      onSaved={() => refetch()}
      renderHeader={({ preview, menuItems }) => (
        <>
          {stale && <StaleDataNotice onRetry={() => refetch()} />}
          <PageHeader
            context={<BackLink href={backHref} label={t("challenges")} />}
            title={title}
            state={
              <VisibilityBadge
                visibility={challenge.visibility}
                availableFrom={challenge.available_from}
              />
            }
            meta={
              challenge.enterprise ? (
                <KeyFacts>
                  <span key="company">{challenge.enterprise.name}</span>
                </KeyFacts>
              ) : undefined
            }
            secondaryActions={
              <>
                {preview}
                {canAlert && (
                  <ChallengeAlertDialog challengeId={id} canTargetParticipants={canAdmin} />
                )}
                {menuItems && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <IconButton label={t("moreActions")} variant="outline">
                        <DotsThreeIcon aria-hidden="true" />
                      </IconButton>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">{menuItems}</DropdownMenuContent>
                  </DropdownMenu>
                )}
              </>
            }
          />
        </>
      )}
    />
  );
}
