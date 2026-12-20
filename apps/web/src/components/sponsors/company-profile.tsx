"use client";

import { StarIcon } from "@phosphor-icons/react/dist/csr/Star";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { SponsorCollection } from "@/app/(app)/people/company-collection";
import { AlertModal } from "@/components/common/alert-modal";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { IconButton } from "@/components/common/icon-button";
import { PageLayout } from "@/components/common/page-layout";
import { PageState } from "@/components/common/page-state";
import { Property, PropertyList } from "@/components/common/property-list";
import { RecordLayout } from "@/components/common/record-layout";
import { StatusBadge } from "@/components/common/status-badge";
import { UserAvatar } from "@/components/common/user-avatar";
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
import { useLocale } from "@/lib/i18n";
import { getPublicEvent } from "@/lib/public-content";
import { invalidateServerState } from "@/lib/server-state";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { CompanyRecordHeader } from "./company-record-header";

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
  const { me } = useSessionContext();
  const router = useRouter();
  // Owner decision 2: a company's own representatives work on its record, not on the attendee page.
  const ownCompany = Boolean(me && data?.representatives.some((person) => person.userId === me.id));
  useEffect(() => {
    if (ownCompany) router.replace(`/enterprises/${id}`);
  }, [ownCompany, router, id]);

  if (missing)
    return (
      <PageState
        title={t("companyNotFound")}
        description={t("companyNotFoundDesc")}
        back={{ href: "/event", label: t("eventInformation") }}
      />
    );
  if (!data || ownCompany) {
    return (
      <PageLayout width="reading">
        {back}
        {error ? (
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
  const [removing, setRemoving] = useState(false);
  const { data: event } = useServerResource(["public", "event"], () => getPublicEvent());
  const album = useCompanyAlbum(company.id);
  const description = companyDescription(company, language);
  const long = (description?.length ?? 0) > 280;

  return (
    <RecordLayout
      backdrop={{ ambient: companyAmbient(company) }}
      header={
        <CompanyRecordHeader
          company={company}
          context={context}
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
      }
      aside={
        company.representatives.length > 0 || company.challenges.length > 0 ? (
          <PropertyList title={company.name}>
            {company.challenges.length > 0 && (
              <Property label={t(company.challenges.length === 1 ? "challenge" : "challenges")}>
                <ul className="min-w-0 flex-1 space-y-1">
                  {company.challenges.map((challenge) => (
                    <li key={challenge.id}>
                      <Link
                        href={`/challenge/${challenge.id}`}
                        className="wrap-anywhere hover:underline"
                      >
                        {challenge.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </Property>
            )}
            {company.representatives.length > 0 && (
              <Property label={t("companyRepresentatives")}>
                <ul className="min-w-0 flex-1 space-y-1.5">
                  {company.representatives.map((person) => (
                    <li key={person.userId} className="flex min-w-0 items-center gap-2">
                      <UserAvatar
                        userId={person.userId}
                        name={person.name}
                        image={person.avatarUrl}
                        className="size-6"
                        decorative
                      />
                      <Link
                        href={`/people/${person.userId}?company=${company.id}`}
                        className="min-w-0 wrap-anywhere hover:underline"
                      >
                        {person.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </Property>
            )}
          </PropertyList>
        ) : undefined
      }
    >
      <AlertModal
        open={removing}
        onOpenChange={setRemoving}
        title={t("diaryRemoveTitle")}
        description={company.name}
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
              className="p-0"
              aria-expanded={expanded}
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? t("showLess") : t("more")}
            </Button>
          )}
        </div>
      )}
      <ActivitySection
        title={t(company.activities.length === 1 ? "activity" : "activities")}
        activities={company.activities}
        timeZone={event?.timezone}
      />
    </RecordLayout>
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
