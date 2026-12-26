"use client";

import { useId } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { Disclosure } from "@/components/common/disclosure-button";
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

/** The result in words: the usual end, the worst one, and whether other rooms would help. */
function Result({
  plan,
  suggested,
  suggestedRooms,
  time,
}: {
  plan: SimulatedPlan;
  suggested: SimulatedPlan | undefined;
  suggestedRooms: number;
  time: (minutes: number) => string;
}) {
  const { t, language } = useLocale();
  const ends = ({ summary }: SimulatedPlan) => ({
    average: time(summary.averageFinish),
    worst: time(summary.worstFinish),
  });
  const waits = plan.summary.longWaitTeams;
  return (
    <div data-plan-simulated="" className="max-w-prose space-y-1 text-sm">
      <p className="font-medium">{t("judgingPlanSimulated", ends(plan))}</p>
      {waits > 0 && (
        <p>{t("judgingPlanLongWaitsCount", { count: shortNumber(waits, language) })}</p>
      )}
      {suggested && (
        <p>{t("judgingPlanSimulatedSuggested", { ...ends(suggested), count: suggestedRooms })}</p>
      )}
      <p className="text-muted-foreground">{t("judgingPlanSimulatedBars")}</p>
    </div>
  );
}

export function PlanSimulation({
  days,
  plans,
  outdated,
  suggestedRooms,
  luck,
  disabled,
  time,
  onLuck,
  onRun,
}: {
  days: ReturnType<typeof useSimulatedDays>;
  /** Of the plan on screen, and with the suggested rooms when they differ. */
  plans: SimulatedPlan[] | null;
  /** The plan has changed since. */
  outdated: boolean;
  suggestedRooms: number;
  luck: Luck;
  disabled: boolean;
  time: (minutes: number) => string;
  onLuck: (luck: Luck) => void;
  onRun: () => void;
}) {
  const { t } = useLocale();
  const { state, cancel } = days;
  const running = state.status === "running";
  const [plan, suggested] = plans ?? [];
  return (
    <Disclosure label={t("judgingPlanSimulation")}>
      <div className="space-y-4">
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
          {plan && (
            <Result plan={plan} suggested={suggested} suggestedRooms={suggestedRooms} time={time} />
          )}
        </div>
      </div>
    </Disclosure>
  );
}
