"use client";

import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { GlobeIcon } from "@phosphor-icons/react/dist/csr/Globe";
import { QrCodeIcon } from "@phosphor-icons/react/dist/csr/QrCode";
import { StarIcon } from "@phosphor-icons/react/dist/csr/Star";
import { useState } from "react";
import type { SponsorCollection } from "@/app/(app)/people/company-collection";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { HeroBleed } from "@/components/common/hero-bleed";
import { PageLayout } from "@/components/common/page-layout";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { ROUND_ACTION } from "@/components/common/round-action";
import { SponsorLogo } from "@/components/common/sponsor-logo";
import { UserAvatar } from "@/components/common/user-avatar";
import { ChallengeRow } from "@/components/projects/challenge-row";
import { ActivitySection } from "@/components/public/activity-rows";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useServerResource } from "@/hooks/use-server-resource";
import { ApiError, api, isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import {
  type CompanyProfile as Company,
  companyAmbient,
  companyDescription,
  fetchCompanyProfile,
} from "@/lib/company";
import { eventDateFormat } from "@/lib/datetime";
import { DIARY_KEY, DIARY_SPONSORS_KEY } from "@/lib/diary";
import { socialLinkText } from "@/lib/directory";
import { useLocale } from "@/lib/i18n";
import { getPublicEvent } from "@/lib/public-content";
import { invalidateServerState } from "@/lib/server-state";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

/**
 * A company's page (H44, H45, H59), as `GET /api/enterprises/:id/profile`
 * shows it to the caller: logo-tinted hero, description, website,
 * representatives, revealed challenges and the activities it takes part in.
 * Empty sections are omitted; a hidden or missing company reads as not found.
 */
export function CompanyProfile({ id }: { id: number }) {
  const { t } = useLocale();
  const valid = Number.isSafeInteger(id) && id > 0;
  const { data, error, reload } = useServerResource(
    ["company", id],
    (signal) => fetchCompanyProfile(id, signal),
    { enabled: valid },
  );
  const back = <BackLink href="/event" label={t("eventInformation")} />;
  const missing = !valid || isNotFoundError(error);

  if (!data || missing) {
    return (
      <PageLayout width="reading">
        {back}
        {missing ? (
          <EmptyState title={t("companyNotFound")} />
        ) : error ? (
          <ContextualError
            message={apiErrorText(error, t, t("couldNotLoadCompany"))}
            onRetry={reload}
          />
        ) : (
          <div className="space-y-4" aria-busy="true">
            <Skeleton className="h-40 w-full rounded-surface" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        )}
      </PageLayout>
    );
  }
  return <CompanyView company={data} context={back} />;
}

export function CompanyView({ company, context }: { company: Company; context: React.ReactNode }) {
  const { t, language } = useLocale();
  const [expanded, setExpanded] = useState(false);
  const { data: event } = useServerResource(["public", "event"], () => getPublicEvent());
  const album = useCompanyAlbum(company.id);
  const description = companyDescription(company, language);
  const long = (description?.length ?? 0) > 280;

  return (
    <>
      <HeroBleed
        color={album.uncollected ? "#8e8e93" : null}
        ambient={album.uncollected ? undefined : companyAmbient(company)}
        className="space-y-5"
      >
        {context}
        <header className="space-y-3 pt-4">
          <div className="flex items-end justify-between gap-4">
            <div
              className={cn(
                "flex size-28 shrink-0 items-center justify-center rounded-surface bg-white p-4 shadow-md sm:size-36 dark:bg-card",
                album.uncollected && "opacity-60 grayscale",
              )}
            >
              {company.logoUrl ? (
                <SponsorLogo
                  logoUrl={company.logoUrl}
                  logoNegativeUrl={company.logoNegativeUrl}
                  alt=""
                  className="max-h-full max-w-full object-contain"
                />
              ) : (
                <span className="text-4xl font-medium text-muted-foreground">
                  {company.name.slice(0, 2).toUpperCase()}
                </span>
              )}
            </div>
            <div className="flex gap-3">
              {album.entry && (
                <button
                  type="button"
                  className={ROUND_ACTION}
                  aria-pressed={album.entry.starred}
                  disabled={album.busy}
                  title={t("diaryFavourite")}
                  onClick={() => void album.toggleStar()}
                >
                  <StarIcon
                    aria-hidden="true"
                    weight={album.entry.starred ? "fill" : "regular"}
                    className={cn("size-5", album.entry.starred && "text-warning")}
                  />
                  <span className="sr-only">{t("diaryFavourite")}</span>
                </button>
              )}
              {company.website && (
                <a
                  href={company.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={ROUND_ACTION}
                  title={socialLinkText(company.website)}
                >
                  <GlobeIcon aria-hidden="true" className="size-5" />
                  <span className="sr-only">{socialLinkText(company.website)}</span>
                </a>
              )}
            </div>
          </div>
          <h1 className="font-display text-3xl leading-tight wrap-anywhere sm:text-5xl">
            {company.name}
          </h1>
          {album.entry ? (
            <p className="flex items-center gap-1.5 text-sm">
              <CheckCircleIcon aria-hidden="true" weight="fill" className="size-4 text-success" />
              {t("diaryCollectedOn", {
                date: eventDateFormat(language, "date", event?.timezone).format(
                  new Date(album.entry.createdAt),
                ),
              })}
            </p>
          ) : album.uncollected ? (
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <QrCodeIcon aria-hidden="true" className="size-4" />
              {t("diaryCompanyVisitBooth")}
            </p>
          ) : null}
        </header>
      </HeroBleed>
      <PageLayout width="reading">
        {album.error ? (
          <ContextualError
            message={apiErrorText(album.error, t, t("diaryCompaniesCouldNotLoad"))}
            onRetry={album.reload}
          />
        ) : null}
        {description && (
          <div className="space-y-1">
            <p
              className={
                expanded || !long
                  ? "max-w-prose whitespace-pre-line wrap-anywhere text-pretty"
                  : "line-clamp-4 max-w-prose wrap-anywhere text-pretty"
              }
            >
              {description}
            </p>
            {long && (
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto p-0"
                aria-expanded={expanded}
                onClick={() => setExpanded((v) => !v)}
              >
                {expanded ? t("showLess") : t("more")}
              </Button>
            )}
          </div>
        )}
        {company.representatives.length > 0 && (
          <PageSection title={t("companyRepresentatives")}>
            <RowList>
              {company.representatives.map((person) => (
                <PageRow
                  key={person.userId}
                  href={`/people/${person.userId}?company=${company.id}`}
                  title={person.name}
                  leading={
                    <UserAvatar
                      userId={person.userId}
                      name={person.name}
                      image={person.avatarUrl}
                      className="size-10"
                      decorative
                    />
                  }
                />
              ))}
            </RowList>
          </PageSection>
        )}
        {company.challenges.length > 0 && (
          <PageSection title={t(company.challenges.length === 1 ? "challenge" : "challenges")}>
            <RowList>
              {company.challenges.map((challenge) => (
                <ChallengeRow
                  key={challenge.id}
                  id={challenge.id}
                  title={challenge.title}
                  subtitle={challenge.summary}
                  company={company}
                />
              ))}
            </RowList>
          </PageSection>
        )}
        <ActivitySection
          title={t(company.activities.length === 1 ? "activity" : "activities")}
          activities={company.activities}
          timeZone={event?.timezone}
        />
      </PageLayout>
    </>
  );
}

/** The reader's collected stand for this company, if it is in their album (#935). */
function useCompanyAlbum(companyId: number) {
  const { t } = useLocale();
  const [busy, setBusy] = useState(false);
  const { data, error, reload } = useServerResource(
    [...DIARY_SPONSORS_KEY, "company", companyId],
    (signal) =>
      api.get<SponsorCollection>("/api/me/diary/sponsors", { signal }).catch((cause) => {
        // Readers without an album simply have no booth status.
        if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403))
          return null;
        throw cause;
      }),
  );
  const item = data?.items?.find((candidate) => candidate.enterpriseId === companyId);
  const entry = item?.entry ?? null;

  async function toggleStar() {
    if (!entry) return;
    setBusy(true);
    try {
      await api.patch(`/api/me/diary/${entry.id}`, { starred: !entry.starred });
      invalidateServerState(DIARY_SPONSORS_KEY);
      invalidateServerState(DIARY_KEY);
      reload();
    } catch (cause) {
      toast.error(apiErrorText(cause, t, t("diaryCouldNotSave")), t("diaryFavourite"));
    } finally {
      setBusy(false);
    }
  }

  return {
    entry,
    uncollected: item !== undefined && entry === null,
    busy,
    toggleStar,
    error,
    reload,
  };
}
