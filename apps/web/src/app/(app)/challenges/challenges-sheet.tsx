"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { useRouter } from "next/navigation";
import { useCallback, useMemo } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { ContextualError } from "@/components/common/contextual-error";
import { PageInstructions } from "@/components/common/page-instructions";
import { type SponsorPage, SponsorPageSettings } from "@/components/common/sponsor-page-settings";
import { inScope, type SheetScope, scopeFirst } from "@/components/common/sponsor-sheet/scope";
import { SponsorSheet } from "@/components/common/sponsor-sheet/sponsor-sheet";
import type { SheetCompany } from "@/components/common/sponsor-sheet/types";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { useViewedEditionKey } from "@/hooks/use-editions";
import { useLiveQuery } from "@/hooks/use-live-query";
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
import {
  type ChallengeDraft,
  type ChallengePatch,
  type ChallengeRow,
  challengeColumns,
  challengeTitle,
} from "./challenge-columns";

/** H44/H71: challenges and prizes as an embeddable sheet; the host supplies layout and heading. */
export function ChallengesSheet({
  scope,
  companyId,
  header,
}: {
  scope: SheetScope;
  companyId?: number;
  header?: (actions: React.ReactNode, create: React.ReactNode) => React.ReactNode;
}) {
  const router = useRouter();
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
    // H71: with sharing on, a representative reads their own companies before the others'.
    const own = new Set(readsOthers ? challenges.map((c) => c.enterprise_id) : []);
    return scopeFirst(
      scope,
      [...byId]
        .map(([id, name]) => ({ id, name }))
        .sort(
          (a, b) => Number(own.has(b.id)) - Number(own.has(a.id)) || a.name.localeCompare(b.name),
        ),
    );
  }, [enterprises.data, rows, scope, readsOthers, challenges]);
  const writable = (row: ChallengeRow) => ownIds.has(row.id) && inScope(scope, row.enterpriseId);

  const save = useCallback(
    async (row: ChallengeRow, patch: ChallengePatch) => {
      const updated = await api.patch<Challenge>(`/api/challenges/${row.id}`, patch);
      // Only the saved field: a slower sibling response must not undo a later edit.
      const saved: Partial<Challenge> = { observations: updated.observations };
      const current = peekServerState<{ challenges: Challenge[] }>(resource.key);
      if (!current) return;
      writeServerState(resource.key, {
        challenges: current.challenges.map((c) => (c.id === row.id ? { ...c, ...saved } : c)),
      });
    },
    [resource.key],
  );

  if (!canSee)
    return (
      <>
        {header?.(null, null)}
        <AccessDenied ask={t("challengesAccessDeniedDesc")} />
      </>
    );

  const sharingError = sharing.data === null ? sharing.error : null;
  const loadError = error && (data === null || isNotFoundError(error)) ? error : null;
  const transient = (err: unknown) =>
    !(err instanceof ApiError) || err.status === 429 || err.status >= 500;
  return (
    <SponsorSheet<ChallengeRow, ChallengeDraft>
      id="challenges"
      stack="5xl"
      stackedLabels
      header={header}
      notice={
        <>
          {(stale || sharing.stale) && (
            <StaleDataNotice
              onRetry={() => {
                load();
                sharing.refetch();
              }}
            />
          )}
          {sharingError ? (
            <ContextualError
              message={apiErrorText(sharingError, t, t("sharedChallengesLoadError"))}
              onRetry={transient(sharingError) ? () => sharing.refetch() : undefined}
            />
          ) : null}
          {sharing.data && (
            <PageInstructions
              page="challenges"
              body={sharing.data.settings.body}
              dueDate={sharing.data.settings.dueDate}
            />
          )}
        </>
      }
      failure={
        loadError ? (
          <ContextualError
            message={apiErrorText(loadError, t, t("couldNotLoadChallenges"))}
            onRetry={transient(loadError) ? () => load() : undefined}
          />
        ) : undefined
      }
      actions={
        sharing.data && (
          <>
            <SponsorPageSettings
              page="challenges"
              settings={sharing.data.settings}
              canManage={canManage}
              onChange={(settings) =>
                writeServerState(sharingKey, { others: sharing.data?.others ?? [], settings })
              }
            />
          </>
        )
      }
      searchLabel={t("searchChallengesPlaceholder")}
      searchText={(value) =>
        "description" in value
          ? [
              value.title,
              value.description,
              value.observations,
              value.prizes?.map((prize) => prize.name).join(" "),
            ]
              .map((text) => textForSearch(text))
              .join(" ")
          : `${value.title} ${value.observations}`
      }
      companyId={companyId}
      columns={challengeColumns({ t, language, save })}
      companyLabel={t("colEnterprise")}
      companies={companies}
      rows={rows}
      loading={loading}
      emptyTitle={t("noChallengesYetTitle")}
      writable={writable}
      rowName={(row) => challengeTitle(row, language) || textForDisplay(row.title, language)}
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
              }),
              // An untitled challenge is named after its company (H44).
              ready: () => true,
              dirty: (draft) => Boolean(draft.title || draft.observations),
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
      openRecord={(row, canEdit) => {
        if (canEdit) router.push(`/challenges/${row.id}`);
        return canEdit;
      }}
    />
  );
}
