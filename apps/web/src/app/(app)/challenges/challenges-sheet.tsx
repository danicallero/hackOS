"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { EyeIcon } from "@phosphor-icons/react/dist/csr/Eye";
import { EyeSlashIcon } from "@phosphor-icons/react/dist/csr/EyeSlash";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { ContextualError } from "@/components/common/contextual-error";
import type { FilterDefinition } from "@/components/common/filter-menu";
import { type SponsorPage, SponsorPageSettings } from "@/components/common/sponsor-page-settings";
import { inScope, type SheetScope, scopeFirst } from "@/components/common/sponsor-sheet/scope";
import { SponsorSheet } from "@/components/common/sponsor-sheet/sponsor-sheet";
import type { SheetCompany } from "@/components/common/sponsor-sheet/types";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { Button } from "@/components/ui/button";
import { useViewedEditionKey } from "@/hooks/use-editions";
import { useLiveQuery } from "@/hooks/use-live-query";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { useServerResource } from "@/hooks/use-server-resource";
import { ApiError, api, isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import {
  type Challenge,
  canAccessSponsorWorkspace,
  type SharedChallenge,
  textForDisplay,
  textForSearch,
} from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";
import { challengesResource, enterprisesResource, fetchListResource } from "@/lib/list-resources";
import { peekServerState, writeServerState } from "@/lib/server-state";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";
import {
  type ChallengeDraft,
  type ChallengePatch,
  type ChallengeRow,
  challengeColumns,
  challengeTitle,
} from "./challenge-columns";

/** H44/H71: challenges and prizes as an embeddable sheet; the host supplies layout and heading. */
export function ChallengesSheet({ scope, companyId }: { scope: SheetScope; companyId?: number }) {
  const { t, language } = useLocale();
  const { canAny, me } = useSessionContext();
  const canAdmin = canAny(
    CAPABILITIES.SPONSORS_MANAGE,
    CAPABILITIES.QUEUE_ADMIN,
    CAPABILITIES.CHALLENGES_MANAGE,
  );
  const canSee = canAccessSponsorWorkspace(canAdmin, Boolean(me?.isSponsorRep));
  const canManage = canAny(CAPABILITIES.SPONSORS_MANAGE);
  const readsEnterprises = canAny(CAPABILITIES.SPONSORS_MANAGE, CAPABILITIES.QUEUE_ADMIN);
  const readsOthers = !canAdmin && Boolean(me?.isSponsorRep);
  const edition = useViewedEditionKey();
  const resource = challengesResource(canAdmin);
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
  const enterprises = useServerResource(
    enterprisesResource.key,
    (signal) => fetchListResource<{ enterprises: SheetCompany[] }>(enterprisesResource, signal),
    { enabled: readsEnterprises },
  );
  const challenges = useMemo(() => data?.challenges ?? [], [data]);
  const rows = useMemo<ChallengeRow[]>(
    () => [
      ...challenges.map((c) => ({
        ...c,
        enterpriseId: c.enterprise_id ?? 0,
        enterpriseName: c.enterprise_name,
      })),
      ...(sharing.data?.others ?? []).map((c) => ({ ...c, available_from: null })),
    ],
    [challenges, sharing.data],
  );
  const ownIds = useMemo(() => new Set(challenges.map((c) => c.id)), [challenges]);
  const companies = useMemo(() => {
    const byId = new Map<number, string>();
    for (const company of enterprises.data?.enterprises ?? []) byId.set(company.id, company.name);
    for (const row of rows) byId.set(row.enterpriseId, row.enterpriseName ?? "");
    return scopeFirst(
      scope,
      [...byId].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
    );
  }, [enterprises.data, rows, scope]);
  const [visibility, setVisibility] = usePersistedState<string[]>("challenges-list:visibility", []);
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

  const writable = (row: ChallengeRow) => ownIds.has(row.id) && inScope(scope, row.enterpriseId);

  const save = useCallback(
    async (row: ChallengeRow, patch: ChallengePatch) => {
      const updated = await api.patch<Challenge>(`/api/challenges/${row.id}`, patch);
      // Only the saved fields: a slower sibling response must not undo a later edit.
      const saved: Partial<Challenge> = {
        ...(patch.titleI18n && {
          title: updated.title_i18n ?? updated.title,
          title_i18n: updated.title_i18n,
        }),
        ...(patch.observations !== undefined && { observations: updated.observations }),
        ...(patch.prizeObservations !== undefined && {
          prize_observations: updated.prize_observations,
        }),
      };
      const current = peekServerState<{ challenges: Challenge[] }>(resource.key);
      if (!current) return;
      writeServerState(resource.key, {
        challenges: current.challenges.map((c) => (c.id === row.id ? { ...c, ...saved } : c)),
      });
    },
    [resource.key],
  );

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

  if (!canSee) return <AccessDenied ask={t("challengesAccessDeniedDesc")} />;

  const sharingError = sharing.data === null ? sharing.error : null;
  const loadError = error && (data === null || isNotFoundError(error)) ? error : null;
  const bulk = canAdmin && scope === "all";
  const transient = (err: unknown) =>
    !(err instanceof ApiError) || err.status === 429 || err.status >= 500;
  const filters: FilterDefinition[] = [
    {
      id: "visibility",
      label: t("colVisibility"),
      icon: EyeIcon,
      type: "multiple",
      value: visibility,
      onChange: setVisibility,
      options: (["visible", "hidden"] as const).map((value) => ({
        value,
        label: t(value === "visible" ? "visibleLabel" : "hiddenOption"),
        count: rows.filter((row) => row.visibility === value).length,
      })),
    },
  ];

  return (
    <SponsorSheet<ChallengeRow, ChallengeDraft>
      id="challenges"
      stack="5xl"
      stackedLabels
      notice={
        (stale || sharing.stale) && (
          <StaleDataNotice
            onRetry={() => {
              load();
              sharing.refetch();
            }}
          />
        )
      }
      failure={
        loadError ? (
          <ContextualError
            message={apiErrorText(loadError, t, t("couldNotLoadChallenges"))}
            onRetry={transient(loadError) ? () => load() : undefined}
          />
        ) : undefined
      }
      settings={
        <>
          {sharing.data && (
            <SponsorPageSettings
              page="challenges"
              settings={sharing.data.settings}
              canManage={canManage}
              onChange={(settings) =>
                writeServerState(sharingKey, { others: sharing.data?.others ?? [], settings })
              }
            />
          )}
          {sharingError ? (
            <ContextualError
              message={apiErrorText(sharingError, t, t("sharedChallengesLoadError"))}
              onRetry={transient(sharingError) ? () => sharing.refetch() : undefined}
            />
          ) : null}
        </>
      }
      searchLabel={t("searchChallengesPlaceholder")}
      searchText={(value) =>
        "description" in value
          ? [
              value.title,
              value.description,
              value.criteria,
              value.observations,
              value.prize_observations,
              value.prizes?.map((prize) => prize.name).join(" "),
            ]
              .map((text) => textForSearch(text))
              .join(" ")
          : `${value.title} ${value.observations}`
      }
      filters={filters}
      passes={(value) =>
        visibility.length === 0 ||
        // A new challenge starts hidden.
        visibility.includes("visibility" in value ? (value.visibility ?? "") : "hidden")
      }
      onClearFilters={() => setVisibility([])}
      companyId={companyId}
      columns={challengeColumns({ t, language, canEditPublished: canAdmin, save })}
      companyLabel={t("colEnterprise")}
      companies={companies}
      rows={rows}
      loading={loading}
      emptyTitle={t("noChallengesYetTitle")}
      writable={writable}
      rowName={(row) => challengeTitle(row, language) || textForDisplay(row.title)}
      selection={
        bulk
          ? {
              ids: selectedIds,
              onChange: setSelectedIds,
              selectable: writable,
              rowLabel: (row) => t("sheetSelectRow", { name: challengeTitle(row, language) }),
              allLabel: t("selectAll"),
            }
          : undefined
      }
      toolbarActions={
        bulk && selectedIds.size > 0 ? (
          <>
            <span className="text-muted-foreground text-sm">
              {t("selectedCount", { count: selectedIds.size })}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={bulkBusy}
              loading={bulkBusy}
              onClick={() => bulkVisibility(true)}
            >
              <EyeIcon aria-hidden="true" className="size-4" />
              {t("makeVisible")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={bulkBusy}
              loading={bulkBusy}
              onClick={() => bulkVisibility(false)}
            >
              <EyeSlashIcon aria-hidden="true" className="size-4" />
              {t("hide")}
            </Button>
          </>
        ) : undefined
      }
      add={
        canAdmin && readsEnterprises
          ? {
              label: t("newChallenge"),
              companies: companies.filter(
                (company) => company.id > 0 && inScope(scope, company.id),
              ),
              empty: (enterpriseId) => ({
                enterpriseId,
                title: "",
                observations: "",
                prizeObservations: "",
              }),
              // An untitled challenge is named after its company (H44).
              ready: () => true,
              dirty: (draft) =>
                Boolean(draft.title || draft.observations || draft.prizeObservations),
              create: async ({ title, ...draft }) => {
                const name = title.trim();
                await api.post("/api/challenges", {
                  ...draft,
                  ...(name && { titleI18n: { en: name, es: name, gl: name } }),
                });
                await load();
              },
              errorMessage: t("sponsorPageSaveError"),
              errorTitle: () => t("newChallenge"),
              insertLabel: (company) => t("challengeAddFor", { company }),
            }
          : undefined
      }
      detailFooter={(row, canEdit) =>
        canEdit && (
          <Button asChild>
            <Link href={`/challenges/${row.id}`}>{t("editChallenge")}</Link>
          </Button>
        )
      }
    />
  );
}
