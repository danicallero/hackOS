"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { AccessDenied } from "@/components/common/access-denied";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { TabBar } from "@/components/common/tab-bar";
import { PresenceExportPanel } from "@/components/exports/presence-export-panel";
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs";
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

const PRESENCE_EVENTS = [EVENTS.LOGISTICS_PRESENCE_SCAN, EVENTS.LOGISTICS_ACTIVITY_SCAN];

export default function PresencePage() {
  const { t } = useLocale();
  const canAccredit = useCan(CAPABILITIES.ACCREDIT_SCAN);
  const canPresence = useCan(CAPABILITIES.PRESENCE_SCAN);
  const canManage = useCan(CAPABILITIES.PRESENCE_MANAGE);
  const canStats = useCan(CAPABILITIES.LOGISTICS_STATS);
  const canRecords = canAccredit || canPresence || canStats;
  const { tab, setTab } = useUrlTab<PresenceTab>({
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

  return (
    <PageLayout>
      <PageHeader
        title={t("accreditationAndPresence")}
        // The certificates toolbar has its own export menu, which includes this panel.
        secondaryActions={
          canStats && (tab === "people" || tab === "hours") ? <PresenceExportPanel /> : undefined
        }
      />
      <Tabs
        value={tab}
        onValueChange={(value) => setTab(value)}
        className="gap-(--page-section-gap)"
      >
        <TabBar width="content" aria-label={t("presenceSections")}>
          {canRecords && <TabsTrigger value="overview">{t("logisticsOverview")}</TabsTrigger>}
          {canRecords && <TabsTrigger value="people">{t("peopleTab")}</TabsTrigger>}
          {canPresence && <TabsTrigger value="hours">{t("presenceHoursTab")}</TabsTrigger>}
          {canManage && <TabsTrigger value="certificates">{t("certificates")}</TabsTrigger>}
        </TabBar>
        {/* Mount the active panel so each trigger's aria-controls resolves (#1177). */}
        <TabsContent value={tab} className="space-y-(--page-section-gap)">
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
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
