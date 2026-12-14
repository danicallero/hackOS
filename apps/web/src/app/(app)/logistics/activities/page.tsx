"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { AccessDenied } from "@/components/common/access-denied";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { TabBar } from "@/components/common/tab-bar";
import { ActivityExportPanel } from "@/components/exports/activity-export-panel";
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { useUrlTab } from "@/lib/url-tab";
import { ActivityRecords } from "./activity-records";

const ACTIVITY_TABS = ["activity", "meal"] as const;
type ActivityTab = (typeof ACTIVITY_TABS)[number];

export default function ActivitiesPage() {
  const { t } = useLocale();
  const canScan = useCan(CAPABILITIES.ACTIVITY_SCAN);
  const canStats = useCan(CAPABILITIES.LOGISTICS_STATS);
  const canExport = useCan(CAPABILITIES.EXPORTS_RUN);
  const canRead = canScan || canStats;
  const { tab, setTab } = useUrlTab<ActivityTab>({
    values: ACTIVITY_TABS,
    defaultValue: "activity",
  });

  if (!canRead && !canExport) {
    return <AccessDenied ask={t("activitiesDeniedDesc")} />;
  }

  return (
    <PageLayout>
      <PageHeader
        title={t("mealsAndActivities")}
        secondaryActions={canExport ? <ActivityExportPanel /> : undefined}
      />
      <Tabs
        value={tab}
        onValueChange={(value) => setTab(value)}
        className="gap-(--page-section-gap)"
      >
        <TabBar aria-label={t("mealsAndActivities")}>
          <TabsTrigger value="activity">{t("activities")}</TabsTrigger>
          <TabsTrigger value="meal">{t("meals")}</TabsTrigger>
        </TabBar>
        <TabsContent value={tab}>
          {canRead && <ActivityRecords key={tab} category={tab} />}
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
