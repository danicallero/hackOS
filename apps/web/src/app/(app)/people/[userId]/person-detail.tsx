"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { mascotAvatarChoice } from "@hackos/shared/mascot-avatars";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BackLink } from "@/components/common/back-link";
import { CompanyMark } from "@/components/common/company-mark";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { PageLayout } from "@/components/common/page-layout";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { PageState } from "@/components/common/page-state";
import { PageTitle } from "@/components/common/page-title";
import { Property, PropertyList } from "@/components/common/property-list";
import { RecordLayout } from "@/components/common/record-layout";
import { SkeletonIdentity, SkeletonRegion } from "@/components/common/skeletons";
import { StatusBadge } from "@/components/common/status-badge";
import { UserAvatar } from "@/components/common/user-avatar";
import { CvViewer } from "@/components/profile/cv-viewer";
import { ChallengeRow, useChallengeCatalogue } from "@/components/projects/challenge-row";
import { ActivitySection } from "@/components/public/activity-rows";
import { Button } from "@/components/ui/button";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useServerResource } from "@/hooks/use-server-resource";
import { ApiError, api, isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { precomputeLogoColor } from "@/lib/company";
import { DIARY_KEY, fetchDiary, invalidateDiary } from "@/lib/diary";
import {
  apiAssetUrl,
  type DirectoryEntry,
  personCompanies,
  SOCIAL_LABEL,
  socialLinkText,
} from "@/lib/directory";
import { useLocale } from "@/lib/i18n";
import { AvailabilityTimeline } from "../../help-desk/availability-timeline";
import type { HelperDetail } from "../../help-desk/model";
import { type DiaryEntry, PersonActions, useDiaryMutations } from "../diary-actions";

const TOPICS_SHOWN = 4;

/** The scanned profile wins; the helper's fills what only they publish. */
function mergeHelper(
  entry: DirectoryEntry | null | undefined,
  helper: HelperDetail<DirectoryEntry> | null,
): DirectoryEntry | null | undefined {
  if (!entry || !helper) return entry;
  const topics = [entry.helpTopics, helper.profile.helpTopics, helper.topics].find(
    (list) => list?.length,
  );
  return {
    ...helper.profile,
    ...entry,
    cvUrl: entry.cvUrl ?? helper.profile.cvUrl,
    helpTopics: topics,
  };
}

/**
 * One opted-in person from `GET /api/directory/:userId` (#934, #935): only
 * someone the reader saved in their diary by scanning; the API answers the
 * same 404 for anyone else.
 */
export function PersonDetail({ userId, companyId }: { userId: number; companyId?: number }) {
  return <PersonReader userId={userId} companyId={companyId} />;
}

function PersonReader({ userId, companyId }: { userId: number; companyId?: number }) {
  const { t } = useLocale();
  const validId = Number.isSafeInteger(userId) && userId > 0;
  const {
    data: entry,
    error,
    refetch,
  } = useLiveQuery(
    (signal) => api.get<DirectoryEntry>(`/api/directory/${userId}`, { signal }),
    domainScope(SSE_TOPICS.DIRECTORY),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["directory", "person", userId], enabled: validId },
  );
  // H63: a published helper reads the same from a contact, a talk or the help desk.
  const helperRead = useServerResource(
    ["directory", "helper", userId],
    (signal) =>
      api
        .get<HelperDetail<DirectoryEntry>>(`/api/helpdesk/helpers/${userId}`, { signal })
        .catch((cause) => {
          if (cause instanceof ApiError && (cause.status === 403 || cause.status === 404))
            return null;
          throw cause;
        }),
    { enabled: validId },
  );
  const helper = helperRead.data?.profile ? helperRead.data : null;
  // The reader's own diary entry for this person: favorite, note and removal.
  const { data: diary } = useLiveQuery(
    fetchDiary<DiaryEntry>,
    domainScope(SSE_TOPICS.DIRECTORY),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: DIARY_KEY, enabled: validId },
  );
  const [override, setOverride] = useState<DiaryEntry | null>(null);
  const [removedId, setRemovedId] = useState<number | null>(null);
  const saved = diary?.items?.find((item) => item.person?.userId === userId);
  const mark =
    saved && saved.id !== removedId ? (override?.id === saved.id ? override : saved) : null;
  const { handlers, dialogs } = useDiaryMutations({
    onReplace: useCallback((next: DiaryEntry) => {
      setOverride(next);
      invalidateDiary();
    }, []),
    onRemoved: useCallback((id: number) => {
      setRemovedId(id);
      invalidateDiary();
    }, []),
  });
  // Hidden and missing profiles share the 404, so both read as "not found"; a
  // published helper is still readable without a scan.
  const hidden = isNotFoundError(error);
  const profile = hidden ? helper?.profile : mergeHelper(entry, helper);
  const missing = !validId || (hidden && !helper && !helperRead.loading);

  const company = profile && personCompanies(profile).find((item) => item.id === companyId);
  const fromCompany = Number.isSafeInteger(companyId) && (companyId ?? 0) > 0;
  const back = fromCompany ? (
    <BackLink href={`/companies/${companyId}`} label={company?.name ?? t("helpDeskCompany")} />
  ) : (
    <BackLink href="/people" label={t("diary")} />
  );

  if (missing || (!profile && error && !hidden)) {
    const origin = fromCompany
      ? { href: `/companies/${companyId}`, label: company?.name ?? t("helpDeskCompany") }
      : { href: "/people", label: t("diary") };
    return (
      <PageState
        art={missing ? "lost" : "warning"}
        title={missing ? t("personNotFound") : t("couldNotLoadPerson")}
        description={missing ? undefined : apiErrorText(error, t, t("couldNotLoadPerson"))}
        back={origin}
        onRetry={missing ? undefined : () => void refetch()}
      />
    );
  }
  if (!profile) {
    return (
      <PageLayout width="reading">
        <SkeletonRegion>
          <SkeletonIdentity />
        </SkeletonRegion>
      </PageLayout>
    );
  }

  return (
    <>
      <PersonProfile
        entry={profile}
        helper={helper}
        visibleRole={helper?.visibleRoleName}
        present={helper?.present}
        context={back}
        actions={
          mark ? (
            <PersonActions name={profile.displayName} mark={mark} handlers={handlers} />
          ) : undefined
        }
      >
        {helperRead.error ? (
          <ContextualError
            message={apiErrorText(helperRead.error, t, t("couldNotLoadPerson"))}
            onRetry={helperRead.reload}
          />
        ) : null}
      </PersonProfile>
      {dialogs}
    </>
  );
}

