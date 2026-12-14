"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { useParams } from "next/navigation";
import { AccessDenied } from "@/components/common/access-denied";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { PageLayout } from "@/components/common/page-layout";
import { PageTitle } from "@/components/common/page-title";
import { Spinner } from "@/components/common/spinner";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { asPrizes, ChallengeContent } from "@/components/public/challenge-view";
import { useViewedEditionKey } from "@/hooks/use-editions";
import { useLiveQuery } from "@/hooks/use-live-query";
import { ApiError, api, isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type SharedChallenge, textForDisplay } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";
import { useCan, useMe } from "@/lib/session";

export default function SharedChallengePage() {
  const id = Number(useParams<{ id: string }>().id);
  const { t, language } = useLocale();
  const me = useMe();
  const canManage = useCan(CAPABILITIES.SPONSORS_MANAGE);
  const canView = canManage || Boolean(me?.isSponsorRep);
  const edition = useViewedEditionKey();
  const validId = Number.isInteger(id);
  const { data, error, stale, refetch } = useLiveQuery(
    async (signal) => {
      try {
        return {
          challenge: await api.get<SharedChallenge>(`/api/sponsor-challenges/${id}`, { signal }),
        };
      } catch (err) {
        // Returned as data so that withdrawing the sharing also clears an already open page.
        if (err instanceof ApiError && err.status === 403) return { denied: err };
        throw err;
      }
    },
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["sponsor-challenge", edition, id], enabled: canView && validId },
  );

  if (!canView) return <AccessDenied ask={t("challengesAccessDeniedDesc")} />;
  const back = <BackLink href="/challenges" label={t("challenges")} />;
  if (!validId || isNotFoundError(error)) {
    return (
      <div className="space-y-6">
        {back}
        <EmptyState title={t("challengeNotFoundTitle")} description={t("challengeNotLoadedDesc")} />
      </div>
    );
  }
  const failure = data?.denied ?? (data ? null : error);
  if (failure) {
    const transient =
      !(failure instanceof ApiError) || failure.status === 429 || failure.status >= 500;
    return (
      <div className="space-y-6">
        {back}
        <ContextualError
          message={apiErrorText(failure, t, t("couldNotLoadChallenge"))}
          onRetry={transient ? () => refetch() : undefined}
        />
      </div>
    );
  }
  const challenge = data?.challenge;
  if (!challenge) return <Spinner className="size-6" />;
  const title = textForDisplay(challenge.title, language);

  return (
    <PageLayout className="max-w-6xl">
      {back}
      {stale && <StaleDataNotice onRetry={() => refetch()} />}
      <PageTitle title={title} />
      <header className="space-y-2">
        <h1 className="font-display text-3xl leading-tight text-balance wrap-anywhere sm:text-5xl">
          {title}
        </h1>
        <p className="type-label">{challenge.enterpriseName}</p>
      </header>
      <ChallengeContent
        description={textForDisplay(challenge.description, language)}
        criteria={textForDisplay(challenge.criteria, language)}
        prizes={asPrizes(challenge.prizes)}
      />
    </PageLayout>
  );
}
