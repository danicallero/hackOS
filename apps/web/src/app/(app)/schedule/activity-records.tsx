"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import Link from "next/link";
import { type Column, DataTable } from "@/components/common/data-table";
import { MobileRow } from "@/components/common/mobile-row";
import { errorMessage } from "@/components/logistics/ui";
import { buttonVariants } from "@/components/ui/button";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type ScannableActivity } from "@/lib/logistics";
import { useCan } from "@/lib/session";

const SCAN_EVENTS = [EVENTS.LOGISTICS_ACTIVITY_SCAN, EVENTS.LOGISTICS_MEAL_SCAN_BATCH];

/** H25/H26: live totals of what the scanners have registered. */
export function ActivityRecords() {
  const { t } = useLocale();
  const canManageSchedule = useCan(CAPABILITIES.SCHEDULE_MANAGE);
  const activities = useLiveQuery(
    () => logisticsApi.scannableActivities(),
    REALTIME_SCOPES.LOGISTICS,
    SCAN_EVENTS,
    { debounceMs: 400, resourceKey: ["logistics", "scannable-activities"] },
  );

  const typeOf = (row: ScannableActivity) => (row.category === "meal" ? t("meal") : t("activity"));
  const figures = [
    { id: "count", header: t("columnScans") },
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
    {
      id: "type",
      header: t("columnType"),
      width: "w-40",
      sortValue: typeOf,
      attribute: typeOf,
      cell: typeOf,
    },
    ...figures.map(({ id, header }) => ({
      id,
      header,
      align: "right" as const,
      // Figures sit together at the end instead of spreading across the width.
      width: "w-28",
      className: "tabular-nums",
      sortValue: (row: ScannableActivity) => row[id],
      cell: (row: ScannableActivity) => row[id],
    })),
  ];

  return (
    <DataTable
      hideConstantColumns
      columns={columns}
      data={activities.data?.items ?? []}
      getRowId={(row) => String(row.activityId)}
      renderMobileRow={(row) => (
        <MobileRow title={row.name} name={row.name}>
          <span>{typeOf(row)}</span>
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
        title: t("noRegistrableActivitiesTitle"),
        art: "calendar",
        action: canManageSchedule ? (
          <Link href="/schedule" className={buttonVariants({ variant: "outline" })}>
            {t("workspaceProgramme")}
          </Link>
        ) : undefined,
      }}
    />
  );
}
