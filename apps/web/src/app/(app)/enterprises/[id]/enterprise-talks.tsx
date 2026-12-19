"use client";

import Link from "next/link";
import { PageSection } from "@/components/common/page-section";
import { SectionRecords } from "@/components/common/section-records";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import { sponsorLogisticsHref } from "@/lib/sponsor-logistics";
import { SponsorTalks } from "../../schedule/sponsor-talks";
import type { Enterprise } from "../shared";
import type { useCompanyTalks } from "./company-data";

/** The company's hours and talks, edited in Logistics (H68, H73). */
export function EnterpriseTalks({
  enterprise,
  canManage,
  query,
}: {
  enterprise: Enterprise;
  canManage: boolean;
  query: ReturnType<typeof useCompanyTalks>;
}) {
  const { t } = useLocale();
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
        {([talks]) => <SponsorTalks talks={talks ?? []} plain />}
      </SectionRecords>
    </PageSection>
  );
}
