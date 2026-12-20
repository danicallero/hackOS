"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { PageSection } from "@/components/common/page-section";
import { SectionRecords } from "@/components/common/section-records";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { FaqItemsDisplay, type SponsorFaqResponse } from "@/components/common/sponsor-faq";
import { useLiveQuery } from "@/hooks/use-live-query";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { Enterprise } from "../shared";
import { useCompanyPending } from "./company-data";
import { PendingSections } from "./company-pending";

type RecordsQuery = { data: unknown[] | null; error: unknown; refetch: () => unknown };

/**
 * Each thing the company prepares for the event with where to do it, its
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
  const { challenges, merch, talks, items } = useCompanyPending(enterprise.id, canManage);
  const sources: { query: RecordsQuery; message: string }[] = [
    { query: challenges, message: t("couldNotLoadChallenges") },
    { query: merch, message: t("merchLoadError") },
    { query: talks, message: t("couldNotLoadSchedule") },
  ];
  const failure = sources.find(({ query }) => query.error && query.data === null);

  const faq = useLiveQuery(
    async () => (await api.get<SponsorFaqResponse>("/api/sponsor-faq")).items,
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["sponsor-faq"], enabled: !canManage },
  );

  // Source order is the narrow layout; `lg` moves the members to a side column.
  return (
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-12">
      <div className="min-w-0 space-y-10">
        {items ? (
          <PendingSections items={items} />
        ) : (
          <PageSection prominent title={t("challenges")}>
            {failure ? (
              <SectionRecords query={failure.query} failure={failure.message} empty={null}>
                {() => null}
              </SectionRecords>
            ) : (
              <SkeletonRegion>
                <SkeletonRows rows={2} meta />
              </SkeletonRegion>
            )}
          </PageSection>
        )}
      </div>

      <div className="min-w-0 space-y-10 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        {members}
      </div>

      <div className="min-w-0 space-y-10 lg:col-start-1 lg:row-start-2">
        {tags}
        {!canManage && (faq.error || faq.data?.length) ? (
          <PageSection prominent title={t("sponsorFaq")}>
            <SectionRecords query={faq} failure={t("couldNotLoadSponsorFaq")} empty={null}>
              {(rows) => <FaqItemsDisplay items={rows} />}
            </SectionRecords>
          </PageSection>
        ) : null}
      </div>
    </div>
  );
}
