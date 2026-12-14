"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ClipboardTextIcon } from "@phosphor-icons/react/dist/csr/ClipboardText";
import { UserCheckIcon } from "@phosphor-icons/react/dist/csr/UserCheck";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { HeaderHostContext } from "@/components/common/header-actions";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import {
  SECTION_HEADER_TRANSITION,
  SectionNavigation,
} from "@/components/common/section-navigation";
import { useIsMobile } from "@/hooks/use-mobile";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";

/** H25-H27: what was registered and who answered they would come, under one header. */
export default function MealsLayout({ children }: { children: React.ReactNode }) {
  const { t } = useLocale();
  const pathname = usePathname();
  const isMobile = useIsMobile();
  const canScan = useCan(CAPABILITIES.ACTIVITY_SCAN);
  const canStats = useCan(CAPABILITIES.LOGISTICS_STATS);
  const canExport = useCan(CAPABILITIES.EXPORTS_RUN);
  const canDiets = useCan(CAPABILITIES.MEAL_PLANS_EXPORT);
  const [actionHost, setActionHost] = useState<HTMLElement | null>(null);
  const actionSlot = (
    <div ref={setActionHost} className="flex items-center gap-(--space-related) empty:hidden" />
  );
  const views = [
    {
      href: "/logistics/activities",
      label: t("recordsTab"),
      icon: ClipboardTextIcon,
      visible: canScan || canStats || canExport,
    },
    {
      href: "/logistics/rsvps",
      label: t("attendanceTab"),
      icon: UserCheckIcon,
      visible: canStats || canDiets,
    },
  ].filter((view) => view.visible);

  return (
    <PageLayout>
      <div style={SECTION_HEADER_TRANSITION}>
        <PageHeader
          title={t("mealsAndActivities")}
          primaryAction={isMobile ? undefined : actionSlot}
          mobileAction={isMobile ? actionSlot : undefined}
          nav={
            views.length > 1 ? (
              <SectionNavigation
                label={t("mealsAndActivities")}
                items={views.map((view) => ({ ...view, current: pathname === view.href }))}
              />
            ) : undefined
          }
        />
      </div>
      <HeaderHostContext value={actionHost}>{children}</HeaderHostContext>
    </PageLayout>
  );
}
