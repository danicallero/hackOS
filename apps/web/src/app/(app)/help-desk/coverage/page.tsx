"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useState } from "react";
import { HelpDeskSectionHeader } from "@/app/(app)/help-desk/section-header";
import { AccessDenied } from "@/components/common/access-denied";
import { ContextualError } from "@/components/common/contextual-error";
import { type Column, DataTable } from "@/components/common/data-table";
import { EmptyState } from "@/components/common/empty-state";
import { FigureList } from "@/components/common/figure-list";
import { PageLayout } from "@/components/common/page-layout";
import { PageSection } from "@/components/common/page-section";
import { CountFacts } from "@/components/common/record-layout";
import {
  SkeletonProperties,
  SkeletonRegion,
  SkeletonRows,
  SkeletonSection,
} from "@/components/common/skeletons";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { StatusBadge } from "@/components/common/status-badge";
import { useDayLabel } from "@/components/help-desk/schedule-view";
import { HelpdeskError, useHelpdesk } from "@/components/help-desk/shared";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ApiError } from "@/lib/api";
import { formatDurationMinutes, formatEventClock } from "@/lib/datetime";
import { useEventTimeZone, useEventZoneHint } from "@/lib/event-time";
import type { CoverageReport } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { coverageDays, type PlacedSlot, type TopicCoverage, topicCoverage } from "./coverage-model";
import { CoverageTimeline } from "./coverage-timeline";

const STEPS = [30, 60, 120] as const;
const KINDS = [
  ["mentor", "helpDeskKindMentors"],
  ["sponsor", "helpDeskKindSponsors"],
  ["staff", "helpDeskKindStaff"],
] as const;

/** H67, H24 */
export default function CoveragePage() {
  const { t } = useLocale();
  const allowed = useCan(CAPABILITIES.HELPDESK_COVERAGE);
  const [step, setStep] = useState<number>(60);
  const resource = useHelpdesk<CoverageReport>(
    ["coverage", step],
    `/api/helpdesk/coverage?stepMinutes=${step}`,
    allowed,
  );
  if (!allowed) return <AccessDenied ask={t("helpDeskDeniedDesc")} />;
  const report = resource.data;
  return (
    <PageLayout width="workspace">
      <HelpDeskSectionHeader
        meta={
          !report ? (
            <div className="min-h-5" />
          ) : KINDS.some(([kind]) => report.totals.byKind[kind] > 0) ? (
            <CountFacts
              items={KINDS.map(([kind, label]) => ({
                label: t(label),
                count: report.totals.byKind[kind],
              }))}
            />
          ) : null
        }
      />
      {resource.stale ? (
        <StaleDataNotice error={resource.staleError} onRetry={resource.refetch} />
      ) : null}
      {resource.error instanceof ApiError && resource.error.status === 400 ? (
        <ContextualError message={t("helpDeskCoverageTooManySlots")} />
      ) : resource.error ? (
        <HelpdeskError error={resource.error} retry={resource.refetch} />
      ) : null}
      {resource.loading && !report ? (
        <SkeletonRegion>
          <SkeletonSection prominent>
            <SkeletonProperties rows={2} />
          </SkeletonSection>
          <SkeletonSection prominent>
            <SkeletonRows rows={4} compact />
          </SkeletonSection>
        </SkeletonRegion>
      ) : null}
      {report ? (
        <>
          <NowSection report={report} />
          <TimelineSection report={report} onStepChange={setStep} />
          <TopicsSection report={report} />
        </>
      ) : null}
    </PageLayout>
  );
}

export function NowSection({ report }: { report: CoverageReport }) {
  const { t, language } = useLocale();
  const { scheduled, present } = report.now;
  return (
    <PageSection
      prominent
      title={t("helpDeskNowTitle")}
      action={
        <time dateTime={report.now.at} className="text-muted-foreground text-sm tabular-nums">
          {formatEventClock(report.now.at, language)}
        </time>
      }
    >
      <dl className="grid items-start gap-x-(--space-within-section) gap-y-(--space-within-section) sm:grid-cols-2">
        <div className="space-y-1">
          <dt className="type-label">{t("helpDeskScheduledCount")}</dt>
          <dd className="type-figure">{scheduled}</dd>
        </div>
        <div className="space-y-1">
          <dt className="type-label">{t("helpDeskPresent")}</dt>
          <dd className="type-figure">{present}</dd>
        </div>
      </dl>
    </PageSection>
  );
}

