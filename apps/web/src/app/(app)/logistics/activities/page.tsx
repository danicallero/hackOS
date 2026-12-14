"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { AccessDenied } from "@/components/common/access-denied";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { ActivityExportPanel } from "@/components/exports/activity-export-panel";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { ActivityRecords } from "./activity-records";

export default function ActivitiesPage() {
  const { t } = useLocale();
  const canScan = useCan(CAPABILITIES.ACTIVITY_SCAN);
  const canStats = useCan(CAPABILITIES.LOGISTICS_STATS);
  const canExport = useCan(CAPABILITIES.EXPORTS_RUN);
  const canRead = canScan || canStats;
  if (!canRead && !canExport) {
    return <AccessDenied ask={t("activitiesDeniedDesc")} />;
  }

  return (
    <PageLayout>
      <PageHeader
        title={t("mealsAndActivities")}
        secondaryActions={canExport ? <ActivityExportPanel /> : undefined}
      />
      {canRead && <ActivityRecords />}
    </PageLayout>
  );
}
