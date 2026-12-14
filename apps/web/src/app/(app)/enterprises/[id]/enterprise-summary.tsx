"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { StorefrontIcon } from "@phosphor-icons/react/dist/csr/Storefront";
import { ToteIcon } from "@phosphor-icons/react/dist/csr/Tote";
import { TrophyIcon } from "@phosphor-icons/react/dist/csr/Trophy";
import Link from "next/link";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { FaqItemsDisplay, type SponsorFaqResponse } from "@/components/common/sponsor-faq";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useLiveQuery } from "@/hooks/use-live-query";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import {
  type Challenge,
  challengeNextAction,
  challengeState,
  filterChallengesForEnterprise,
  textForDisplay,
} from "@/lib/challenges";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { sponsorLogisticsHref } from "@/lib/sponsor-logistics";
import type { Enterprise } from "../shared";

type NextAction = NonNullable<ReturnType<typeof challengeNextAction>>;

const ACTION_COPY: Record<NextAction, MessageKey> = {
  addDescription: "nextActionChallengeDescription",
  addCriteria: "nextActionChallengeCriteria",
  addPrize: "nextActionChallengePrize",
  addJudgingCriterion: "nextActionChallengeJudging",
  schedulePublish: "nextActionChallengePublish",
};

const ACTION_TAB: Partial<Record<NextAction, string>> = {
  addJudgingCriterion: "judging",
  schedulePublish: "publish",
};

const STATE_TONE: Record<ReturnType<typeof challengeState>, "success" | "warning" | "neutral"> = {
  public: "success",
  scheduled: "warning",
  draft: "neutral",
};

interface MerchRow {
  id: number;
  enterpriseId: number;
  location: "totebag" | "stand";
  item: string;
}

/** The company's challenges and merchandising, with what each still needs, and the FAQ (H58, H73). */
export function EnterpriseSummaryTab({
  enterprise,
  canManage,
}: {
  enterprise: Enterprise;
  canManage: boolean;
}) {
  const { t } = useLocale();
  // Managers read every company's records; a rep reads only their own (H43, H55).
  const challenges = useLiveQuery(
    async () => {
      const res = await api.get<{ challenges: Challenge[] }>(
        canManage ? "/api/challenges" : "/api/challenges/mine",
      );
      return filterChallengesForEnterprise(res.challenges, enterprise.name);
    },
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["enterprise", enterprise.id, "challenges", canManage ? "all" : "mine"] },
  );
  const merch = useLiveQuery(
    async () => {
      const res = await api.get<{ items: MerchRow[] }>("/api/sponsor-merch");
      return res.items.filter((row) => row.enterpriseId === enterprise.id);
    },
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["enterprise", enterprise.id, "summary", "merch"] },
  );

  const faq = useLiveQuery(
    async () => (await api.get<SponsorFaqResponse>("/api/sponsor-faq")).items,
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["sponsor-faq"], enabled: !canManage },
  );

  return (
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-12">
      <PageSection title={t("challenges")}>
        <Records
          query={challenges}
          failure={t("couldNotLoadChallenges")}
          empty={
            <EmptyState
              inline
              className="py-3"
              title={t("noChallengesYetTitle")}
              description={canManage ? undefined : t("noChallengeAssignedYet")}
            />
          }
        >
          {(rows) => (
            <RowList>
              {rows.map((challenge) => (
                <ChallengeEntry key={challenge.id} challenge={challenge} />
              ))}
            </RowList>
          )}
        </Records>
        <Button asChild variant="link" size="sm" className="px-0">
          <Link href={sponsorLogisticsHref("challenges", canManage ? enterprise.id : undefined)}>
            {t("summaryAllChallenges")}
          </Link>
        </Button>
      </PageSection>

      <PageSection title={t("sponsorMerch")}>
        <Records
          query={merch}
          failure={t("merchLoadError")}
          empty={<EmptyState inline className="py-3" title={t("merchEmpty")} />}
        >
          {(rows) => (
            <RowList>
              {rows.map((row) => {
                const Icon = row.location === "stand" ? StorefrontIcon : ToteIcon;
                return (
                  <PageRow
                    key={row.id}
                    href={null}
                    title={row.item}
                    leading={
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Icon aria-hidden="true" className="size-4" />
                      </span>
                    }
                    trailing={t(row.location === "stand" ? "merchStand" : "merchTotebag")}
                  />
                );
              })}
            </RowList>
          )}
        </Records>
        <Button asChild variant="link" size="sm" className="px-0">
          <Link href={sponsorLogisticsHref("merch", canManage ? enterprise.id : undefined)}>
            {t(merch.data?.length === 0 ? "merchAdd" : "summaryManageMerch")}
          </Link>
        </Button>
      </PageSection>

      {!canManage && (faq.error || faq.data?.length) ? (
        <div className="min-w-0 lg:col-span-2">
          <PageSection title={t("sponsorFaq")}>
            <Records query={faq} failure={t("couldNotLoadSponsorFaq")} empty={null}>
              {(items) => <FaqItemsDisplay items={items} />}
            </Records>
          </PageSection>
        </div>
      ) : null}
    </div>
  );
}

function ChallengeEntry({ challenge }: { challenge: Challenge }) {
  const { t, language } = useLocale();
  const href = `/challenges/${challenge.id}`;
  const state = challengeState(challenge);
  const next = challengeNextAction(challenge);
  const tab = next ? ACTION_TAB[next] : undefined;
  const prizes = challenge.prizes ?? [];

  return (
    <div className="pb-2">
      <PageRow
        prominent
        href={href}
        title={textForDisplay(challenge.title, language)}
        subtitle={textForDisplay(challenge.description, language)}
      />
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <StatusBadge tone={STATE_TONE[state]} className="capitalize">
          {t(`challengeState_${state}` as MessageKey)}
        </StatusBadge>
        {prizes.length > 0 && (
          <ul aria-label={t("prizesLabel")} className="contents">
            {prizes.map((prize, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: prizes carry no id and may share a name
              <li key={index} className="flex min-w-0 items-start gap-1.5">
                <TrophyIcon
                  aria-hidden="true"
                  weight="fill"
                  className="mt-0.5 size-4 shrink-0 text-primary"
                />
                <span className="min-w-0 wrap-anywhere">{prize.name}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {next && (
        <Button asChild size="sm" variant="link" className="mt-1 px-0">
          <Link href={tab ? `${href}?tab=${tab}` : href}>{t(ACTION_COPY[next])}</Link>
        </Button>
      )}
    </div>
  );
}

function Records<T>({
  query,
  failure,
  empty,
  children,
}: {
  query: { data: T[] | null; error: unknown; refetch: () => unknown };
  failure: string;
  empty: React.ReactNode;
  children: (rows: T[]) => React.ReactNode;
}) {
  const { t } = useLocale();
  const { data, error, refetch } = query;
  if (data === null) {
    if (!error) return <Skeleton className="h-24 w-full" />;
    const transient = !(error instanceof ApiError) || error.status === 429 || error.status >= 500;
    return (
      <ContextualError
        message={apiErrorText(error, t, failure)}
        onRetry={transient ? () => void refetch() : undefined}
      />
    );
  }
  return data.length === 0 ? empty : children(data);
}
