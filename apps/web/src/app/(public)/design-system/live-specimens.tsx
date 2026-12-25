"use client";

import { useState } from "react";
import { ChartCard } from "@/app/(app)/logistics/stats/chart-card";
import { EmptyState } from "@/components/common/empty-state";
import { KpiStrip } from "@/components/common/kpi-strip";
import { Lane, LaneSection, LiveBar } from "@/components/common/live-bar";
import { PageHeader } from "@/components/common/page-header";
import { PageRow, RowList } from "@/components/common/page-section";
import type { StatsChartType } from "@/components/common/stats-chart";
import { UnderlineNav } from "@/components/common/underline-nav";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useLocale } from "@/lib/i18n";
import {
  designSystemHref,
  SAMPLE_BY_ROLE,
  SAMPLE_DOOR,
  SAMPLE_QUEUE,
  SAMPLE_ROLE_LABELS,
  SAMPLE_SIGNUPS,
  type SampleQueueEntry,
} from "./samples";

type Phase = "before" | "during" | "after";

const PHASES = [
  { id: "before", label: "phaseBefore", accredited: null, projects: 0, roles: [312, 24, 18, 9] },
  { id: "during", label: "phaseDuring", accredited: 287, projects: 41, roles: [246, 21, 11, 9] },
  { id: "after", label: "phaseAfter", accredited: 298, projects: 64, roles: [251, 22, 16, 9] },
] as const;

const list = designSystemHref("index");
const confirmedList = designSystemHref("index", "&subset=confirmed");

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
            items={PHASES.map((item) => ({ value: item.id, label: t(item.label) }))}
          />
        }
      />
      {PHASES.map((item) => (
        <TabsContent key={item.id} value={item.id} className="space-y-(--space-within-section)">
          <KpiStrip
            label={t(item.label)}
            items={[
              {
                id: "submitted",
                label: t("designSystemSampleSubmitted"),
                value: 534,
                href: list,
              },
              {
                id: "confirmed",
                label: t("confirmed"),
                value: 312,
                meter: 312 / 500,
                href: confirmedList,
              },
              {
                id: "accredited",
                label: t("accredited"),
                value: item.accredited,
                href: confirmedList,
              },
              { id: "projects", label: t("projects"), value: item.projects, href: list },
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
              rows={SAMPLE_BY_ROLE.map((row, index) => ({
                label: t(SAMPLE_ROLE_LABELS[row.label]),
                n: item.roles[index],
              }))}
              chartType={rolesType}
              onChartTypeChange={setRolesType}
            />
          </div>
        </TabsContent>
      ))}
    </Tabs>
  );
}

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
    <div className="space-y-(--space-within-section)">
      <PageHeader headingLevel={2} reserveNavigation={false} title={t("judging")} />
      <div>
        <LiveBar
          scope={<span className="type-row-title">{t("designSystemSampleRoom")}</span>}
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
        <Lane className="pt-6 lg:grid lg:grid-cols-2 lg:gap-x-(--column-gap)">
          <LaneSection title={t("designSystemSampleAtDoor")} count={door.length}>
            {door.length === 0 && (
              <EmptyState art="queueGoToDoor" title={t("designSystemSampleDoorEmpty")} />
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
              <EmptyState art="contacts" title={t("designSystemSampleQueueEmpty")} />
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
