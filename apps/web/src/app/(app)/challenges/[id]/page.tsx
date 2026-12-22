"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { MegaphoneIcon } from "@phosphor-icons/react/dist/csr/Megaphone";
import { useParams } from "next/navigation";
import { useState } from "react";
import { BackLink } from "@/components/common/back-link";
import { PageHeader } from "@/components/common/page-header";
import { PageState } from "@/components/common/page-state";
import { VisibilityBadge } from "@/components/common/publication-status";
import { KeyFacts } from "@/components/common/record-layout";
import { SkeletonRecord } from "@/components/common/skeletons";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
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
  const [alertOpen, setAlertOpen] = useState(false);
  const { canAny, me } = useSessionContext();
  const canAdmin = canAny(
    CAPABILITIES.SPONSORS_MANAGE,
    CAPABILITIES.QUEUE_ADMIN,
    CAPABILITIES.CHALLENGES_MANAGE,
  );
  const canAlert = canAdmin || Boolean(me?.isSponsorRep);
  const backHref = canAdmin ? "/challenges" : sponsorLogisticsHref("challenges");
  const validId = Number.isFinite(id);
  // A failed background refetch keeps the loaded challenge (#1012).
  const {
    data: challenge,
    error,
    stale,
    staleError,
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
    return <SkeletonRecord />;
  }

  if (!validId || shownError || !challenge) {
    return (
      <PageState
        art={notFound ? "lost" : "warning"}
        title={t(notFound ? "challengeNotFoundTitle" : "couldNotLoadChallenge")}
        description={errorMsg || t("challengeNotLoadedDesc")}
        back={{ href: backHref, label: t("challenges") }}
        error={shownError}
        onRetry={notFound ? undefined : () => void refetch()}
      />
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
          {stale && <StaleDataNotice error={staleError} onRetry={() => refetch()} />}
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
                  <ChallengeAlertDialog
                    challengeId={id}
                    canTargetParticipants={canAdmin}
                    open={alertOpen}
                    onOpenChange={setAlertOpen}
                  />
                )}
                {(menuItems || canAlert) && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <IconButton
                        label={t("moreActions")}
                        variant="outline"
                        className={menuItems ? undefined : "md:hidden"}
                      >
                        <DotsThreeIcon aria-hidden="true" />
                      </IconButton>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {canAlert && (
                        <DropdownMenuItem className="md:hidden" onSelect={() => setAlertOpen(true)}>
                          <MegaphoneIcon aria-hidden="true" />
                          {t("sendChallengeAlert")}
                        </DropdownMenuItem>
                      )}
                      {menuItems}
                    </DropdownMenuContent>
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