function PersonProfileHeader({
  entry,
  context,
  present,
  actions,
}: {
  entry: DirectoryEntry;
  context: React.ReactNode;
  present?: boolean;
  actions?: React.ReactNode;
}) {
  const { t } = useLocale();
  return (
    <header className="space-y-(--page-section-gap)">
      <PageTitle title={entry.displayName} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        {context}
        {actions}
      </div>
      <div className="flex flex-col items-center gap-3 text-center">
        <UserAvatar
          userId={entry.userId}
          name={entry.displayName}
          image={entry.photoUrl}
          className="size-24 sm:size-28"
          decorative
        />
        <div className="flex max-w-full flex-col items-center gap-1">
          <h1 className="type-page-title max-w-full wrap-anywhere">{entry.displayName}</h1>
          {present && <StatusBadge tone="success">{t("helpDeskPresent")}</StatusBadge>}
          {entry.headline && (
            <p className="max-w-prose text-pretty wrap-anywhere">{entry.headline}</p>
          )}
          {entry.locationNote && (
            <p className="text-muted-foreground inline-flex max-w-full items-center gap-1 text-sm wrap-anywhere">
              <MapPinIcon aria-hidden="true" className="size-4 shrink-0" />
              {entry.locationNote}
            </p>
          )}
        </div>
      </div>
    </header>
  );
}

function ProfileIdentityLinks({ entry }: { entry: DirectoryEntry }) {
  const { t } = useLocale();
  if (entry.socials.length === 0 && !entry.cvUrl) return null;
  return (
    <div className="flex max-w-full flex-wrap gap-2">
      {entry.socials.map((link) => (
        <Button key={link.url} asChild size="xs" variant="outline">
          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer nofollow ugc"
            aria-label={`${t(SOCIAL_LABEL[link.kind])}: ${socialLinkText(link.url)}`}
            className="max-w-full wrap-anywhere"
          >
            {socialLinkText(link.url)}
          </a>
        </Button>
      ))}
      {entry.cvUrl && (
        <CvViewer
          path={entry.cvUrl}
          name={entry.displayName}
          trigger={
            <Button type="button" size="xs" variant="outline">
              {t("viewCv")}
            </Button>
          }
        />
      )}
    </div>
  );
}

/**
 * A person's public profile as the people allowed to read it see it: the same
 * component for contacts, speakers, representatives and the help desk (H63),
 * with the helper's own facts when the person is one.
 */
