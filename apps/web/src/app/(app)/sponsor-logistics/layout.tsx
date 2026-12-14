"use client";

import { CalendarDotsIcon } from "@phosphor-icons/react/dist/csr/CalendarDots";
import { PackageIcon } from "@phosphor-icons/react/dist/csr/Package";
import { TrophyIcon } from "@phosphor-icons/react/dist/csr/Trophy";
import { UserCheckIcon } from "@phosphor-icons/react/dist/csr/UserCheck";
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
import { useSponsorLogisticsTab } from "./tabs";

/** Title and views stay mounted while only the content below swaps, like Home (H55). */
export default function SponsorLogisticsLayout({ children }: { children: React.ReactNode }) {
  const { t } = useLocale();
  const { me } = useSessionContext();
  const tab = useSponsorLogisticsTab();
  const isMobile = useIsMobile();
  const [actionHost, setActionHost] = useState<HTMLElement | null>(null);
  const actionSlot = (
    <div ref={setActionHost} className="flex items-center gap-(--space-related) empty:hidden" />
  );
  const views = [
    { tab: "merch", label: t("sponsorMerch"), icon: PackageIcon },
    { tab: "challenges", label: t("challenges"), icon: TrophyIcon },
    { tab: "rsvp", label: t("rsvpOverviewTitle"), icon: UserCheckIcon },
    { tab: "schedule", label: t("sponsorScheduleTab"), icon: CalendarDotsIcon },
  ];

  if (me && !me.isSponsorRep) return <AccessDenied ask={t("sponsorLogistics")} />;

  return (
    <PageLayout>
      <div style={SECTION_HEADER_TRANSITION}>
        <PageHeader
          title={t("sponsorLogistics")}
          tabTitle={views.find((view) => view.tab === tab)?.label}
          primaryAction={isMobile ? undefined : actionSlot}
          mobileAction={isMobile ? actionSlot : undefined}
          nav={
            <SectionNavigation
              label={t("sponsorLogisticsSections")}
              // Four views must fit a phone without one hiding off the edge.
              className="-m-1 flex-nowrap overflow-x-auto p-1 scrollbar-none max-sm:gap-0 max-sm:[&_a]:px-2.5 max-sm:[&_svg]:hidden"
              items={views.map((view) => ({
                href: `/sponsor-logistics?tab=${view.tab}`,
                label: view.label,
                icon: view.icon,
                current: view.tab === tab,
              }))}
            />
          }
        />
      </div>
      <HeaderHostContext value={actionHost}>{children}</HeaderHostContext>
    </PageLayout>
  );
}
