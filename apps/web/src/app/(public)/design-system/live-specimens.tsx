"use client";

import { useState } from "react";
import { ChartCard } from "@/app/(app)/logistics/stats/chart-card";
import type { StatsChartType } from "@/app/(app)/logistics/stats/stats-chart";
import { EmptyState } from "@/components/common/empty-state";
import { KpiStrip } from "@/components/common/kpi-strip";
import { Lane, LaneSection, LiveBar } from "@/components/common/live-bar";
import { PageHeader } from "@/components/common/page-header";
import { PageRow, RowList } from "@/components/common/page-section";
import { UnderlineNav } from "@/components/common/underline-nav";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { useLocale } from "@/lib/i18n";
import {
  designSystemHref,
  SAMPLE_BY_ROLE,
  SAMPLE_DOOR,
  SAMPLE_QUEUE,
  SAMPLE_SIGNUPS,
  type SampleQueueEntry,
} from "./samples";

type Phase = "before" | "during" | "after";

/** T5 Dashboard: one band of figures under the views, each linking to its list, then charts. */
export function DashboardSpecimen() {
  const { t } = useLocale();
  const [phase, setPhase] = useState<Phase>("before");
  const [signupsType, setSignupsType] = useState<StatsChartType>("line");
  const [rolesType, setRolesType] = useState<StatsChartType>("bar");
  return (
    <Tabs value={phase} onValueChange={(value) => setPhase(value as Phase)}>
      <PageHeader
        headingLevel={2}
        reserveNavigation={false}
        title={t("logisticsStats")}
        nav={
          <UnderlineNav
            label={t("eventPhaseLabel")}
            value={phase}
            onValueChange={setPhase}
            items={[
              { value: "before", label: t("phaseBefore") },
              { value: "during", label: t("phaseDuring") },
              { value: "after", label: t("phaseAfter") },
            ]}
          />
        }
      />
      <div className="space-y-(--page-section-gap)">
        <KpiStrip
          label={t("phaseBefore")}
          items={[
            {
              id: "submitted",
              label: t("designSystemSampleSubmitted"),
              value: 534,
              href: designSystemHref("index"),
            },
            {
              id: "confirmed",
              label: t("confirmed"),
              value: 312,
              meter: 312 / 500,
              href: designSystemHref("index"),
            },
            { id: "accredited", label: t("accredited"), value: null },
            { id: "projects", label: t("projects"), value: 64 },
          ]}
        />
        <div className="grid gap-4 lg:grid-cols-2">
          <ChartCard
            title={t("designSystemSampleSignups")}
            rows={SAMPLE_SIGNUPS}
            chartType={signupsType}
            onChartTypeChange={setSignupsType}
          />
          <ChartCard
            title={t("designSystemSampleByRole")}
            rows={SAMPLE_BY_ROLE}
            chartType={rolesType}
            onChartTypeChange={setRolesType}
          />
        </div>
      </div>
    </Tabs>
  );
}

/** T6 Live console: the pinned live bar (scope, figures, connection, state action), then lanes. */
export function ConsoleSpecimen() {
  const { t } = useLocale();
  const [paused, setPaused] = useState(false);
  const [door, setDoor] = useState<SampleQueueEntry[]>(SAMPLE_DOOR);
  const [queue, setQueue] = useState<SampleQueueEntry[]>(SAMPLE_QUEUE);
  const [evaluated, setEvaluated] = useState(2);
  const call = (entry: SampleQueueEntry) => {
    setQueue((current) => current.filter((item) => item.id !== entry.id));
    setDoor((current) => [...current, entry]);
  };
  const finish = (entry: SampleQueueEntry) => {
    setDoor((current) => current.filter((item) => item.id !== entry.id));
    setEvaluated((count) => count + 1);
  };
  return (
    <div className="space-y-(--page-section-gap)">
      <PageHeader headingLevel={2} reserveNavigation={false} title={t("judging")} />
      <div>
        <LiveBar
          scope={<span className="text-sm font-medium">{t("designSystemSampleRoom")}</span>}
          connected={!paused}
          action={
            <Button variant={paused ? "default" : "outline"} onClick={() => setPaused(!paused)}>
              {t(paused ? "resume" : "pause")}
            </Button>
          }
        >
          <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <div className="flex gap-1.5">
              <dt className="text-muted-foreground">{t("designSystemSampleEvaluated")}</dt>
              <dd className="font-semibold tabular-nums">{evaluated}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt className="text-muted-foreground">{t("designSystemSampleRemaining")}</dt>
              <dd className="font-semibold tabular-nums">{door.length + queue.length}</dd>
            </div>
          </dl>
        </LiveBar>
        <Lane className="pt-6 lg:grid lg:grid-cols-2 lg:gap-10">
          <LaneSection title={t("designSystemSampleAtDoor")} count={door.length}>
            {door.length === 0 && (
              <EmptyState inline title={t("designSystemSampleDoorEmpty")} className="pt-3" />
            )}
            <RowList>
              {door.map((entry) => (
                <PageRow
                  key={entry.id}
                  href={null}
                  title={entry.project}
                  subtitle={entry.team}
                  trailing={
                    <Button variant="outline" disabled={paused} onClick={() => finish(entry)}>
                      {t("designSystemSampleFinish")}
                    </Button>
                  }
                />
              ))}
            </RowList>
          </LaneSection>
          <LaneSection title={t("judgingQueue")} count={queue.length}>
            {queue.length === 0 && (
              <EmptyState inline title={t("designSystemSampleQueueEmpty")} className="pt-3" />
            )}
            <RowList>
              {queue.map((entry) => (
                <PageRow
                  key={entry.id}
                  href={null}
                  title={entry.project}
                  subtitle={entry.team}
                  trailing={
                    <Button variant="outline" disabled={paused} onClick={() => call(entry)}>
                      {t("call")}
                    </Button>
                  }
                />
              ))}
            </RowList>
          </LaneSection>
        </Lane>
      </div>
    </div>
  );
}
