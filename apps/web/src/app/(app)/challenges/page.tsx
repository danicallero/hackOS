"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { EyeIcon } from "@phosphor-icons/react/dist/csr/Eye";
import { EyeSlashIcon } from "@phosphor-icons/react/dist/csr/EyeSlash";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { ContextualError } from "@/components/common/contextual-error";
import { type Column, DataTable } from "@/components/common/data-table";
import { PageHeader } from "@/components/common/page-header";
import { PageInstructions } from "@/components/common/page-instructions";
import { PageLayout } from "@/components/common/page-layout";
import { RevealCell, VisibilityBadge } from "@/components/common/publication-status";
import { type SponsorPage, SponsorPageSettings } from "@/components/common/sponsor-page-settings";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { Button } from "@/components/ui/button";
import { useViewedEditionKey } from "@/hooks/use-editions";
import { useLiveQuery } from "@/hooks/use-live-query";
import { ApiError, api, isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import {
  type Challenge,
  canAccessSponsorWorkspace,
  type SharedChallenge,
  textForDisplay,
  textForSearch,
} from "@/lib/challenges";
import { type Translate, useLocale } from "@/lib/i18n";
import { challengesResource, fetchListResource } from "@/lib/list-resources";
import { writeServerState } from "@/lib/server-state";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";

type ChallengeRow = Pick<
  Challenge,
  "id" | "title" | "description" | "criteria" | "prizes" | "enterprise_name" | "available_from"
> & {
  /** Absent on another company's challenge (H71). */
  visibility?: Challenge["visibility"];
};

function prizeNames(challenge: ChallengeRow): string {
  return (challenge.prizes ?? []).map((prize) => prize.name).join(", ");
}

function buildColumns(t: Translate): Column<ChallengeRow>[] {
  return [
    {
      id: "title",
      header: t("colChallenge"),
      sortValue: (c) => textForDisplay(c.title).toLowerCase(),
      cell: (c) => <span className="font-medium">{textForDisplay(c.title)}</span>,
    },
    {
      id: "enterprise",
      header: t("colEnterprise"),
      sortValue: (c) => (c.enterprise_name ?? "").toLowerCase(),
      cell: (c) =>
        c.enterprise_name ? (
          <span className="text-muted-foreground text-sm">{c.enterprise_name}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      id: "prizes",
      header: t("colPrizes"),
      sortValue: (c) => prizeNames(c).toLowerCase(),
      cell: (c) => (
        <span className="text-muted-foreground text-sm wrap-anywhere">{prizeNames(c) || "—"}</span>
      ),
    },
    {
      id: "visibility",
      header: t("colVisibility"),
      sortValue: (c) => c.visibility ?? "",
      cell: (c) =>
        c.visibility ? (
          <VisibilityBadge visibility={c.visibility} />
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      id: "reveal",
      header: t("colReveal"),
      sortValue: (c) => c.available_from ?? "",
      cell: (c) =>
        c.visibility ? (
          <RevealCell visibility={c.visibility} availableFrom={c.available_from} />
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
  ];
}

export default function ChallengesPage() {
  const router = useRouter();
  const { t } = useLocale();
  const { canAny, me } = useSessionContext();
  const canAdmin = canAny(CAPABILITIES.SPONSORS_MANAGE, CAPABILITIES.QUEUE_ADMIN);
  const canSee = canAccessSponsorWorkspace(canAdmin, Boolean(me?.isSponsorRep));
  const canManage = canAny(CAPABILITIES.SPONSORS_MANAGE);
  const readsOthers = !canAdmin && Boolean(me?.isSponsorRep);
  const edition = useViewedEditionKey();
  const columns = useMemo(() => buildColumns(t), [t]);
  const resource = challengesResource(canAdmin);
  // Soft, in-place refresh when another admin creates/edits a challenge
  // elsewhere. A failed background refetch keeps the list and selection (#1012).
  const {
    data,
    error,
    loading,
    stale,
    refetch: load,
  } = useLiveQuery(
    (signal) => fetchListResource<{ challenges: Challenge[] }>(resource, signal),
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: resource.key, enabled: canSee },
  );
  const sharingKey = ["challenges", "sharing", edition, readsOthers];
  const sharing = useLiveQuery(
    async (signal) => {
      const settings = await api.get<SponsorPage>("/api/sponsor-pages/challenges", { signal });
      const others =
        readsOthers && settings.shared
          ? (
              await api.get<{ challenges: SharedChallenge[] }>("/api/sponsor-challenges", {
                signal,
              })
            ).challenges
          : [];
      return { settings, others };
    },
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: sharingKey, enabled: canManage || Boolean(me?.isSponsorRep) },
  );
  const challenges = useMemo(() => data?.challenges ?? [], [data]);
  const sharedIds = useMemo(() => new Set(sharing.data?.others.map((c) => c.id)), [sharing.data]);
  const rows = useMemo<ChallengeRow[]>(
    () => [
      ...challenges,
      ...(sharing.data?.others ?? []).map((c) => ({
        ...c,
        enterprise_name: c.enterpriseName,
        available_from: null,
      })),
    ],
    [challenges, sharing.data],
  );
  const sharingError = sharing.data === null ? sharing.error : null;
  const loadError =
    error && (data === null || isNotFoundError(error))
      ? apiErrorText(error, t, t("couldNotLoadChallenges"))
      : null;
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  // Keep the admin's selection across live refreshes; drop deleted rows (#1012).
  const [syncedData, setSyncedData] = useState(data);
  if (data !== syncedData) {
    setSyncedData(data);
    const remaining = new Set(challenges.map((c) => String(c.id)));
    setSelectedIds((current) => {
      const next = new Set([...current].filter((id) => remaining.has(id)));
      return next.size === current.size ? current : next;
    });
  }

  const bulkVisibility = useCallback(
    async (visible: boolean) => {
      const ids = [...selectedIds].map(Number);
      if (ids.length === 0) return;
      setBulkBusy(true);
      try {
        await api.post("/api/challenges/visibility", { ids, visible });
        toast.success(
          visible
            ? ids.length === 1
              ? t("madeVisibleOne", { count: ids.length })
              : t("madeVisibleOther", { count: ids.length })
            : ids.length === 1
              ? t("hidCountOne", { count: ids.length })
              : t("hidCountOther", { count: ids.length }),
          { compactTitle: t("toastChallengeVisibility") },
        );
        setSelectedIds(new Set());
        load();
      } catch (err) {
        toast.error(
          apiErrorText(err, t, t("couldNotUpdateVisibility")),
          t("toastChallengeVisibility"),
        );
      } finally {
        setBulkBusy(false);
      }
    },
    [selectedIds, load, t],
  );

  if (!canSee) {
    return <AccessDenied ask={t("challengesAccessDeniedDesc")} />;
  }

  return (
    <PageLayout>
      {(stale || sharing.stale) && (
        <StaleDataNotice
          onRetry={() => {
            load();
            sharing.refetch();
          }}
        />
      )}
      <PageHeader
        title={canAdmin || sharedIds.size > 0 ? t("challenges") : t("myChallenges")}
        secondaryActions={
          sharing.data && (
            <SponsorPageSettings
              page="challenges"
              settings={sharing.data.settings}
              canManage={canManage}
              onChange={(settings) =>
                writeServerState(sharingKey, { others: sharing.data?.others ?? [], settings })
              }
            />
          )
        }
        primaryAction={
          canAdmin ? (
            <Button onClick={() => router.push("/challenges/new")}>
              <PlusIcon aria-hidden="true" className="size-4" />
              {t("newChallenge")}
            </Button>
          ) : undefined
        }
      />

      {sharing.data && <PageInstructions page="challenges" body={sharing.data.settings.body} />}
      {sharingError ? (
        <ContextualError
          message={apiErrorText(sharingError, t, t("sharedChallengesLoadError"))}
          onRetry={
            !(sharingError instanceof ApiError) ||
            sharingError.status === 429 ||
            sharingError.status >= 500
              ? () => sharing.refetch()
              : undefined
          }
        />
      ) : null}

      <DataTable
        columns={columns}
        data={rows}
        getRowId={(c) => String(c.id)}
        stateKey="challenges-list"
        getRowHref={(c) =>
          sharedIds.has(c.id) ? `/challenges/shared/${c.id}` : `/challenges/${c.id}`
        }
        getRowLabel={(c) => textForDisplay(c.title)}
        searchable={(c) =>
          `${textForSearch(c.title)} ${textForSearch(c.description)} ${textForSearch(c.criteria)}`
        }
        searchPlaceholder={t("searchChallengesPlaceholder")}
        pageSize={15}
        loading={loading}
        error={loadError ? { message: loadError, onRetry: () => load() } : undefined}
        selectable={canAdmin}
        selectedIds={selectedIds}
        onSelectionChange={setSelectedIds}
        toolbar={
          canAdmin && selectedIds.size > 0 ? (
            <>
              <span className="text-muted-foreground text-sm">
                {t("selectedCount", { count: selectedIds.size })}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={bulkBusy}
                onClick={() => bulkVisibility(true)}
                loading={bulkBusy}
              >
                <EyeIcon aria-hidden="true" className="size-4" />
                {t("makeVisible")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={bulkBusy}
                onClick={() => bulkVisibility(false)}
                loading={bulkBusy}
              >
                <EyeSlashIcon aria-hidden="true" className="size-4" />
                {t("hide")}
              </Button>
            </>
          ) : undefined
        }
        empty={{
          title: t("noChallengesYetTitle"),
          description: canAdmin ? t("createFirstEnterpriseChallenge") : t("noChallengeAssignedYet"),
        }}
      />
    </PageLayout>
  );
}
