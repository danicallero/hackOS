"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { resolveScheduleText } from "@hackos/shared/localized-text";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { ActionGroup } from "@/components/common/action-group";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { SectionRecords } from "@/components/common/section-records";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { FaqItemsDisplay, type SponsorFaqResponse } from "@/components/common/sponsor-faq";
import { useCompanyPending } from "@/components/sponsors/company-data";
import { Button } from "@/components/ui/button";
import { LinkIconButton } from "@/components/ui/link-button";
import { useLiveQuery } from "@/hooks/use-live-query";
import { api } from "@/lib/api";
import { textForDisplay } from "@/lib/challenges";
import type { Enterprise } from "@/lib/enterprises";
import { useLocale } from "@/lib/i18n";
import { sponsorLogisticsHref } from "@/lib/sponsor-logistics";
import { PendingSections } from "./company-pending";

type RecordsQuery = { data: unknown[] | null; error: unknown; refetch: () => Promise<unknown> };

/** H58, H73 */
export function EnterpriseOverview({
  enterprise,
  canManage,
  members,
  tags,
  onEdit,
}: {
  enterprise: Enterprise;
  canManage: boolean;
  members: React.ReactNode;
  tags?: React.ReactNode;
  onEdit: () => void;
}) {
  const { t, language } = useLocale();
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
    { resourceKey: ["sponsor-faq"] },
  );
  const advice = faq.data?.filter((item) => item.kind === "text") ?? [];
  const questions = faq.data?.filter((item) => item.kind === "qa") ?? [];
  const missingDescription = !textForDisplay(
    enterprise.description_i18n ?? enterprise.description ?? "",
    language,
  );
  const talkRows = talks.data?.[0] ?? [];
  const talkHref = sponsorLogisticsHref("schedule", enterprise.id);

  // Source order is the narrow layout; `lg` moves the members to a side column.
  return (
    <div className="grid items-start gap-(--page-section-gap) lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-(--page-section-gap)">
        {items ? (
          <PendingSections items={items} />
        ) : (
          <PageSection prominent title={t("pendingTitle")}>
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
        {talks.data && (
          <PageSection prominent title={t("sponsorScheduleTab")}>
            <RowList>
              {talkRows.length ? (
                talkRows.map(({ slot, activity }) => {
                  const text = activity ? resolveScheduleText(activity, language) : null;
                  return (
                    <PageRow
                      key={slot ? `slot-${slot.id}` : `talk-${activity?.id}`}
                      href={talkHref}
                      title={text?.title || t("sponsorTalkUntitled")}
                      subtitle={text?.description ?? undefined}
                    />
                  );
                })
              ) : (
                <PageRow href={talkHref} title={t("sponsorTalkMissing")} />
              )}
            </RowList>
          </PageSection>
        )}
        {faq.error || questions.length > 0 || canManage ? (
          <PageSection
            prominent
            title={t("sponsorFaq")}
            action={
              canManage ? (
                <LinkIconButton variant="ghost" label={t("editFaq")} href="/sponsor-faq">
                  <PencilSimpleIcon aria-hidden="true" />
                </LinkIconButton>
              ) : undefined
            }
          >
            <SectionRecords query={faq} failure={t("couldNotLoadSponsorFaq")} empty={null}>
              {() => <FaqItemsDisplay items={questions} />}
            </SectionRecords>
          </PageSection>
        ) : null}
        {(missingDescription || !enterprise.website || advice.length > 0) && (
          <PageSection prominent title={t("companySuggestions")}>
            <div className="space-y-3">
              {(missingDescription || !enterprise.website) && (
                <ActionGroup>
                  {missingDescription && (
                    <Button variant="outline" onClick={onEdit}>
                      {t("addDescriptionAction")}
                    </Button>
                  )}
                  {!enterprise.website && (
                    <Button variant="outline" onClick={onEdit}>
                      {t("addWebsiteAction")}
                    </Button>
                  )}
                </ActionGroup>
              )}
              {advice.length > 0 && <FaqItemsDisplay items={advice} />}
            </div>
          </PageSection>
        )}
      </div>

      <div className="min-w-0 space-y-(--page-section-gap)">
        {members}
        {tags}
      </div>
    </div>
  );
}
