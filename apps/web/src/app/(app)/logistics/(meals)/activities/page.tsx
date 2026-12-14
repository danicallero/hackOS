"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { ActivityExportPanel } from "@/components/exports/activity-export-panel";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { ActivityRecords } from "./activity-records";

function Redirect({ to }: { to: string }) {
  const router = useRouter();
  useEffect(() => router.replace(to), [router, to]);
  return null;
}

export default function ActivitiesPage() {
  const { t } = useLocale();
  const canScan = useCan(CAPABILITIES.ACTIVITY_SCAN);
  const canStats = useCan(CAPABILITIES.LOGISTICS_STATS);
  const canExport = useCan(CAPABILITIES.EXPORTS_RUN);
  const canDiets = useCan(CAPABILITIES.MEAL_PLANS_EXPORT);
  const canRead = canScan || canStats;
  // The sidebar entry lands here; whoever only exports diets belongs to attendance.
  if (!canRead && !canExport) {
    if (canDiets) return <Redirect to="/logistics/rsvps" />;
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