function TimelineSection({
  report,
  onStepChange,
}: {
  report: CoverageReport;
  onStepChange: (step: number) => void;
}) {
  const { t, language } = useLocale();
  const zone = useEventTimeZone();
  const zoneHint = useEventZoneHint(language);
  const dayLabel = useDayLabel();
  const days = coverageDays(report, zone);
  const slots = days.flatMap((day) => day.slots.map((slot) => ({ ...slot, day: day.day })));
  const nowMs = Date.parse(report.now.at);
  const fallback =
    slots.find((slot) => Date.parse(slot.startsAt) <= nowMs && nowMs < Date.parse(slot.endsAt)) ??
    slots.reduce<(typeof slots)[number] | null>(
      (best, slot) => (!best || slot.scheduled > best.scheduled ? slot : best),
      null,
    );
  const [selectedAt, setSelectedAt] = useState<string | null>(null);
  const selected = slots.find((slot) => slot.startsAt === selectedAt) ?? fallback;
  return (
    <PageSection
      prominent
      title={t("helpDeskTimelineTitle")}
      action={
        <Select
          value={String(report.stepMinutes)}
          onValueChange={(value) => onStepChange(Number(value))}
        >
          <SelectTrigger aria-label={t("helpDeskSlotSize")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end">
            {!STEPS.some((minutes) => minutes === report.stepMinutes) ? (
              <SelectItem value={String(report.stepMinutes)}>
                {formatDurationMinutes(report.stepMinutes, t)}
              </SelectItem>
            ) : null}
            {STEPS.map((minutes) => (
              <SelectItem key={minutes} value={String(minutes)}>
                {formatDurationMinutes(minutes, t)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    >
      {days.length ? (
        <div className="grid min-w-0 items-start gap-x-(--column-gap) gap-y-(--space-within-section) lg:grid-cols-[minmax(0,1fr)_16rem]">
          <CoverageTimeline
            days={days}
            stepMinutes={report.stepMinutes}
            nowAt={report.now.at}
            selected={selected?.startsAt ?? null}
            onSelect={(slot: PlacedSlot) => setSelectedAt(slot.startsAt)}
          />
          {selected ? (
            <div aria-live="polite" className="min-w-0 space-y-3 lg:border-l lg:pl-6">
              <div>
                <p className="type-label">{dayLabel(selected.day)}</p>
                <p className="text-muted-foreground text-sm tabular-nums">
                  {[
                    `${formatEventClock(selected.startsAt, language)}–${formatEventClock(
                      selected.endsAt,
                      language,
                    )}`,
                    zoneHint,
                  ]
                    .filter(Boolean)
                    .join(" ")}
                </p>
              </div>
              <p className="type-figure">
                {selected.scheduled}
                <span className="text-muted-foreground ml-2 text-sm font-normal">
                  {t("helpDeskScheduledCount")}
                </span>
              </p>
              {selected.scheduled > 0 ? (
                <>
                  <CountFacts
                    items={KINDS.map(([kind, label]) => ({
                      label: t(label),
                      count: selected.byKind[kind],
                    }))}
                  />
                  <FigureList
                    size="sm"
                    divided
                    items={selected.topics.map((topic) => ({
                      id: String(topic.id),
                      label: topic.name,
                      value: topic.scheduled,
                    }))}
                  />
                </>
              ) : (
                <StatusBadge tone="warning">{t("helpDeskNoHelpersScheduled")}</StatusBadge>
              )}
            </div>
          ) : null}
        </div>
      ) : (
        <EmptyState art="schedule" inline title={t("helpDeskNoCoverage")} />
      )}
    </PageSection>
  );
}

function TopicsSection({ report }: { report: CoverageReport }) {
  const { t } = useLocale();
  const topics = topicCoverage(report);
  if (topics.length === 0) return null;
  const gap = (topic: TopicCoverage) =>
    topic.uncovered ? (
      <StatusBadge tone="warning">{t("helpDeskCategoryUncovered")}</StatusBadge>
    ) : topic.coveredMinutes === 0 ? (
      <StatusBadge tone="warning">{t("helpDeskNoHelpersScheduled")}</StatusBadge>
    ) : topic.scheduledNow > 0 && topic.availableNow === 0 ? (
      <StatusBadge tone="neutral">{t("helpDeskCategoryNobodyInside")}</StatusBadge>
    ) : null;
  const columns: Column<TopicCoverage>[] = [
    {
      id: "topic",
      header: t("name"),
      cell: (topic) => <span className="type-row-title">{topic.name}</span>,
      sortValue: (topic) => topic.name,
    },
    {
      id: "covered",
      header: t("helpDeskCoveredTime"),
      align: "right",
      cell: (topic) => (
        <span className="tabular-nums">{formatDurationMinutes(topic.coveredMinutes, t)}</span>
      ),
      sortValue: (topic) => topic.coveredMinutes,
    },
    {
      id: "peak",
      header: t("helpDeskPeak"),
      align: "right",
      cell: (topic) => <span className="tabular-nums">{topic.peak}</span>,
      sortValue: (topic) => topic.peak,
    },
    {
      id: "now",
      header: t("helpDeskNowColumn"),
      cell: (topic) => (
        <span className="tabular-nums">
          {t("helpDeskCategoryCoverage", {
            scheduled: topic.scheduledNow,
            available: topic.availableNow,
          })}
        </span>
      ),
      sortValue: (topic) => topic.availableNow,
    },
    { id: "gap", header: t("helpDeskGapColumn"), cell: (topic) => gap(topic) },
  ];
  return (
    <PageSection prominent title={t("helpDeskCategory")}>
      <DataTable
        label={t("helpDeskCategory")}
        data={topics}
        columns={columns}
        getRowId={(topic) => String(topic.id)}
        empty={{ title: t("helpDeskNoCoverage"), art: "schedule" }}
        renderMobileRow={(topic) => (
          <div className="space-y-1 px-2 py-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <span className="font-semibold wrap-anywhere">{topic.name}</span>
              {gap(topic)}
            </div>
            <p className="type-meta tabular-nums wrap-anywhere">
              {[
                `${t("helpDeskCoveredTime")} ${formatDurationMinutes(topic.coveredMinutes, t)}`,
                `${t("helpDeskPeak")} ${topic.peak}`,
                t("helpDeskCategoryCoverage", {
                  scheduled: topic.scheduledNow,
                  available: topic.availableNow,
                }),
              ].join(", ")}
            </p>
          </div>
        )}
      />
    </PageSection>
  );
}
