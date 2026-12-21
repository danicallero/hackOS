"use client";

import { useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { HeaderHostContext } from "@/components/common/header-actions";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { SECTION_HEADER_TRANSITION } from "@/components/common/section-navigation";
import { UnderlineNav } from "@/components/common/underline-nav";
import { useIsMobile } from "@/hooks/use-mobile";
import { useOwnCompanies } from "@/hooks/use-own-company-id";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";
import { sponsorLogisticsHref } from "@/lib/sponsor-logistics";
import { useSponsorLogistics } from "./tabs";

/** Title and views stay mounted while only the content below swaps, like Home (H55). */
export default function SponsorLogisticsLayout({ children }: { children: React.ReactNode }) {
  const { t } = useLocale();
  const { me } = useSessionContext();
  const ownCompanies = useOwnCompanies();
  const { views, current } = useSponsorLogistics();
  const isMobile = useIsMobile();
  const [actionHost, setActionHost] = useState<HTMLElement | null>(null);
  const actionSlot = (
    <div ref={setActionHost} className="flex items-center gap-(--space-related) empty:hidden" />
  );

  if (me && !current) return <AccessDenied ask={t("sponsorLogistics")} />;

  const companyTitle =
    current?.tab === "company"
      ? current.scope === "all" || ownCompanies === "several"
        ? t("companies")
        : t("myEnterprise")
      : current && t(current.title);

  return (
    <PageLayout width="workspace">
      <div className="relative z-raised" style={SECTION_HEADER_TRANSITION}>
        <PageHeader
          title={t("sponsorLogistics")}
          tabTitle={companyTitle}
          primaryAction={isMobile ? undefined : actionSlot}
          mobileAction={isMobile ? actionSlot : undefined}
          nav={
            <UnderlineNav
              label={t("sponsorLogisticsSections")}
              items={views.map((view) => ({
                href: sponsorLogisticsHref(view.tab),
                label:
                  view.tab === "company"
                    ? current?.scope === "all" || ownCompanies === "several"
                      ? t("companies")
                      : t("myEnterprise")
                    : t(view.title),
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
