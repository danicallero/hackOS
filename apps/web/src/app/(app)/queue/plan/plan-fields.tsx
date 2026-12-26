"use client";

import type { JudgingPlannerData } from "@hackos/shared/judging-plan";
import { useId } from "react";
import { DateTimeInput } from "@/components/common/datetime-input";
import { Disclosure } from "@/components/common/disclosure-button";
import { Hint } from "@/components/ui/hint";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { fromDatetimeLocal, toDatetimeLocal } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import type { PlanDraft, PlanView } from "./plan-model";
import { PlanNumber } from "./plan-number";

const THIS_EVENT = "event";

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
  onDraft,
  onSource,
}: {
  data: JudgingPlannerData;
  draft: PlanDraft;
  view: PlanView;
  /** A date of the event, in words. */
  eventTime: (iso: string) => string;
  onDraft: (change: Partial<PlanDraft>) => void;
  onSource: (eventKey: string | null) => void;
}) {
  const { t } = useLocale();
  const source = useId();
  const typed = draft.projects !== null && draft.projects !== view.knownProjects;
  const projectsHint = draft.source
    ? t("judgingPlanPastProjects", { count: view.knownProjects })
    : typed
      ? t("judgingPlanTypedProjects", { count: view.knownProjects })
      : data.drafts > 0
        ? t("judgingPlanRealProjects", { count: data.drafts })
        : t("judgingPlanEventProjects");
  const inTheEvent = (own: string | null, now: string | null) =>
    own !== null && own !== now && now !== null
      ? t("judgingPlanInTheEvent", { value: eventTime(now) })
      : null;
  const startField = !data.started && (
    <TimeField
      label={t("judgingPlanStart")}
      value={draft.startsAt ?? data.startsAt}
      real={inTheEvent(draft.startsAt, data.startsAt)}
      onChange={(startsAt) => onDraft({ startsAt })}
    />
  );
  const row = "grid items-start gap-4 sm:grid-cols-[12rem_16rem_16rem]";
  // Without judging hours nothing can be said about the end, so the start is asked for first.
  const startIsMissing = data.startsAt === null;
  // During the judging the teams are the real ones, and the end takes the column of a date.
  const asksProjects = !data.started || draft.source !== null;
  return (
    <div className="space-y-3">
      <div className={asksProjects ? row : "sm:w-64"}>
        {asksProjects && (
          <PlanNumber
            label={t("judgingPlanProjects")}
            hint={projectsHint}
            value={view.projects}
            max={2000}
            onChange={(projects) => onDraft({ projects })}
          />
        )}
        {startIsMissing && startField}
        <TimeField
          label={t("judgingPlanEnd")}
          value={draft.endsAt ?? data.endsAt}
          real={inTheEvent(draft.endsAt, data.endsAt)}
          onChange={(endsAt) => onDraft({ endsAt })}
        />
      </div>
      <Disclosure label={t("judgingPlanMoreOptions")}>
        <div className={row}>
          <PlanNumber
            label={t("judgingPlanMargin")}
            hint={t("judgingPlanMarginHint")}
            value={view.marginMinutes}
            max={600}
            onChange={(marginMinutes) => onDraft({ marginMinutes })}
          />
          {!startIsMissing && startField}
          {data.pastEditions.length > 0 && (
            <div className="space-y-2">
              <Label htmlFor={source}>{t("judgingPlanSource")}</Label>
              <Select
                value={draft.source ?? THIS_EVENT}
                onValueChange={(next) => onSource(next === THIS_EVENT ? null : next)}
              >
                <SelectTrigger id={source} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={THIS_EVENT}>{t("judgingPlanThisEvent")}</SelectItem>
                  {data.pastEditions.map((edition) => (
                    <SelectItem key={edition.eventKey} value={edition.eventKey}>
                      {t("judgingPlanLike", { edition: edition.name })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
      </Disclosure>
    </div>
  );
}
