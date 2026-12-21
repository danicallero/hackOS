"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { Button } from "@/components/ui/button";
import { API_URL } from "@/lib/env";
import { pickText, useLocale } from "@/lib/i18n";
import type { LogisticsStats, MealPlanSummary } from "@/lib/logistics";
import { useCan } from "@/lib/session";
import { cn } from "@/lib/utils";
import { StatsChart } from "./stats-chart";

export type ActivityStatisticsKind = "meals" | "activities";

/** The meal or activity a detail route names, once the live figures have arrived. */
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
  /** #933: present only for meals offered to sponsors. */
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
        { label: t("mealPlanAttending"), n: mealPlan.attending },
        { label: t("mealPlanNotAttending"), n: mealPlan.notAttending },
        { label: t("columnUnanswered"), n: mealPlan.unanswered },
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
          <FigureList rows={planned} />
        </section>
      ) : null}
      {mealPlan ? (
        <section className="min-w-0 space-y-3">
          <div className={HEADING_ROW}>
            <h2 className="type-section-title">{t("mealPlanDietary")}</h2>
          </div>
          <dl className="divide-y divide-border/60">
            {mealPlan.intolerances.length === 0 ? (
              <div className="py-2 text-sm text-muted-foreground">
                {t("mealPlanNoRestrictions")}
              </div>
            ) : (
              mealPlan.intolerances.map((item) => (
                <div key={item.id} className="flex items-baseline justify-between gap-4 py-2">
                  <dt className="text-sm text-muted-foreground">
                    {pickText(item.label, language)}
                  </dt>
                  <dd className="text-lg tabular-nums">{item.n}</dd>
                </div>
              ))
            )}
            <div className="flex items-baseline justify-between gap-4 py-2">
              <dt className="text-sm text-muted-foreground">{t("mealPlanWithNotes")}</dt>
              <dd className="text-lg tabular-nums">{mealPlan.withNotes}</dd>
            </div>
          </dl>
        </section>
      ) : null}
    </div>
  );
}

// Every section heading keeps the height of the one holding Export, so side-by-side rows start level.
const HEADING_ROW = "flex min-h-control items-center justify-between gap-3";

const SWATCHES = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4", "bg-chart-5"];

// The figures beside the donut are its legend: each row carries its slice's colour.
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
          rows={[
            ...(total ? [total] : []),
            ...data.map((row, index) => ({ ...row, swatch: SWATCHES[index % SWATCHES.length] })),
          ]}
        />
      </div>
    </section>
  );
}

function FigureList({ rows }: { rows: { label: string; n: number; swatch?: string }[] }) {
  const swatched = rows.some((row) => row.swatch);
  return (
    <dl className="divide-y divide-border/60">
      {rows.map((item) => (
        <div key={item.label} className="flex items-baseline justify-between gap-4 py-2">
          <dt className="flex items-center gap-2 text-sm text-muted-foreground">
            {swatched && (
              <span
                aria-hidden="true"
                className={cn("size-2.5 shrink-0 rounded-full", item.swatch ?? "invisible")}
              />
            )}
            {item.label}
          </dt>
          <dd className="text-lg tabular-nums">{item.n}</dd>
        </div>
      ))}
    </dl>
  );
}
