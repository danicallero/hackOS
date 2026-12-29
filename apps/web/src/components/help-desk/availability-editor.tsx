"use client";
import { instantToWallClock, wallClockToInstant } from "@hackos/shared/event-time";
import {
  availabilityWithin,
  MAX_AVAILABILITY_INTERVALS,
  MAX_INTERVAL_MS,
} from "@hackos/shared/help-desk";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { AvailabilityTimeline } from "@/components/help-desk/availability-timeline";
import { IntervalDialog } from "@/components/help-desk/interval-dialog";
import {
  daysFrom,
  durationMinutes,
  eventDay,
  intervalProblem,
  mergeInterval,
} from "@/components/help-desk/schedule";
import { Button } from "@/components/ui/button";
import { apiErrorText } from "@/lib/api-error-text";
import { formatDurationMinutes, formatEventDate } from "@/lib/datetime";
import { useEventTimeZone } from "@/lib/event-time";
import type { AvailabilityInterval, MyHelperProfile } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

const PREFILL_MS = 2 * 3_600_000;

/** H62 */
export function AvailabilityEditor({
  profile,
  onSave,
  guided = false,
}: {
  profile: Pick<MyHelperProfile, "availability" | "suggestedInterval">;
  /** Every change at once; the hours shown go back to `profile` if it fails. */
  onSave: (intervals: AvailabilityInterval[]) => Promise<unknown>;
  /** The page's own title already asks for the hours. */
  guided?: boolean;
}) {
  const { t, language } = useLocale();
  const zone = useEventTimeZone();
  const [adding, setAdding] = useState(false);
  const [dayPrefill, setDayPrefill] = useState<AvailabilityInterval | null>(null);
  const [editing, setEditing] = useState<AvailabilityInterval | null>(null);
  const [pending, setPending] = useState(false);
  // Shown until the server answers so a dropped stretch does not jump back.
  const [optimistic, setOptimistic] = useState<AvailabilityInterval[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  async function replace(intervals: AvailabilityInterval[]) {
    setPending(true);
    setError(null);
    setOptimistic(intervals);
    try {
      await onSave(intervals);
      return true;
    } catch (err) {
      setError(err);
      return false;
    } finally {
      setPending(false);
      setOptimistic(null);
    }
  }

  const rejectDrag = (problem: string) =>
    toast.warning(problem, { compactTitle: t("toastAvailability"), duration: 5_000 });
  const window = profile.suggestedInterval;
  const stated = availabilityWithin(profile.availability, window);
  function outsideWindow(interval: AvailabilityInterval): string | null {
    if (!window) return null;
    const at = (iso: string) => formatEventDate(iso, language, "dayMonthTime", zone);
    if (Date.parse(interval.startsAt) < Date.parse(window.startsAt))
      return t("helpDeskIntervalTooEarly", { date: at(window.startsAt) });
    if (Date.parse(interval.endsAt) > Date.parse(window.endsAt))
      return t("helpDeskIntervalTooLate", { date: at(window.endsAt) });
    return null;
  }
  const plannedDays = window ? windowDays(window, zone) : [];
  function place(interval: AvailabilityInterval, others: AvailabilityInterval[]) {
    const outside = outsideWindow(interval);
    if (outside) return rejectDrag(outside);
    const merged = mergeInterval(others, interval);
    const touched = merged.find(
      (item) =>
        Date.parse(item.startsAt) <= Date.parse(interval.startsAt) &&
        Date.parse(item.endsAt) >= Date.parse(interval.endsAt),
    );
    if (touched && intervalProblem(touched, []) === "tooLong") {
      return rejectDrag(t("helpDeskIntervalTooLong"));
    }
    void replace(merged);
  }
  function prefillFor(day: string): AvailabilityInterval | null {
    if (!window) return null;
    const clock = instantToWallClock(window.startsAt, zone).slice(10, 16);
    const startsAt = wallClockToInstant(`${day}${clock}`, zone);
    if (!startsAt) return null;
    const closes = Date.parse(window.endsAt);
    const start = Math.max(
      Date.parse(window.startsAt),
      Math.min(Date.parse(startsAt), closes - PREFILL_MS),
    );
    const end = Math.min(closes, start + PREFILL_MS);
    return { startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString() };
  }

  return (
    <div className="space-y-3">
      <div className="flex min-h-control items-center justify-between gap-3">
        {!guided && <h3 className="type-subheading">{t("helpDeskPlanTitle")}</h3>}
        <Button
          type="button"
          variant="outline"
          className="ml-auto"
          disabled={pending || stated.length >= MAX_AVAILABILITY_INTERVALS}
          onClick={() => {
            setError(null);
            setEditing(null);
            setDayPrefill(null);
            setAdding(true);
          }}
        >
          <PlusIcon aria-hidden="true" />
          {t("helpDeskAddInterval")}
        </Button>
      </div>
      {stated.length >= MAX_AVAILABILITY_INTERVALS ? (
        <p className="text-muted-foreground text-sm">
          {t("helpDeskIntervalLimit", { count: MAX_AVAILABILITY_INTERVALS })}
        </p>
      ) : null}
      <AvailabilityTimeline
        intervals={optimistic ?? stated}
        days={plannedDays}
        fixedDays={Boolean(window)}
        notBefore={window?.startsAt}
        onCreate={(interval) => {
          if (!pending) place(interval, stated);
        }}
        onChange={(interval, next) => {
          if (pending) return;
          place(
            next,
            stated.filter((item) => item.startsAt !== interval.startsAt),
          );
        }}
        onAddDay={(day) => {
          setError(null);
          setEditing(null);
          setDayPrefill(prefillFor(day));
          setAdding(true);
        }}
        onEdit={(interval) => {
          setError(null);
          setEditing(interval);
          setAdding(true);
        }}
      />
      {!guided && (
        <p className="text-muted-foreground text-sm text-pretty">{t("helpDeskPlanNote")}</p>
      )}
      {error && !adding ? (
        <ContextualError message={apiErrorText(error, t, t("helpDeskSaveError"))} />
      ) : null}
      {adding ? (
        <AddIntervalDialog
          existing={stated.filter((item) => item.startsAt !== editing?.startsAt)}
          suggested={editing ?? dayPrefill ?? profile.suggestedInterval}
          editing={!!editing}
          outside={outsideWindow}
          pending={pending}
          error={error}
          onClose={() => setAdding(false)}
          onRemove={
            editing
              ? async () => {
                  if (await replace(stated.filter((item) => item.startsAt !== editing.startsAt)))
                    setAdding(false);
                }
              : undefined
          }
          onAdd={async (interval) => {
            if (
              await replace(
                editing
                  ? stated.map((item) => (item.startsAt === editing.startsAt ? interval : item))
                  : [...stated, interval],
              )
            )
              setAdding(false);
          }}
        />
      ) : null}
    </div>
  );
}

/** Stored out-of-window intervals must not add lines. */
function windowDays(window: AvailabilityInterval, zone: string): string[] {
  // A window that ends at midnight has nothing left of the day that starts then.
  const lastInstant = new Date(Date.parse(window.endsAt) - 1).toISOString();
  return daysFrom(eventDay(window.startsAt, zone), eventDay(lastInstant, zone));
}

function AddIntervalDialog({
  existing,
  suggested,
  editing,
  outside,
  pending,
  error,
  onClose,
  onAdd,
  onRemove,
}: {
  /** H62: why the hours are out of the window; null inside it. */
  outside: (interval: AvailabilityInterval) => string | null;
  existing: AvailabilityInterval[];
  editing: boolean;
  suggested: AvailabilityInterval | null | undefined;
  pending: boolean;
  error: unknown;
  onClose: () => void;
  onAdd: (interval: AvailabilityInterval) => void;
  onRemove?: () => void;
}) {
  const { t } = useLocale();
  const initial = suggested
    ? {
        startsAt: suggested.startsAt,
        endsAt: new Date(
          Math.min(Date.parse(suggested.endsAt), Date.parse(suggested.startsAt) + MAX_INTERVAL_MS),
        ).toISOString(),
      }
    : null;
  return (
    <IntervalDialog
      title={t(editing ? "helpDeskEditIntervalTitle" : "helpDeskAddInterval")}
      submitLabel={t(editing ? "saveChanges" : "helpDeskAddInterval")}
      removeLabel={t("helpDeskIntervalRemove")}
      initial={initial}
      incompleteMessage={t("helpDeskIntervalIncomplete")}
      validate={(interval) => {
        const reason = outside(interval);
        if (reason) return reason;
        const problem = intervalProblem(interval, existing);
        return problem === "overlap"
          ? t("helpDeskIntervalOverlap")
          : problem === "tooLong"
            ? t("helpDeskIntervalTooLong")
            : null;
      }}
      summary={(interval) => formatDurationMinutes(durationMinutes(interval), t)}
      pending={pending}
      error={error}
      onClose={onClose}
      onSave={onAdd}
      onRemove={onRemove}
    />
  );
}
