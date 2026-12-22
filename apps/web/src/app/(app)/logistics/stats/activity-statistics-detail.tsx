"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { EmptyLine } from "@/components/common/empty-state";
import { FigureList } from "@/components/common/figure-list";
import { StatsChart } from "@/components/common/stats-chart";
import { Button } from "@/components/ui/button";
import { API_URL } from "@/lib/env";
import { pickText, useLocale } from "@/lib/i18n";
import type { LogisticsStats, MealPlanSummary } from "@/lib/logistics";
import { useCan } from "@/lib/session";

export type ActivityStatisticsKind = "meals" | "activities";

export function findActivityStatistics(
  stats: LogisticsStats,
  kind: ActivityStatisticsKind,
  id: number,
) {
  return kind === "meals"
    ? { meal: stats.meals.find((row) => row.activityId === id), activity: undefined }
    : { meal: undefined, activity: stats.activities.find((row) => row.activityId === id) };
}

export function ActivityStatisticsDetail({
  stats,
  meal,
  activity,
  mealPlan,
}: {
  stats: LogisticsStats;
  meal?: LogisticsStats["meals"][number];
  activity?: LogisticsStats["activities"][number];
  /** #933: only for meals offered to sponsors. */
  mealPlan?: MealPlanSummary;
}) {
  const { t, language } = useLocale();
  const canExportPlan = useCan(CAPABILITIES.MEAL_PLANS_EXPORT);
  const row = meal ?? activity;
  const served = meal?.served ?? activity?.scans ?? 0;
  const people = meal?.distinctPeople ?? activity?.attendees ?? 0;
  const presentAttendees = row?.presentAttendees ?? 0;
  const notAttended = Math.max(0, stats.currentlyPresent - presentAttendees);
  const coverage = [
    { label: t(meal ? "mealAlreadyEaten" : "activityAlreadyAttended"), n: presentAttendees },
    { label: t(meal ? "mealNotEatenYet" : "activityNotAttendedYet"), n: notAttended },
  ];
  const servings = [
    { label: t("firstVisits"), n: people },
    { label: t("columnRepeats"), n: row?.repeats ?? 0 },
  ];

  const planned = mealPlan
    ? [
        { label: t("mealPlanAttending"), value: mealPlan.attending },
        { label: t("mealPlanNotAttending"), value: mealPlan.notAttending },
        { label: t("columnUnanswered"), value: mealPlan.unanswered },
      ]
    : [];

  return (
    <div className="grid gap-x-(--page-section-gap) gap-y-(--page-section-gap) lg:grid-cols-2">
      <StatsSection title={t("currentPresenceCoverage")} data={coverage} />
      <StatsSection
        title={t(meal ? "mealServingBreakdown" : "activityScanBreakdown")}
        data={servings}
        total={{ label: t(meal ? "columnServed" : "columnScans"), n: served }}
      />
      {mealPlan ? (
        <section className="min-w-0 space-y-3">
          <div className={HEADING_ROW}>
            <h2 className="type-section-title">{t("mealPlanBreakdown")}</h2>
            {canExportPlan ? (
              <Button asChild variant="outline">
                <a
                  href={`${API_URL}/api/logistics/meal-plans/${mealPlan.activityId}/export.csv?language=${language}`}
                >
                  <DownloadSimpleIcon className="size-4" aria-hidden="true" />
                  {t("exportCsv")}
                </a>
              </Button>
            ) : null}
          </div>
          <FigureList items={planned} />
        </section>
      ) : null}
      {mealPlan ? (
        <section className="min-w-0 space-y-3">
          <div className={HEADING_ROW}>
            <h2 className="type-section-title">{t("mealPlanDietary")}</h2>
          </div>
          {mealPlan.intolerances.length === 0 && (
            <EmptyLine>{t("mealPlanNoRestrictions")}</EmptyLine>
          )}
          <FigureList
            items={[
              ...mealPlan.intolerances.map((item) => ({
                id: String(item.id),
                label: pickText(item.label, language),
                value: item.n,
              })),
              { id: "notes", label: t("mealPlanWithNotes"), value: mealPlan.withNotes },
            ]}
          />
        </section>
      ) : null}
    </div>
  );
}

// Every heading takes the height of the one holding Export, so rows start level.
const HEADING_ROW = "flex min-h-control items-center justify-between gap-3";

const SWATCHES = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4", "bg-chart-5"];

// The figures beside the donut are its legend.
function StatsSection({
  title,
  data,
  total,
}: {
  title: string;
  data: { label: string; n: number }[];
  total?: { label: string; n: number };
}) {
  return (
    <section className="min-w-0 space-y-3">
      <div className={HEADING_ROW}>
        <h2 className="type-section-title">{title}</h2>
      </div>
      <div className="grid items-start gap-x-(--space-within-section) gap-y-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
        <div className="mx-auto w-44 sm:mx-0">
          <StatsChart height={176} type="pie" title={title} data={data} legend={false} />
        </div>
        <FigureList
          items={[
            ...(total ? [{ label: total.label, value: total.n }] : []),
            ...data.map(({ label, n }, index) => ({
              label,
              value: n,
              swatch: SWATCHES[index % SWATCHES.length],
            })),
          ]}
        />
      </div>
    </section>
  );
}
