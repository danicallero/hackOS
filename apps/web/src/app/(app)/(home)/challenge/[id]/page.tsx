"use client";

import { ArrowRightIcon } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { TrophyIcon } from "@phosphor-icons/react/dist/csr/Trophy";
import Link from "next/link";
import { useParams } from "next/navigation";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { HeroBleed } from "@/components/common/hero-bleed";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageTitle } from "@/components/common/page-title";
import { Spinner } from "@/components/common/spinner";
import { StatusBadge } from "@/components/common/status-badge";
import { ProjectAsideBlock } from "@/components/projects/project-aside-block";
import { asPrizes, ChallengeContent, ChallengeHeading } from "@/components/public/challenge-view";
import {
  displayText,
  type PublicApplicationForm,
  type PublicChallenge,
} from "@/components/public/public-types";
import { Button } from "@/components/ui/button";
import { usePublishedWinners } from "@/hooks/use-published-winners";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { companyAmbient } from "@/lib/company";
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
  // H49: an unavailable public feed is different from a successful lookup with no matching id.
  const {
    data: feed,
    error: challengeError,
    reload: reloadChallenge,
  } = useServerResource(PUBLIC_CHALLENGES_KEY, fetchPublicChallenges<PublicChallenge>);
  const challenge = feed ? (feed.items.find((c) => String(c.id) === id) ?? null) : undefined;
  const {
    data: applicationForms,
    error: applicationsError,
    loading: applicationsLoading,
    reload: reloadApplications,
  } = useServerResource(PUBLIC_APPLICATIONS_KEY, fetchPublicApplications<PublicApplicationForm>, {
    enabled: status === "unauthenticated",
  });
  const hasOpenApplications = applicationForms ? applicationForms.applications.length > 0 : null;
  const applicationsFailed = applicationsError != null;

  return (
    <>
      {challenge && <PageTitle title={displayText(challenge.title, language)} />}
      {challenge ? (
        // Same blurred-logo backdrop as the company's own page (H44, H48).
        <HeroBleed
          color={null}
          ambient={companyAmbient(challenge.enterprise)}
          contentClassName="max-w-6xl"
        >
          <BackLink
            href={authenticated ? "/event" : "/"}
            label={t(authenticated ? "eventInformation" : "home")}
          />
          <ChallengeHeading
            title={displayText(challenge.title, language)}
            enterprise={challenge.enterprise}
            href={authenticated ? `/companies/${challenge.enterprise.id}` : null}
          />
        </HeroBleed>
      ) : (
        <PageLayout width="reading">
          <PageHeader
            headingLevel={authenticated ? 2 : 1}
            title={t("challenges")}
            context={
              <BackLink
                href={authenticated ? "/event" : "/"}
                label={t(authenticated ? "eventInformation" : "home")}
              />
            }
          />
        </PageLayout>
      )}

      <Body>
        {challengeError ? (
          <ContextualError
            message={apiErrorText(challengeError, t, t("couldNotLoadChallenge"))}
            onRetry={reloadChallenge}
          />
        ) : null}

        {challenge === undefined && !challengeError && (
          <div className="grid place-items-center py-24" role="status" aria-busy="true">
            <Spinner className="size-7" />
            <span className="sr-only">{t("loadingChallenge")}</span>
          </div>
        )}

        {challenge === null && !challengeError && (
          // The persistent back link above is the page's stable
          // escape hatch; a second one here said it twice (#299).
          <EmptyState
            title={t("challengeNotFoundTitle")}
            description={t("challengeUnpublishedDesc")}
          />
        )}

        {challenge && winnersError != null && winners.length === 0 && (
          <ContextualError
            className="mb-6"
            message={apiErrorText(winnersError, t, t("couldNotLoadWinners"))}
            onRetry={refetchWinners}
          />
        )}

        {challenge && (
          <article className="space-y-6">
            <ChallengeContent
              description={displayText(challenge.description, language)}
              criteria={displayText(challenge.criteria, language)}
              prizes={asPrizes(challenge.prizes)}
              winners={
                winners.length > 0 && (
                  <ProjectAsideBlock title={t("winnersTabLabel")}>
                    <ol className="divide-y divide-border/60">
                      {winners.map((winner) => (
                        <li key={winner.rank} className="space-y-3 py-3 first:pt-0 last:pb-0">
                          <StatusBadge tone="success" icon={<TrophyIcon aria-hidden="true" />}>
                            {t("rankLabel", { rank: winner.rank })}
                          </StatusBadge>
                          <p className="type-section-title text-balance">{winner.repoName}</p>
                          <Button asChild variant="outline" size="sm">
                            <Link href={`/gallery/${winner.repoId}`}>
                              {t("openProject")}
                              <ArrowRightIcon aria-hidden="true" />
                            </Link>
                          </Button>
                        </li>
                      ))}
                    </ol>
                  </ProjectAsideBlock>
                )
              }
            />

            {!authenticated &&
              (applicationsLoading || applicationsFailed || hasOpenApplications) && (
                <div className="mt-10 border-t pt-6">
                  {applicationsLoading && (
                    <div className="text-muted-foreground flex items-center gap-2" role="status">
                      <Spinner />
                      <span className="sr-only">{t("loading")}</span>
                    </div>
                  )}
                  {applicationsFailed && (
                    <ContextualError
                      message={apiErrorText(
                        applicationsError,
                        t,
                        t("couldNotLoadApplicationForms"),
                      )}
                      onRetry={reloadApplications}
                    />
                  )}
                  {(applicationsFailed || hasOpenApplications) && (
                    <Button size="lg" asChild className={applicationsFailed ? "mt-4" : undefined}>
                      <Link href={withReturnPath("/signup", "/my-applications")}>
                        {t("applyNow")}
                      </Link>
                    </Button>
                  )}
                </div>
              )}
          </article>
        )}
      </Body>
    </>
  );
}

/** The hero is full-bleed, so the body sets its own reading width. */
function Body({ children }: { children: React.ReactNode }) {
  return <PageLayout width="reading">{children}</PageLayout>;
}
