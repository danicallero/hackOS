"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import Link from "next/link";
import { type Column, DataTable } from "@/components/common/data-table";
import { KpiStrip } from "@/components/common/kpi-strip";
import { MobileRow } from "@/components/common/mobile-row";
import { SkeletonKpiStrip, SkeletonRegion } from "@/components/common/skeletons";
import { buttonVariants } from "@/components/ui/button";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type ScannableActivity } from "@/lib/logistics";
import { useCan } from "@/lib/session";
import { percent } from "../logistics/stats/attendance";

const SCAN_EVENTS = [
  EVENTS.LOGISTICS_ACTIVITY_SCAN,
  EVENTS.LOGISTICS_MEAL_SCAN_BATCH,
  EVENTS.LOGISTICS_ACCREDITED,
];

/** H25, H26 */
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
      className: "type-row-title",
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
      width: "w-28",
      className: "tabular-nums",
      sortValue: (row: ScannableActivity) => row[id],
      cell: (row: ScannableActivity) => row[id],
    })),
  ];

  const items = activities.data?.items;
  const summary = activities.data?.summary;
  const meals = items?.filter((row) => row.category === "meal");
  const others = items?.filter((row) => row.category !== "meal");
  const total = (rows: ScannableActivity[] | undefined, id: "count" | "repeats") =>
    rows?.reduce((sum, row) => sum + row[id], 0) ?? null;
  const share = summary && percent(summary.accreditedPeople, summary.accredited);
  const mealRepeats = total(meals, "repeats");

  return (
    <>
      {activities.loading ? (
        <SkeletonRegion>
          <SkeletonKpiStrip figures={3} />
        </SkeletonRegion>
      ) : items?.length === 0 ? null : (
        <KpiStrip
          label={t("attendanceTab")}
          items={[
            {
              id: "people",
              label: t("peopleTookPart"),
              value: summary?.people ?? null,
              context: share == null ? undefined : t("shareOfAccredited", { share: `${share}%` }),
            },
            {
              id: "meals",
              label: t("mealsServed"),
              value: total(meals, "count"),
              context: mealRepeats ? `${t("columnRepeats")}: ${mealRepeats}` : undefined,
            },
            {
              id: "activities",
              label: t("activityScans"),
              value: total(others, "count"),
              context: summary ? `${t("columnPeople")}: ${summary.activityPeople}` : undefined,
            },
          ]}
        />
      )}
      <DataTable
        label={t("activities")}
        hideConstantColumns
        columns={columns}
        data={items ?? []}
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
                title: t("couldNotLoadStatistics"),
                cause: activities.error,
                onRetry: activities.refetch,
              }
            : undefined
        }
        empty={{
          title: t("noRegistrableActivitiesTitle"),
          art: "schedule",
          action: canManageSchedule ? (
            <Link href="/schedule" className={buttonVariants({ variant: "outline" })}>
              {t("schedule")}
            </Link>
          ) : undefined,
        }}
      />
    </>
  );
}
