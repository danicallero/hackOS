"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import Link from "next/link";
import { type Column, DataTable } from "@/components/common/data-table";
import { MobileRow } from "@/components/common/mobile-row";
import { errorMessage } from "@/components/logistics/ui";
import { Button } from "@/components/ui/button";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type ScannableActivity } from "@/lib/logistics";
import { useCan } from "@/lib/session";

const SCAN_EVENTS = [EVENTS.LOGISTICS_ACTIVITY_SCAN, EVENTS.LOGISTICS_MEAL_SCAN_BATCH];

/** H25/H26: live totals of what the scanners have registered. */
export function ActivityRecords({ category }: { category: "meal" | "activity" }) {
  const { t } = useLocale();
  const canManageSchedule = useCan(CAPABILITIES.SCHEDULE_MANAGE);
  const isMeal = category === "meal";
  const activities = useLiveQuery(
    () => logisticsApi.scannableActivities(category),
    REALTIME_SCOPES.LOGISTICS,
    SCAN_EVENTS,
    { debounceMs: 400, resourceKey: ["logistics", "scannable-activities", category] },
  );

  const figures = [
    { id: "count", header: isMeal ? t("servingsLabel") : t("columnScans") },
    { id: "distinctPeople", header: t("columnPeople") },
    { id: "repeats", header: t("columnRepeats") },
  ] as const;
  const columns: Column<ScannableActivity>[] = [
    {
      id: "name",
      header: t("columnActivity"),
      className: "font-medium",
      sortValue: (row) => row.name.toLowerCase(),
      cell: (row) => row.name,
    },
    ...figures.map(({ id, header }) => ({
      id,
      header,
      align: "right" as const,
      className: "tabular-nums",
      sortValue: (row: ScannableActivity) => row[id],
      cell: (row: ScannableActivity) => row[id],
    })),
  ];

  return (
    <DataTable
      grid="activity-records"
      columns={columns}
      data={activities.data?.items ?? []}
      getRowId={(row) => String(row.activityId)}
      renderMobileRow={(row) => (
        <MobileRow title={row.name} name={row.name}>
          {figures.map(({ id, header }) => (
            <span key={id} className="tabular-nums">
              {header}: {row[id]}
            </span>
          ))}
        </MobileRow>
      )}
      loading={activities.loading}
      error={
        activities.error
          ? {
              message: errorMessage(activities.error, t, t("couldNotLoadStatistics")),
              onRetry: activities.refetch,
            }
          : undefined
      }
      empty={{
        title: isMeal ? t("noMealsDefinedTitle") : t("noRegistrableActivitiesTitle"),
        action: canManageSchedule ? (
          <Button asChild variant="outline">
            <Link href="/schedule">{t("manageSchedule")}</Link>
          </Button>
        ) : undefined,
      }}
    />
  );
}
