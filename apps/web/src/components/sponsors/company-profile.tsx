"use client";

import { StarIcon } from "@phosphor-icons/react/dist/csr/Star";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { HeroBackdrop } from "@/components/common/hero-backdrop";
import { LoadFailure } from "@/components/common/load-failure";
import { BackRow } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { PageState } from "@/components/common/page-state";
import {
  SkeletonPageHeader,
  SkeletonRegion,
  SkeletonRows,
  SkeletonSection,
} from "@/components/common/skeletons";
import { StatusBadge } from "@/components/common/status-badge";
import { UserAvatar } from "@/components/common/user-avatar";
import { ChallengeRow } from "@/components/projects/challenge-row";
import { ActivitySection } from "@/components/public/activity-rows";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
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
import { useLocale } from "@/lib/i18n";
import { getPublicEvent } from "@/lib/public-content";
import { invalidateServerState } from "@/lib/server-state";
import { useSessionContext } from "@/lib/session";
import type { SponsorCollection } from "@/lib/sponsor-collection";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { CompanyRecordHeader } from "./company-record-header";

/** H44, H45, H59: a hidden or missing company reads as not found. */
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
  const { me } = useSessionContext();
  const router = useRouter();
  // A company's own representatives work on its record, not on the attendee page.
  const ownCompany = Boolean(me && data?.representatives.some((person) => person.userId === me.id));
  useEffect(() => {
    if (ownCompany) router.replace(`/enterprises/${id}`);
  }, [ownCompany, router, id]);

  if (missing)
    return (
      <PageState
        art="lost"
        title={t("companyNotFound")}
        description={t("companyNotFoundDesc")}
        back={{ href: "/event", label: t("eventInformation") }}
      />
    );
  if (!data || ownCompany) {
    return (
      <PageLayout width="reading">
        <BackRow>{back}</BackRow>
        {error ? (
          <LoadFailure title={t("couldNotLoadCompany")} error={error} onRetry={reload} />
        ) : (
          <SkeletonRegion>
            <SkeletonPageHeader />
            <SkeletonSection>
              <SkeletonRows rows={2} meta />
            </SkeletonSection>
          </SkeletonRegion>
        )}
      </PageLayout>
    );
  }
  return <CompanyView company={data} context={back} />;
}

export function CompanyView({ company, context }: { company: Company; context: React.ReactNode }) {
  const { t, language } = useLocale();
  const [expanded, setExpanded] = useState(false);
  const [removing, setRemoving] = useState(false);
  const { data: event } = useServerResource(["public", "event"], () => getPublicEvent());
  const album = useCompanyAlbum(company.id);
  const description = companyDescription(company, language);
  const long = (description?.length ?? 0) > 280;
  const hasChallenges = company.challenges.length > 0;
  const hasRepresentatives = company.representatives.length > 0;
  const hasMainContent = hasChallenges || company.activities.length > 0;
  const showTwoColumns = hasMainContent && hasRepresentatives;
  const about = description && (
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
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? t("showLess") : t("more")}
        </Button>
      )}
    </div>
  );

  const representativesSection = hasRepresentatives ? (
    <PageSection prominent title={t("companyRepresentatives")}>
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
  ) : null;

  return (
    <PageLayout width="workspace">
      <HeroBackdrop ambient={companyAmbient(company)} className="space-y-3">
        <CompanyRecordHeader
          company={company}
          context={context}
          about={about}
          state={
            album.entry ? (
              <StatusBadge tone="success">
                {t("diaryCollectedOn", {
                  date: eventDateFormat(language, "date", event?.timezone).format(
                    new Date(album.entry.createdAt),
                  ),
                })}
              </StatusBadge>
            ) : album.uncollected ? (
              <StatusBadge tone="neutral">{t("diaryCompanyVisitBooth")}</StatusBadge>
            ) : undefined
          }
          secondaryActions={
            album.entry ? (
              <>
                <IconButton
                  label={t("diaryRemoveTitle")}
                  variant="outline"
                  disabled={album.busy}
                  onClick={() => setRemoving(true)}
                >
                  <TrashIcon aria-hidden="true" />
                </IconButton>
                <IconButton
                  label={t("diaryFavourite")}
                  variant="outline"
                  aria-pressed={album.entry.starred}
                  disabled={album.busy}
                  onClick={() => void album.toggleStar()}
                >
                  <StarIcon
                    aria-hidden="true"
                    weight={album.entry.starred ? "fill" : "regular"}
                    className={cn(album.entry.starred && "text-warning")}
                  />
                </IconButton>
              </>
            ) : undefined
          }
        />
      </HeroBackdrop>
      <div
        className={cn(
          "relative z-raised min-w-0",
          showTwoColumns
            ? "grid items-start gap-(--page-section-gap) lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
            : "space-y-(--page-section-gap)",
        )}
      >
        <div className="min-w-0 space-y-(--page-section-gap)">
          <AlertModal
            open={removing}
            onOpenChange={setRemoving}
            title={t("diaryRemoveQuestion", { name: company.name })}
            description={t("companyRemoveBody")}
            cancelLabel={t("cancel")}
            confirmLabel={t("remove")}
            destructive
            pending={album.busy}
            onConfirm={async () => {
              if (await album.remove()) setRemoving(false);
            }}
          />
          {album.error ? (
            <ContextualError
              message={apiErrorText(album.error, t, t("diaryCompaniesCouldNotLoad"))}
              error={album.error}
              onRetry={album.reload}
            />
          ) : null}
          {hasChallenges && (
            <PageSection
              prominent
              title={t(company.challenges.length === 1 ? "challenge" : "challenges")}
            >
              <RowList>
                {company.challenges.map((challenge) => (
                  <ChallengeRow
                    key={challenge.id}
                    id={challenge.id}
                    title={challenge.title}
                    subtitle={challenge.summary}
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
          {!showTwoColumns && representativesSection}
        </div>
        {showTwoColumns && (
          <div className="min-w-0 space-y-(--page-section-gap)">{representativesSection}</div>
        )}
      </div>
    </PageLayout>
  );
}

/** #935. */
function useCompanyAlbum(companyId: number) {
  const { t } = useLocale();
  const [busy, setBusy] = useState(false);
  const { data, error, reload } = useServerResource(
    [...DIARY_SPONSORS_KEY, "company", companyId],
    (signal) =>
      api.get<SponsorCollection>("/api/me/diary/sponsors", { signal }).catch((cause) => {
        // 401/403: this reader has no album, so there is no stand status to show.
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

  async function remove() {
    if (!entry) return false;
    setBusy(true);
    try {
      await api.delete(`/api/me/diary/${entry.id}`);
      invalidateServerState(DIARY_SPONSORS_KEY);
      invalidateServerState(DIARY_KEY);
      reload();
      toast.success(t("diaryRemoved"), { compactTitle: t("diaryRemoveTitle") });
      return true;
    } catch (cause) {
      toast.error(apiErrorText(cause, t, t("diaryCouldNotSave")), t("diaryRemoveTitle"));
      return false;
    } finally {
      setBusy(false);
    }
  }

  return {
    remove,
    entry,
    uncollected: item !== undefined && entry === null,
    busy,
    toggleStar,
    error,
    reload,
  };
}
