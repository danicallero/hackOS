"use client";

import { useId } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { type Column, DataTable } from "@/components/common/data-table";
import { PageSection } from "@/components/common/page-section";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useLocale } from "@/lib/i18n";
import { shortNumber } from "./plan-text";
import type { SimulatedPlan, useSimulatedDays } from "./use-simulated-days";

const LATE = [0, 10, 20];
const MISSING = [0, 5, 10];

export interface Luck {
  late: number;
  missing: number;
}

function ShareSelect({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  options: number[];
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  const { t } = useLocale();
  const id = useId();
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={String(value)}
        disabled={disabled}
        onValueChange={(next) => onChange(Number(next))}
      >
        <SelectTrigger id={id} className="w-full sm:w-44">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((share) => (
            <SelectItem key={share} value={String(share)}>
              {share === 0 ? t("judgingPlanNone") : `${share} %`}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

interface Row {
  id: string;
  name: string;
  rooms: number;
  plan: SimulatedPlan;
}

function Results({ rows, time }: { rows: Row[]; time: (minutes: number) => string }) {
  const { t, language } = useLocale();
  const columns: Column<Row>[] = [
    {
      id: "plan",
      header: t("judgingPlanPlan"),
      className: "type-row-title",
      cell: (row) => row.name,
    },
    {
      id: "rooms",
      header: t("judgingPlanRoomsLabel"),
      width: "w-20",
      align: "right",
      cell: (row) => row.rooms,
    },
    {
      id: "average",
      header: t("judgingPlanAverageEnd"),
      width: "w-32",
      align: "right",
      cell: (row) => time(row.plan.summary.averageFinish),
    },
    {
      id: "worst",
      header: t("judgingPlanWorstEnd"),
      width: "w-32",
      align: "right",
      cell: (row) => time(row.plan.summary.worstFinish),
    },
    {
      id: "waits",
      header: t("judgingPlanLongWaits"),
      width: "w-40",
      align: "right",
      cell: (row) => shortNumber(row.plan.summary.longWaitTeams, language),
    },
  ];
  return (
    <DataTable
      label={t("judgingPlanSimulation")}
      columns={columns}
      data={rows}
      getRowId={(row) => row.id}
      empty={{ title: t("judgingPlanSimulation"), art: "list" }}
    />
  );
}

export function PlanSimulation({
  days,
  outdated,
  rows,
  luck,
  disabled,
  time,
  onLuck,
  onRun,
}: {
  days: ReturnType<typeof useSimulatedDays>;
  /** The plan has changed since. */
  outdated: boolean;
  rows: Row[];
  luck: Luck;
  disabled: boolean;
  time: (minutes: number) => string;
  onLuck: (luck: Luck) => void;
  onRun: () => void;
}) {
  const { t } = useLocale();
  const { state, cancel } = days;
  const running = state.status === "running";
  return (
    <PageSection title={t("judgingPlanSimulation")}>
      <div className="space-y-(--space-within-section) pt-2">
        <p className="max-w-prose text-sm text-muted-foreground">
          {t("judgingPlanSimulationHelp")}
        </p>
        <div className="flex flex-wrap items-end gap-3 max-sm:flex-col max-sm:items-stretch">
          <ShareSelect
            label={t("judgingPlanLateTeams")}
            value={luck.late}
            options={LATE}
            disabled={running}
            onChange={(late) => onLuck({ ...luck, late })}
          />
          <ShareSelect
            label={t("judgingPlanMissingTeams")}
            value={luck.missing}
            options={MISSING}
            disabled={running}
            onChange={(missing) => onLuck({ ...luck, missing })}
          />
          {running ? (
            <Button variant="outline" onClick={cancel}>
              {t("cancel")}
            </Button>
          ) : (
            <Button variant="outline" disabled={disabled} onClick={onRun}>
              {t("judgingPlanSimulate")}
            </Button>
          )}
        </div>
        {running && (
          <Progress
            value={Math.round(state.progress * 100)}
            aria-label={t("judgingPlanSimulating")}
          />
        )}
        {state.status === "failed" && (
          <ContextualError message={t("judgingPlanSimulationFailed")} />
        )}
        <div aria-live="polite">
          {outdated && <p className="type-meta">{t("judgingPlanSimulationOutdated")}</p>}
        </div>
        {rows.length > 0 && <Results rows={rows} time={time} />}
      </div>
    </PageSection>
  );
}
