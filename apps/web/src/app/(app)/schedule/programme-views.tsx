"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { ActivityExportPanel } from "@/components/exports/activity-export-panel";
import { AttendancePanel } from "@/components/logistics/attendance/attendance-panel";
import { useLocale } from "@/lib/i18n";
import type { ProgrammeViewId } from "@/lib/object-views";
import { useCan } from "@/lib/session";
import { ActivityRecords } from "./activity-records";
import { SponsorProgramme } from "./sponsor-programme";

/** The Programme's views beside the run-of-show list (object-first IA, H25-H27, H59, H68). */
export function ProgrammeView({
  view,
  nav,
}: {
  view: Exclude<ProgrammeViewId, "all">;
  nav: React.ReactNode;
}) {
  switch (view) {
    case "attendance":
      return <AttendanceView nav={nav} />;
    case "rsvp":
      return <RsvpView nav={nav} />;
    case "talks":
      return (
        <PageLayout>
          <SponsorProgramme nav={nav} />
        </PageLayout>
      );
  }
}

/** Who passed through each meal or activity (H25, H26). */
function AttendanceView({ nav }: { nav: React.ReactNode }) {
  const { t } = useLocale();
  const canScan = useCan(CAPABILITIES.ACTIVITY_SCAN);
  const canStats = useCan(CAPABILITIES.LOGISTICS_STATS);
  const canExport = useCan(CAPABILITIES.EXPORTS_RUN);
  return (
    <PageLayout>
      <PageHeader
        title={t("workspaceProgramme")}
        nav={nav}
        secondaryActions={canExport ? <ActivityExportPanel /> : undefined}
      />
      {(canScan || canStats) && <ActivityRecords />}
    </PageLayout>
  );
}

/** Who comes to what (logistics:stats) and what they can eat (meal-plans:export) (H27, H59). */
function RsvpView({ nav }: { nav: React.ReactNode }) {
  const { t } = useLocale();
  const canStats = useCan(CAPABILITIES.LOGISTICS_STATS);
  const canDiets = useCan(CAPABILITIES.MEAL_PLANS_EXPORT);
  return (
    <PageLayout>
      <PageHeader title={t("workspaceProgramme")} nav={nav} />
      <AttendancePanel
        views={[
          ...(canStats ? (["rsvp"] as const) : []),
          ...(canDiets ? (["diets"] as const) : []),
        ]}
      />
    </PageLayout>
  );
}
