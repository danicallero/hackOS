"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { mascotAvatarChoice } from "@hackos/shared/mascot-avatars";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BackLink } from "@/components/common/back-link";
import { CompanyMark } from "@/components/common/company-mark";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { PlainButton } from "@/components/common/plain-button";
import { Property, PropertyList } from "@/components/common/property-list";
import { KeyFacts, RecordLayout } from "@/components/common/record-layout";
import { StatusBadge } from "@/components/common/status-badge";
import { UserAvatar } from "@/components/common/user-avatar";
import { CvViewer } from "@/components/profile/cv-viewer";
import { ChallengeRow, useChallengeCatalogue } from "@/components/projects/challenge-row";
import { ActivitySection } from "@/components/public/activity-rows";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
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
import { type MessageKey, useLocale } from "@/lib/i18n";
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

/** Singular and plural row labels per project kind. */
const PROJECT_KIND: Record<"project" | "workGroup", [MessageKey, MessageKey]> = {
  project: ["publicProfileProject", "publicProfileProjects"],
  workGroup: ["publicProfileWorkGroup", "publicProfileWorkGroups"],
};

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

  if (!profile || missing) {
    return (
      <PageLayout width="reading">
        {!missing && (!error || hidden) ? (
          <div className="flex items-start gap-3" aria-busy="true">
            <Skeleton className="size-16 rounded-full" />
            <div className="flex-1 space-y-2 pt-1">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-7 w-56" />
              <Skeleton className="h-4 w-40" />
            </div>
          </div>
        ) : (
          <>
            <PageHeader context={back} title={missing ? t("personNotFound") : t("columnPeople")} />
            {missing ? (
              <EmptyState art="warning" title={t("personNotFound")} />
            ) : (
              <ContextualError
                message={apiErrorText(error, t, t("couldNotLoadPerson"))}
                onRetry={() => refetch()}
              />
            )}
          </>
        )}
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
        <PageHeader
          context={context}
          leading={
            <UserAvatar
              userId={entry.userId}
              name={entry.displayName}
              image={entry.photoUrl}
              className="size-10"
              decorative
            />
          }
          title={entry.displayName}
          state={
            present ? <StatusBadge tone="success">{t("helpDeskPresent")}</StatusBadge> : undefined
          }
          meta={
            <KeyFacts>
              {entry.headline && <span key="headline">{entry.headline}</span>}
              {entry.locationNote && (
                <span key="location" className="inline-flex min-w-0 items-center gap-1">
                  <MapPinIcon aria-label={t("colLocation")} />
                  {entry.locationNote}
                </span>
              )}
            </KeyFacts>
          }
          secondaryActions={actions}
        />
      }
      aside={
        visibleRole || entry.cvUrl || entry.socials.length > 0 ? (
          <PropertyList title={entry.displayName}>
            {visibleRole && <Property label={t("colRole")}>{visibleRole}</Property>}
            {entry.socials.map((link) => (
              <Property key={link.url} label={t(SOCIAL_LABEL[link.kind])}>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow ugc"
                  className="min-w-0 wrap-anywhere hover:underline"
                >
                  {socialLinkText(link.url)}
                </a>
              </Property>
            ))}
            {entry.cvUrl && (
              <Property label={t("publicProfileCv")}>
                <CvViewer
                  path={entry.cvUrl}
                  name={entry.displayName}
                  trigger={
                    <PlainButton type="button" className="text-left hover:underline">
                      {t("viewCv")}
                    </PlainButton>
                  }
                />
              </Property>
            )}
          </PropertyList>
        ) : undefined
      }
    >
      <div className="grid min-w-0 items-start gap-(--page-section-gap) xl:grid-cols-2">
        {entry.bio && (
          <p className="max-w-prose whitespace-pre-line wrap-anywhere text-pretty">{entry.bio}</p>
        )}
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
        {/* Every project and work group the person is in, one section per kind (#935). */}
        {(["project", "workGroup"] as const).map((kind) => {
          const projects = entry.projects.filter((project) => project.kind === kind);
          if (projects.length === 0) return null;
          const [one, many] = PROJECT_KIND[kind];
          return (
            <PageSection key={kind} title={t(projects.length === 1 ? one : many)}>
              <RowList>
                {projects.map((project) => (
                  <div key={project.id} className="py-1">
                    <PageRow
                      href={kind === "project" ? `/gallery/${project.id}` : null}
                      title={project.name}
                    />
                    {entry.challenges
                      .filter((challenge) => project.challengeIds?.includes(challenge.id))
                      .map((challenge) => challengeRow(challenge, true))}
                  </div>
                ))}
              </RowList>
            </PageSection>
          );
        })}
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