export function PersonProfile({
  entry,
  helper,
  context,
  children,
  visibleRole,
  present,
  actions,
}: {
  /** Trailing controls of the top row (favorite, menu). */
  actions?: React.ReactNode;
  visibleRole?: string | null;
  present?: boolean;
  entry: DirectoryEntry;
  helper?: HelperDetail<DirectoryEntry> | null;
  context: React.ReactNode;
  children?: React.ReactNode;
}) {
  const { t, language } = useLocale();
  const { catalogue, error: catalogueError, reload: reloadCatalogue } = useChallengeCatalogue();
  const [allTopics, setAllTopics] = useState(false);
  const companies = useMemo(() => personCompanies(entry), [entry]);
  useEffect(() => {
    for (const c of companies) precomputeLogoColor(c.logoUrl);
  }, [companies]);
  const talks = entry.activities ?? [];
  const topics = entry.helpTopics ?? [];
  const challengeRow = (challenge: { id: number; name: string }, compact: boolean) => {
    const published = catalogue.get(challenge.id);
    return (
      <ChallengeRow
        key={challenge.id}
        id={challenge.id}
        title={published?.title[language] || published?.title.en || challenge.name}
        company={published?.enterprise}
        compact={compact}
      />
    );
  };
  const challengeTitle = (count: number) => t(count === 1 ? "challenge" : "challenges");
  const placed = new Set(entry.projects.flatMap((project) => project.challengeIds ?? []));
  const own = entry.challenges.filter((challenge) => !placed.has(challenge.id));
  const mentored = (helper?.challenges ?? []).filter(
    (item) => !entry.challenges.some((challenge) => challenge.id === item.id),
  );
  const unplaced = [...own, ...mentored];
  const identityLinks = <ProfileIdentityLinks entry={entry} />;

  const photo = entry.photoUrl ? apiAssetUrl(entry.photoUrl) : null;

  return (
    <RecordLayout
      wide
      backdrop={{
        color: entry.photoColor ?? mascotAvatarChoice(entry.userId).background,
        // The avatar's own URL and request, so the private photo is cached only as the avatar is (#934).
        ambient: photo ? { urls: [photo], active: photo } : undefined,
      }}
      header={
        <PersonProfileHeader entry={entry} context={context} present={present} actions={actions} />
      }
      aside={
        visibleRole ? (
          <PropertyList title={entry.displayName}>
            <Property label={t("colRole")}>{visibleRole}</Property>
          </PropertyList>
        ) : undefined
      }
    >
      <div className="grid min-w-0 items-start gap-(--page-section-gap) xl:grid-cols-2">
        {entry.bio && (
          <PageSection title={t("profileAbout")}>
            <div className="space-y-4">
              <p className="max-w-prose whitespace-pre-line wrap-anywhere text-pretty">
                {entry.bio}
              </p>
              {identityLinks}
            </div>
          </PageSection>
        )}
        {!entry.bio && identityLinks}
        {companies.length > 0 && (
          <PageSection title={t(companies.length === 1 ? "helpDeskCompany" : "profileCompanies")}>
            <RowList>
              {companies.map((c) => (
                <PageRow
                  key={c.id}
                  href={`/companies/${c.id}`}
                  title={c.name}
                  leading={<CompanyMark {...c} />}
                />
              ))}
            </RowList>
          </PageSection>
        )}
        <ActivitySection
          title={t(talks.length === 1 ? "talk" : "profileTalks")}
          activities={talks}
        />
        {helper && (
          <PageSection title={t("helpDeskSchedule")}>
            {helper.availability.length ? (
              <AvailabilityTimeline intervals={helper.availability} readOnly />
            ) : (
              <EmptyState art="calendar" inline title={t("helpScheduleEmpty")} />
            )}
          </PageSection>
        )}
        {topics.length > 0 && (
          <PageSection title={t("helpDeskCategory")}>
            <p className="text-sm wrap-anywhere">
              {(allTopics ? topics : topics.slice(0, TOPICS_SHOWN))
                .map((topic) => topic.name)
                .join(", ")}
              {!allTopics && topics.length > TOPICS_SHOWN && (
                <>
                  {" "}
                  <Button type="button" variant="link" onClick={() => setAllTopics(true)}>
                    {t("profileMoreCount", { count: topics.length - TOPICS_SHOWN })}
                  </Button>
                </>
              )}
            </p>
          </PageSection>
        )}
        {entry.projects.length > 0 && (
          <PageSection
            title={t(
              entry.projects.length === 1 ? "publicProfileProject" : "publicProfileProjects",
            )}
          >
            <RowList>
              {entry.projects.map((project) => (
                <div key={`${project.kind}-${project.id}`} className="py-1">
                  <PageRow
                    href={project.kind === "project" ? `/gallery/${project.id}` : null}
                    title={project.name}
                  />
                  {entry.challenges
                    .filter((challenge) => project.challengeIds?.includes(challenge.id))
                    .map((challenge) => challengeRow(challenge, true))}
                </div>
              ))}
            </RowList>
          </PageSection>
        )}
        {unplaced.length > 0 && (
          <PageSection title={challengeTitle(unplaced.length)}>
            <RowList>{unplaced.map((challenge) => challengeRow(challenge, false))}</RowList>
          </PageSection>
        )}
        {catalogueError && entry.challenges.length > 0 ? (
          <ContextualError
            message={apiErrorText(catalogueError, t, t("couldNotLoadPerson"))}
            onRetry={reloadCatalogue}
          />
        ) : null}
        {children}
      </div>
    </RecordLayout>
  );
}
