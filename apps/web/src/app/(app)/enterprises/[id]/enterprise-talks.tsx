"use client";

import Link from "next/link";
import { PageSection } from "@/components/common/page-section";
import { SectionRecords } from "@/components/common/section-records";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import { sponsorLogisticsHref } from "@/lib/sponsor-logistics";
import { SponsorTalks } from "../../schedule/sponsor-talks";
import type { Enterprise } from "../shared";
import type { RecordChange, useCompanyTalks } from "./company-data";
import { LastChange } from "./company-pending";

/** The company's hours and talks, edited in Logistics, with who last changed each (H68, H73, H74). */
export function EnterpriseTalks({
  enterprise,
  canManage,
  query,
  changes,
}: {
  enterprise: Enterprise;
  canManage: boolean;
  query: ReturnType<typeof useCompanyTalks>;
  changes: (RecordChange & { id: number })[] | undefined;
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
        {([talks]) => (
          <SponsorTalks
            talks={talks ?? []}
            note={(talk) => (
              <LastChange change={changes?.find((change) => change.id === talk.activity?.id)} />
            )}
          />
        )}
      </SectionRecords>
    </PageSection>
  );
}
