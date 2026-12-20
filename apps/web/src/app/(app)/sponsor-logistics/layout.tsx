"use client";

import { redirect, useSearchParams } from "next/navigation";
import { useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { HeaderHostContext } from "@/components/common/header-actions";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import {
  SECTION_HEADER_TRANSITION,
  SectionNavigation,
} from "@/components/common/section-navigation";
import { useIsMobile } from "@/hooks/use-mobile";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";
import { sponsorLogisticsHref, staffHomeHref } from "@/lib/sponsor-logistics";
import { useSponsorLogistics } from "./tabs";

/** Title and views stay mounted while only the content below swaps, like Home (H55). */
export default function SponsorLogisticsLayout({ children }: { children: React.ReactNode }) {
  const { t } = useLocale();
  const { me } = useSessionContext();
  const { views, current } = useSponsorLogistics();
  const companyParam = Number(useSearchParams().get("company")) || undefined;
  const isMobile = useIsMobile();
  const [actionHost, setActionHost] = useState<HTMLElement | null>(null);
  const actionSlot = (
    <div ref={setActionHost} className="flex items-center gap-(--space-related) empty:hidden" />
  );

  if (me && !current) return <AccessDenied ask={t("sponsorLogistics")} />;
  // Staff work on each object in its own home (object-first IA); the portal is the company's.
  if (current?.scope === "all") redirect(staffHomeHref(current.tab, companyParam));

  return (
    <PageLayout>
      <div style={SECTION_HEADER_TRANSITION}>
        <PageHeader
          title={t("sponsorLogistics")}
          tabTitle={current && t(current.title)}
          primaryAction={isMobile ? undefined : actionSlot}
          mobileAction={isMobile ? actionSlot : undefined}
          nav={
            <SectionNavigation
              label={t("sponsorLogisticsSections")}
              // Four views must fit a phone without one hiding off the edge.
              className="-m-1 flex-nowrap overflow-x-auto p-1 scrollbar-none max-sm:gap-0 max-sm:[&_a]:px-2.5 max-sm:[&_svg]:hidden"
              items={views.map((view) => ({
                href: sponsorLogisticsHref(view.tab),
                label: t(view.title),
                icon: view.icon,
                current: view.tab === current?.tab,
              }))}
            />
          }
        />
      </div>
      <HeaderHostContext value={actionHost}>{children}</HeaderHostContext>
    </PageLayout>
  );
}
