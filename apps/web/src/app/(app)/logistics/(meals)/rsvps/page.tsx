"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { AccessDenied } from "@/components/common/access-denied";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { AttendancePanel } from "@/components/logistics/attendance/attendance-panel";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";

/** Who comes to what (logistics:stats) and what they can eat (meal-plans:export) (H27, H55). */
export default function AttendancePage() {
  const { t } = useLocale();
  const canStats = useCan(CAPABILITIES.LOGISTICS_STATS);
  const canDiets = useCan(CAPABILITIES.MEAL_PLANS_EXPORT);
  if (!canStats && !canDiets) return <AccessDenied ask={t("logisticsDeniedDesc")} />;
  return (
    <PageLayout width="content">
      <PageHeader title={t("attendanceTab")} />
      <AttendancePanel
        views={[
          ...(canStats ? (["rsvp"] as const) : []),
          ...(canDiets ? (["diets"] as const) : []),
        ]}
      />
    </PageLayout>
  );
}
