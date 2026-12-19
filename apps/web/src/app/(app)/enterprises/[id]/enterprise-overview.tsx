"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { TrophyIcon } from "@phosphor-icons/react/dist/csr/Trophy";
import Link from "next/link";
import { EmptyState } from "@/components/common/empty-state";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { SectionRecords } from "@/components/common/section-records";
import { FaqItemsDisplay, type SponsorFaqResponse } from "@/components/common/sponsor-faq";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { useLiveQuery } from "@/hooks/use-live-query";
import { api } from "@/lib/api";
import { type Challenge, challengeState, textForDisplay } from "@/lib/challenges";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { sponsorLogisticsHref } from "@/lib/sponsor-logistics";
import type { Enterprise } from "../shared";
import { useCompanyPending } from "./company-data";
import { PendingSection } from "./company-pending";
import { EnterpriseTalks } from "./enterprise-talks";

const STATE_TONE: Record<ReturnType<typeof challengeState>, "success" | "warning" | "neutral"> = {
  public: "success",
  scheduled: "warning",
  draft: "neutral",
};

/**
 * What the company has for the event and what each part still needs, its
 * people, and the FAQ for its reps or the tags for staff (H58, H73).
 */
export function EnterpriseOverview({
  enterprise,
  canManage,
  members,
  tags,
}: {
  enterprise: Enterprise;
  canManage: boolean;
  members: React.ReactNode;
  tags?: React.ReactNode;
}) {
  const { t } = useLocale();
  const { challenges, merch, talks, items: pending } = useCompanyPending(enterprise.id, canManage);
  const scopedHref = (tab: Parameters<typeof sponsorLogisticsHref>[0]) =>
    sponsorLogisticsHref(tab, canManage ? enterprise.id : undefined);

  const faq = useLiveQuery(
    async () => (await api.get<SponsorFaqResponse>("/api/sponsor-faq")).items,
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["sponsor-faq"], enabled: !canManage },
  );

  // Source order is the narrow layout; `lg` moves the middle block to a side column.
  return (
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-12">
      <div className="min-w-0 space-y-10">
        <PendingSection items={pending} />
        <PageSection prominent title={t("challenges")}>
          <SectionRecords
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
                  <ChallengeEntry key={challenge.id} challenge={challenge} canManage={canManage} />
                ))}
              </RowList>
            )}
          </SectionRecords>
          <Button asChild variant="link" size="sm" className="px-0">
            <Link href={scopedHref("challenges")}>{t("summaryAllChallenges")}</Link>
          </Button>
        </PageSection>
        <EnterpriseTalks enterprise={enterprise} canManage={canManage} query={talks} />
      </div>

      <div className="min-w-0 space-y-10 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <PageSection prominent title={t("sponsorMerch")}>
          <SectionRecords
            query={merch}
            failure={t("merchLoadError")}
            empty={<EmptyState inline className="py-3" title={t("merchEmpty")} />}
          >
            {(rows) => (
              <RowList>
                {rows.map((row) => {
                  return (
                    <PageRow
                      key={row.id}
                      href={null}
                      title={row.item}
                      trailing={t(row.location === "stand" ? "merchStand" : "merchTotebag")}
                    />
                  );
                })}
              </RowList>
            )}
          </SectionRecords>
          <Button asChild variant="link" size="sm" className="px-0">
            <Link href={scopedHref("merch")}>
              {t(merch.data?.length === 0 ? "merchAdd" : "summaryManageMerch")}
            </Link>
          </Button>
        </PageSection>
        {members}
      </div>

      <div className="min-w-0 space-y-10 lg:col-start-1 lg:row-start-2">
        {tags}
        {!canManage && (faq.error || faq.data?.length) ? (
          <PageSection prominent title={t("sponsorFaq")}>
            <SectionRecords query={faq} failure={t("couldNotLoadSponsorFaq")} empty={null}>
              {(items) => <FaqItemsDisplay items={items} />}
            </SectionRecords>
          </PageSection>
        ) : null}
      </div>
    </div>
  );
}

function ChallengeEntry({ challenge, canManage }: { challenge: Challenge; canManage: boolean }) {
  const { t, language } = useLocale();
  const href = `/challenges/${challenge.id}`;
  const state = challengeState(challenge);
  const prizes = challenge.prizes ?? [];
  // H45: the organisation reveals challenges, so a representative's draft is simply hidden.
  const stateLabel: MessageKey =
    state === "draft" && !canManage ? "hiddenOption" : `challengeState_${state}`;

  return (
    <div className="pb-2">
      <PageRow
        prominent
        href={href}
        title={textForDisplay(challenge.title, language)}
        subtitle={textForDisplay(challenge.description, language)}
        trailing={<StatusBadge tone={STATE_TONE[state]}>{t(stateLabel)}</StatusBadge>}
      />
      {prizes.length > 0 && (
        <ul
          aria-label={t("prizesLabel")}
          className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm"
        >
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
  );
}
