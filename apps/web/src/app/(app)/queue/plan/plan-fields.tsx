"use client";

import type { JudgingPlannerData } from "@hackos/shared/judging-plan";
import { useId } from "react";
import { DateTimeInput } from "@/components/common/datetime-input";
import { Hint } from "@/components/ui/hint";
import { Label } from "@/components/ui/label";
import { fromDatetimeLocal, toDatetimeLocal } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import type { PlanDraft, PlanView } from "./plan-model";
import { PlanNumber } from "./plan-number";

function TimeField({
  label,
  value,
  real,
  onChange,
}: {
  label: string;
  value: string | null;
  /** Null when the plan follows the event. */
  real: string | null;
  onChange: (value: string | null) => void;
}) {
  const id = useId();
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <DateTimeInput
        id={id}
        value={toDatetimeLocal(value ?? "")}
        onChange={(next) => onChange(next ? fromDatetimeLocal(next) : null)}
        aria-describedby={real ? `${id}-hint` : undefined}
      />
      {real && <Hint id={`${id}-hint`}>{real}</Hint>}
    </div>
  );
}

export function PlanFields({
  data,
  draft,
  view,
  eventTime,
  action,
  onDraft,
}: {
  data: JudgingPlannerData;
  draft: PlanDraft;
  view: PlanView;
  /** A date of the event, in words. */
  eventTime: (iso: string) => string;
  /** Beside the projects, level with their field. */
  action?: React.ReactNode;
  onDraft: (change: Partial<PlanDraft>) => void;
}) {
  const { t } = useLocale();
  const inTheEvent = (own: string | null, now: string | null) =>
    own !== null && own !== now && now !== null
      ? t("judgingPlanInTheEvent", { value: eventTime(now) })
      : null;
  // During the judging it goes on from now, with the teams that are left.
  return (
    <div
      className={
        data.started
          ? "sm:w-64"
          : "grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-[auto_16rem_16rem] xl:justify-start"
      }
    >
      {!data.started && (
        <>
          <div className="flex items-start gap-3 sm:max-xl:col-span-2">
            <PlanNumber
              className="w-32 shrink-0"
              label={t("judgingPlanProjects")}
              hint={
                view.projects === data.projects
                  ? undefined
                  : t("judgingPlanInTheEvent", { value: String(data.projects) })
              }
              value={view.projects}
              max={2000}
              onChange={(projects) => onDraft({ projects })}
            />
            {action && <div className="pt-7">{action}</div>}
          </div>
          <TimeField
            label={t("judgingPlanStart")}
            value={draft.startsAt ?? data.startsAt}
            real={inTheEvent(draft.startsAt, data.startsAt)}
            onChange={(startsAt) => onDraft({ startsAt })}
          />
        </>
      )}
      <TimeField
        label={t("judgingPlanEnd")}
        value={draft.endsAt ?? data.endsAt}
        real={inTheEvent(draft.endsAt, data.endsAt)}
        onChange={(endsAt) => onDraft({ endsAt })}
      />
    </div>
  );
}
