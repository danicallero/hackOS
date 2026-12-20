"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { CertificateIcon } from "@phosphor-icons/react/dist/csr/Certificate";
import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import { GaugeIcon } from "@phosphor-icons/react/dist/csr/Gauge";
import { GearSixIcon } from "@phosphor-icons/react/dist/csr/GearSix";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import Link from "next/link";
import { AccessDenied } from "@/components/common/access-denied";
import { IconButton } from "@/components/common/icon-button";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { SectionNavigation } from "@/components/common/section-navigation";
import { PresenceExportPanel } from "@/components/exports/presence-export-panel";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type PresenceHours } from "@/lib/logistics";
import { useCan } from "@/lib/session";
import { useUrlTab } from "@/lib/url-tab";
import { AttendanceCertificatesTab } from "./certificates-tab";
import { HoursTab } from "./hours-tab";
import { OverviewTab } from "./overview-tab";
import { PeopleTab } from "./people-tab";
import { queryLoadError } from "./shared";

const PRESENCE_TABS = ["overview", "people", "hours", "certificates"] as const;
type PresenceTab = (typeof PRESENCE_TABS)[number];

const PRESENCE_VIEWS = [
  { tab: "overview", label: "logisticsOverview", icon: GaugeIcon },
  { tab: "people", label: "peopleTab", icon: UsersIcon },
  { tab: "hours", label: "presenceHoursTab", icon: ClockIcon },
  { tab: "certificates", label: "certificates", icon: CertificateIcon },
] as const;

const PRESENCE_EVENTS = [EVENTS.LOGISTICS_PRESENCE_SCAN, EVENTS.LOGISTICS_ACTIVITY_SCAN];

export default function PresencePage() {
  const { t } = useLocale();
  const canAccredit = useCan(CAPABILITIES.ACCREDIT_SCAN);
  const canPresence = useCan(CAPABILITIES.PRESENCE_SCAN);
  const canManage = useCan(CAPABILITIES.PRESENCE_MANAGE);
  const canStats = useCan(CAPABILITIES.LOGISTICS_STATS);
  const canRecords = canAccredit || canPresence || canStats;
  const { tab } = useUrlTab<PresenceTab>({
    values: PRESENCE_TABS,
    defaultValue: canRecords ? "overview" : "certificates",
  });

  const hours = useLiveQuery<PresenceHours[]>(
    logisticsApi.presenceHours,
    REALTIME_SCOPES.LOGISTICS,
    PRESENCE_EVENTS,
    { enabled: canPresence, debounceMs: 400, resourceKey: ["logistics", "presence", "hours"] },
  );

  if (!canAccredit && !canPresence && !canStats && !canManage) {
    return <AccessDenied ask={t("presenceDeniedDesc")} />;
  }

  const allowed: Record<PresenceTab, boolean> = {
    overview: canRecords,
    people: canRecords,
    hours: canPresence,
    certificates: canManage,
  };

  return (
    <PageLayout>
      <div className="flex flex-col gap-(--page-section-gap)">
        <PageHeader
          title={t("accreditationAndPresence")}
          nav={
            <SectionNavigation
              label={t("presenceSections")}
              items={PRESENCE_VIEWS.filter((view) => allowed[view.tab]).map((view) => ({
                href: `/logistics/presence?tab=${view.tab}`,
                label: t(view.label),
                icon: view.icon,
                current: view.tab === tab,
              }))}
            />
          }
          // The certificates toolbar has its own export menu, which includes this panel.
          secondaryActions={
            canStats && (tab === "people" || tab === "hours") ? (
              <PresenceExportPanel />
            ) : tab === "certificates" && canManage ? (
              <CertificatesGear />
            ) : undefined
          }
        />
        <div className="space-y-(--page-section-gap)">
          {tab === "certificates" && canManage && <AttendanceCertificatesTab />}
          {tab === "overview" && canRecords && <OverviewTab />}
          {tab === "people" && canRecords && <PeopleTab />}
          {tab === "hours" && canPresence && (
            <HoursTab
              hours={hours.data ?? []}
              loading={hours.loading}
              hoursError={queryLoadError(
                hours.error,
                t,
                t("couldNotLoadStatistics"),
                hours.refetch,
              )}
            />
          )}
        </div>
      </div>
    </PageLayout>
  );
}

/** H24, owner decision 3: the certificates' own register and settings sit behind their gear. */
function CertificatesGear() {
  const { t } = useLocale();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label={t("certificateSettingsTitle")} variant="outline">
          <GearSixIcon aria-hidden="true" />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild>
          <Link href="/certificates">{t("certificateIssuedRegister")}</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/certificates/settings">{t("certificateSettingsTitle")}</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
