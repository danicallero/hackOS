"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import Link from "next/link";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { SectionCard } from "@/components/common/section-card";
import { Spinner } from "@/components/common/spinner";
import { Button } from "@/components/ui/button";
import { useLiveQuery } from "@/hooks/use-live-query";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type Challenge, textForDisplay } from "@/lib/challenges";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";
import type { Enterprise } from "../shared";
import { useEnterpriseChallenges } from "./enterprise-challenges";

type ChallengeGap = "description" | "criteria" | "prizes";

const GAP_COPY: Record<ChallengeGap, MessageKey> = {
  description: "summaryMissingDescription",
  criteria: "summaryMissingCriteria",
  prizes: "summaryMissingPrizes",
};

/** The company-authored challenge content a rep still has to complete (H73). */
export function challengeGaps(challenge: Challenge): ChallengeGap[] {
  const gaps: ChallengeGap[] = [];
  if (!textForDisplay(challenge.description).trim()) gaps.push("description");
  if (!textForDisplay(challenge.criteria).trim()) gaps.push("criteria");
  if (!challenge.prizes || challenge.prizes.length === 0) gaps.push("prizes");
  return gaps;
}

interface MerchRow {
  id: number;
  enterpriseId: number;
  location: "totebag" | "stand";
  item: string;
}

function useEnterpriseMerch(enterpriseId: number, enabled: boolean) {
  return useLiveQuery(
    async () => {
      const res = await api.get<{ items: MerchRow[] }>("/api/sponsor-merch");
      return res.items.filter((row) => row.enterpriseId === enterpriseId);
    },
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    {
      enabled,
      resourceKey: ["enterprise", enterpriseId, "summary", "merch"],
    },
  );
}

/**
 * One record type at a glance. Adding the activities summary later means
 * passing another group of rows here once slots own their activity (H68-H70).
 */
function SummarySection({
  title,
  count,
  href,
  actionLabel,
  loading,
  error,
  errorMessage,
  onRetry,
  empty,
  emptyDescription,
  children,
}: {
  title: string;
  count: number | null;
  href: string;
  actionLabel: string;
  loading: boolean;
  error: unknown;
  errorMessage: string;
  onRetry: () => void;
  empty: string;
  emptyDescription?: string;
  children: React.ReactNode;
}) {
  return (
    <SectionCard
      variant="plain"
      title={title}
      state={count === null ? undefined : <span className="type-meta tabular-nums">{count}</span>}
      action={
        <Button asChild variant="outline" size="sm">
          <Link href={href}>{actionLabel}</Link>
        </Button>
      }
    >
      {error ? (
        <ContextualError message={errorMessage} onRetry={onRetry} />
      ) : loading ? (
        <div className="flex justify-center py-6">
          <Spinner className="size-5" />
        </div>
      ) : count === 0 ? (
        <EmptyState inline title={empty} description={emptyDescription} />
      ) : (
        children
      )}
    </SectionCard>
  );
}

export function EnterpriseSummaryTab({
  enterprise,
  canManage,
}: {
  enterprise: Enterprise;
  canManage: boolean;
}) {
  const { t } = useLocale();
  const { me } = useSessionContext();
  const canViewOwn = canManage || Boolean(me?.isSponsorRep);

  const {
    data: challenges,
    error: challengeError,
    loading: challengesLoading,
    refetch: refetchChallenges,
  } = useEnterpriseChallenges(enterprise, canManage);

  const {
    data: merch,
    error: merchError,
    loading: merchLoading,
    refetch: refetchMerch,
  } = useEnterpriseMerch(enterprise.id, canViewOwn);

  const shownChallengeError = challengeError && challenges === null ? challengeError : null;
  const shownMerchError = merchError && merch === null ? merchError : null;

  return (
    <div className="space-y-8">
      <SummarySection
        title={t("challenges")}
        count={challenges?.length ?? null}
        href="/challenges"
        actionLabel={t("summaryViewAll")}
        loading={challengesLoading}
        error={shownChallengeError}
        errorMessage={apiErrorText(shownChallengeError, t, t("couldNotLoadChallenges"))}
        onRetry={refetchChallenges}
        empty={t("noChallengesYetTitle")}
        emptyDescription={canManage ? undefined : t("noChallengeAssignedYet")}
      >
        <ul className="divide-border divide-y">
          {(challenges ?? []).map((challenge) => {
            const gaps = challengeGaps(challenge);
            return (
              <li key={challenge.id} className="flex flex-col gap-1 py-2.5">
                <Link
                  href={`/challenges/${challenge.id}`}
                  className="text-sm font-medium wrap-break-word hover:underline"
                >
                  {textForDisplay(challenge.title)}
                </Link>
                <p className="text-muted-foreground text-xs text-pretty">
                  {gaps.length === 0
                    ? t("profileCompleteMessage")
                    : gaps.map((gap) => t(GAP_COPY[gap])).join(", ")}
                </p>
              </li>
            );
          })}
        </ul>
      </SummarySection>

      <SummarySection
        title={t("sponsorMerch")}
        count={merch?.length ?? null}
        href="/sponsor-merch"
        actionLabel={t("summaryViewAll")}
        loading={merchLoading}
        error={shownMerchError}
        errorMessage={apiErrorText(shownMerchError, t, t("merchLoadError"))}
        onRetry={refetchMerch}
        empty={t("merchEmpty")}
      >
        <ul className="divide-border divide-y">
          {(merch ?? []).map((row) => (
            <li key={row.id} className="flex items-baseline justify-between gap-3 py-2.5">
              <span className="min-w-0 text-sm font-medium break-words">{row.item}</span>
              <span className="text-muted-foreground shrink-0 text-xs">
                {t(row.location === "stand" ? "merchStand" : "merchTotebag")}
              </span>
            </li>
          ))}
        </ul>
      </SummarySection>
    </div>
  );
}
