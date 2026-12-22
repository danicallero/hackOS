"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { LoadFailure } from "@/components/common/load-failure";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageState } from "@/components/common/page-state";
import { Property, PropertyList } from "@/components/common/property-list";
import { RecordLayout } from "@/components/common/record-layout";
import { SkeletonProperties, SkeletonRegion, SkeletonSection } from "@/components/common/skeletons";
import {
  asPrizes,
  ChallengeContent,
  ChallengeRecordHeader,
  PrizeList,
} from "@/components/public/challenge-view";
import {
  displayText,
  type PublicApplicationForm,
  type PublicChallenge,
} from "@/components/public/public-types";
import { Button } from "@/components/ui/button";
import { usePublishedWinners } from "@/hooks/use-published-winners";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import {
  fetchPublicApplications,
  fetchPublicChallenges,
  PUBLIC_APPLICATIONS_KEY,
  PUBLIC_CHALLENGES_KEY,
} from "@/lib/public-content";
import { withReturnPath } from "@/lib/return-path";
import { useSessionContext } from "@/lib/session";

export default function PublicChallengePage() {
  const { language, t } = useLocale();
  const { status } = useSessionContext();
  const authenticated = status === "authenticated";
  const { id } = useParams<{ id: string }>();
  const {
    winners,
    error: winnersError,
    refetch: refetchWinners,
  } = usePublishedWinners(`/api/public/challenges/${encodeURIComponent(id)}/winners`);
  // H49: an unavailable feed differs from a lookup with no matching id.
  const {
    data: feed,
    error: challengeError,
    reload: reloadChallenge,
  } = useServerResource(PUBLIC_CHALLENGES_KEY, fetchPublicChallenges<PublicChallenge>);
  const challenge = feed ? (feed.items.find((c) => String(c.id) === id) ?? null) : undefined;
  const {
    data: applicationForms,
    error: applicationsError,
    reload: reloadApplications,
  } = useServerResource(PUBLIC_APPLICATIONS_KEY, fetchPublicApplications<PublicApplicationForm>, {
    enabled: status === "unauthenticated",
  });
  const hasOpenApplications = applicationForms ? applicationForms.applications.length > 0 : null;
  const applicationsFailed = applicationsError != null;
  const back = {
    href: authenticated ? "/event" : "/",
    label: t(authenticated ? "eventInformation" : "home"),
  };

  if (challenge === null && !challengeError)
    return (
      <PageState
        art="lost"
        title={t("challengeNotFoundTitle")}
        description={t("challengeUnpublishedDesc")}
        back={back}
      />
    );

  const context = <BackLink href={back.href} label={back.label} />;
  if (!challenge)
    return (
      <PageLayout width="reading">
        <PageHeader
          headingLevel={authenticated ? 2 : 1}
          title={t("challenges")}
          context={context}
        />
        {challengeError ? (
          <LoadFailure
            title={t("couldNotLoadChallenge")}
            error={challengeError}
            onRetry={reloadChallenge}
          />
        ) : (
          <SkeletonRegion>
            <SkeletonSection>
              <SkeletonProperties rows={3} />
            </SkeletonSection>
          </SkeletonRegion>
        )}
      </PageLayout>
    );

  const prizes = asPrizes(challenge.prizes);
  return (
    <RecordLayout
      header={
        <ChallengeRecordHeader
          context={context}
          title={displayText(challenge.title, language)}
          enterprise={challenge.enterprise}
          href={authenticated ? `/companies/${challenge.enterprise.id}` : null}
          primaryAction={
            !authenticated && (applicationsFailed || hasOpenApplications) ? (
              <Button asChild>
                <Link href={withReturnPath("/signup", "/my-applications")}>{t("applyNow")}</Link>
              </Button>
            ) : undefined
          }
        />
      }
      aside={
        prizes.length > 0 || winners.length > 0 ? (
          <PropertyList title={t("challenge")}>
            {winners.length > 0 && (
              <Property label={t("winnersTabLabel")}>
                <ol className="min-w-0 flex-1 space-y-1">
                  {winners.map((winner) => (
                    <li key={winner.rank} className="flex min-w-0 items-baseline gap-2">
                      <span className="text-muted-foreground tabular-nums">{winner.rank}.</span>
                      <Link
                        href={`/gallery/${winner.repoId}`}
                        className="min-w-0 wrap-anywhere hover:underline"
                      >
                        {winner.repoName}
                      </Link>
                    </li>
                  ))}
                </ol>
              </Property>
            )}
            {prizes.length > 0 && (
              <Property label={t("prizesLabel")}>
                <PrizeList prizes={prizes} compact />
              </Property>
            )}
          </PropertyList>
        ) : undefined
      }
    >
      {winnersError != null && winners.length === 0 && (
        <ContextualError
          message={apiErrorText(winnersError, t, t("couldNotLoadWinners"))}
          error={winnersError}
          onRetry={refetchWinners}
        />
      )}
      {applicationsError != null && (
        <ContextualError
          message={apiErrorText(applicationsError, t, t("couldNotLoadApplicationForms"))}
          error={applicationsError}
          onRetry={reloadApplications}
        />
      )}
      <ChallengeContent
        description={displayText(challenge.description, language)}
        criteria={displayText(challenge.criteria, language)}
      />
    </RecordLayout>
  );
}
