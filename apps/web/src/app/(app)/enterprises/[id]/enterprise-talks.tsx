"use client";

import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import Link from "next/link";
import { PageSection } from "@/components/common/page-section";
import { SectionRecords } from "@/components/common/section-records";
import { Button } from "@/components/ui/button";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useLocale } from "@/lib/i18n";
import { sponsorLogisticsHref } from "@/lib/sponsor-logistics";
import { sponsorSlotsApi } from "@/lib/sponsor-slots";
import { companyTalks, SponsorTalks } from "../../schedule/sponsor-talks";
import type { Enterprise } from "../shared";

/** The company's hours and talks, edited in Logistics (H68, H73). */
export function EnterpriseTalks({
  enterprise,
  canManage,
}: {
  enterprise: Enterprise;
  canManage: boolean;
}) {
  const { t } = useLocale();
  const query = useLiveQuery(
    async () => {
      const workspace = await sponsorSlotsApi.workspaceOf(enterprise.id);
      const talks = companyTalks(workspace);
      const bookable = workspace.claimsLeft > 0 && workspace.slots.some((slot) => !slot.claimedBy);
      // One entry per section state: no entry means there is nothing to show at all.
      return talks.length > 0 || bookable ? [talks] : [];
    },
    REALTIME_SCOPES.PUBLIC_CONTENT,
    [EVENTS.DATA_CHANGED],
    { resourceKey: ["enterprise", enterprise.id, "talks"] },
  );
  if (query.data?.length === 0) return null;
  const booked = Boolean(query.data?.[0]?.length);

  return (
    <PageSection
      prominent
      title={t("sponsorScheduleTab")}
      action={
        <Button asChild variant="link" size="sm" className="px-0">
          <Link href={sponsorLogisticsHref("schedule", canManage ? enterprise.id : undefined)}>
            {t(booked ? "summaryManageMerch" : "sponsorBook")}
          </Link>
        </Button>
      }
    >
      <SectionRecords query={query} failure={t("couldNotLoadSchedule")} empty={null}>
        {([talks]) => <SponsorTalks talks={talks ?? []} />}
      </SectionRecords>
    </PageSection>
  );
}
