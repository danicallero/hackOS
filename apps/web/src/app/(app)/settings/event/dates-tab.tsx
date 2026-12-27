"use client";

// H11, H17, H24, H30, H39, H47-H49, H52

import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { CheckboxRow, Row, RowGroup } from "@/components/common/form-rows";
import { LoadFailure } from "@/components/common/load-failure";
import { AnnotatedSection } from "@/components/common/settings-layout";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { EventPhaseDisplay, useEventPhase } from "@/components/public/timer";
import { Skeleton } from "@/components/ui/skeleton";
import { useCategorySaveState } from "@/hooks/use-category-save-state";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useSaveError } from "@/hooks/use-save-error";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate, fromLocalInputValue, toLocalInputValue } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { EventDatesConfig, Language } from "@/lib/types";
import { ConfigForm } from "./config-form";
import { DateRow, dateRowId } from "./date-row";
import {
  ACCESS_CAPABILITIES,
  type Access,
  changedDates,
  closesAfterJudgingStarts,
  type DateIssue,
  dateIssues,
  editableMoments,
  FOLLOW,
  groupByDay,
  isFollowing,
  type Moment,
  type MomentKey,
  resolvedValue,
  savedValues,
  suggestedDay,
  type Values,
  withoutBlanks,
} from "./dates-model";
import { useEventConfig } from "./event-config-context";
import { JudgingRestSection, useJudgingRest } from "./judging-rest-section";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

type Edits = Partial<Values>;

const withEdits = (stored: Values, edits: Edits) => ({ ...stored, ...edits }) as Values;

interface Editing {
  edits: Edits;
  /** Errors are checked against finished typing only. */
  settled: Edits;
  /** Rows are placed from these so an open row never moves away. */
  placed: Edits;
  open: MomentKey | null;
  custom: boolean;
  showStartCountdown?: boolean;
}

const UNEDITED: Editing = { edits: {}, settled: {}, placed: {}, open: null, custom: false };

/** Wall clocks carry no zone: read as UTC so nothing shifts them. */
const formatWall = (
  value: string,
  language: Language,
  preset: "clock" | "dayMonthTime" | "weekdayLong" | "dateLong",
) => formatEventDate(`${value.length === 10 ? `${value}T00:00` : value}Z`, language, preset, "UTC");

const DATE_SECTION_ROWS = [1, 4, 4];

export function DatesTab({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const { t } = useLocale();
  const access: Access = {
    event: useCan(ACCESS_CAPABILITIES.event),
    presence: useCan(ACCESS_CAPABILITIES.presence),
    judging: useCan(ACCESS_CAPABILITIES.judging),
    applications: useCan(ACCESS_CAPABILITIES.applications),
  };
  const {
    data: saved,
    error,
    reload,
    refresh,
    mutate,
  } = useServerResource(["event", "dates"], (signal) =>
    api.get<EventDatesConfig>("/api/event/dates", { signal }),
  );
  useLiveReload(REALTIME_SCOPES.PUBLIC_CONTENT, [EVENTS.DATA_CHANGED], refresh);

  if (error) {
    return <LoadFailure title={t("couldNotLoadDates")} error={error} onRetry={reload} />;
  }
  if (!saved) {
    return (
      <SkeletonRegion className="max-w-4xl">
        {DATE_SECTION_ROWS.map((rows, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed placeholder geometry.
          <AnnotatedSection key={index} title={<Skeleton className="h-[1lh] w-36" />}>
            <SkeletonRows rows={rows} />
          </AnnotatedSection>
        ))}
      </SkeletonRegion>
    );
  }
  return <DatesForm saved={saved} access={access} onSaved={mutate} onDirtyChange={onDirtyChange} />;
}

function CountdownRow({ values, saved }: { values: Values; saved: EventDatesConfig }) {
  const instant = (value: string) => fromLocalInputValue(value, saved.timezone);
  const phase = useEventPhase({
    name: null,
    tagline: null,
    timezone: "",
    hackingStartsAt: instant(values.hackingStartsAt),
    hackingEndsAt: instant(values.hackingEndsAt),
    showStartCountdown: saved.showStartCountdown,
    judgingStartsAt: instant(values.judgingStartsAt),
    judgingEndsAt: instant(values.judgingEndsAt),
  });
  if (phase.kind === "none") return null;
  return (
    <Row className="py-3">
      <EventPhaseDisplay phase={phase} className="type-section-title tabular-nums" />
    </Row>
  );
}

function DatesForm({
  saved,
  access,
  onSaved,
  onDirtyChange,
}: {
  saved: EventDatesConfig;
  access: Access;
  onSaved: (next: EventDatesConfig) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { t, language } = useLocale();
  const { retry: reloadEventConfig } = useEventConfig();
  const [editing, setEditing] = useState<Editing>(UNEDITED);
  const [pending, setPending] = useState(false);
  const countdownId = useId();
  const anchor = useRef<{ key: MomentKey; top: number } | null>(null);

  const moments = editableMoments(saved, access);
  const stored = savedValues(saved, access);
  const values = withEdits(stored, editing.edits);
  const rest = useJudgingRest({
    enabled: access.judging,
    timezone: saved.timezone,
    judgingStartsAt: values.judgingStartsAt,
  });
  const { saveError, failSave, clearSaveError } = useSaveError(
    JSON.stringify([editing.edits, rest.draft]),
  );
  const placed = editing.open === null ? values : withEdits(stored, editing.placed);
  const settled = withEdits(stored, editing.settled);
  const issues = dateIssues(moments, settled, saved, Date.now());
  const showStartCountdown = editing.showStartCountdown ?? saved.showStartCountdown;
  const changes = {
    ...changedDates(moments, saved, stored, values),
    ...(showStartCountdown !== saved.showStartCountdown ? { showStartCountdown } : {}),
  };
  const datesDirty = Object.keys(changes).length > 0;
  const dirty = datesDirty || rest.part.dirty;
  const [, setSaveState] = useCategorySaveState(dirty, onDirtyChange);
  const byKey = new Map(moments.map((moment) => [moment.key, moment]));

  // A closed row may land on another day: keep it under the pointer, with focus (R004).
  // biome-ignore lint/correctness/useExhaustiveDependencies: opening or closing a row is what moves the list.
  useLayoutEffect(() => {
    const target = anchor.current;
    anchor.current = null;
    const row = target && document.getElementById(dateRowId(target.key));
    if (!row) return;
    row.focus({ preventScroll: true });
    window.scrollBy({ top: row.getBoundingClientRect().top - target.top, behavior: "instant" });
    row.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [editing.open]);

  function openRow(key: MomentKey | null) {
    setEditing((current) => {
      const edits = withoutBlanks(moments, current.edits);
      const now = withEdits(stored, edits);
      const moment = key && byKey.get(key);
      return {
        ...current,
        edits,
        settled: edits,
        placed: edits,
        open: key,
        custom: !!moment && !isFollowing(moment, now) && now[moment.key] !== "",
      };
    });
  }

  function toggle(key: MomentKey) {
    const row = document.getElementById(dateRowId(key));
    anchor.current = { key, top: row?.getBoundingClientRect().top ?? 0 };
    openRow(editing.open === key ? null : key);
  }

  const change = (key: MomentKey, value: string, custom: boolean) =>
    setEditing((current) => ({
      ...current,
      custom,
      edits: { ...current.edits, [key]: value },
    }));

  function proposedValue(moment: Moment): string {
    const own = stored[moment.key];
    if (own && own !== FOLLOW) return own;
    if (moment.follows) return values[moment.follows.key];
    if (moment.key === "eventReminderScheduledAt") {
      const start = fromLocalInputValue(values.eventStartsAt, saved.timezone);
      const dayBefore = start ? Date.parse(start) - DAY_MS : 0;
      const sendAt = new Date(Math.max(Date.now() + HOUR_MS, dayBefore));
      return toLocalInputValue(sendAt.toISOString(), saved.timezone);
    }
    const day = suggestedDay(moments, values, moment.key);
    return day && `${day}T00:00`;
  }

  function issueText(issue: DateIssue): string {
    if (issue.kind === "reminderDetails") return t("eventReminderNeedsDetails");
    if (issue.kind === "reminderDate") return t("eventReminderInvalidDate");
    const earlier = byKey.get(issue.earlier);
    if (!earlier) return t("mustBeAfterStartTime");
    return t("dateMustFollow", {
      name: t(earlier.label),
      date: formatWall(resolvedValue(earlier, settled), language, "dayMonthTime"),
    });
  }

  function reminderStatus(moment: Moment): string | undefined {
    if (moment.key !== "eventReminderScheduledAt") return undefined;
    if (saved.eventReminder?.status === "queued")
      return t("eventReminderQueued", { count: saved.eventReminder.recipient_count });
    return saved.eventReminder?.status === "expired" ? t("eventReminderExpired") : undefined;
  }

  function savedText(moment: Moment): string | undefined {
    const was = resolvedValue(moment, stored);
    if (was === resolvedValue(moment, values)) return undefined;
    return was ? formatWall(was, language, "dayMonthTime") : t("withoutDate");
  }

  async function saveDates() {
    onSaved(await api.patch<EventDatesConfig>("/api/event/dates", changes));
    setEditing(UNEDITED);
    void reloadEventConfig();
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || !dirty || rest.part.invalid) return;
    const [invalid] = dateIssues(moments, values, saved, Date.now()).keys();
    if (invalid) {
      openRow(invalid);
      const row = document.getElementById(dateRowId(invalid));
      row?.focus();
      row?.scrollIntoView({ block: "center" });
      return;
    }
    setPending(true);
    setSaveState("saving");
    clearSaveError();
    const saves = [
      { dirty: datesDirty, save: saveDates, error: t("couldNotSaveDates") },
      { ...rest.part, error: t(rest.part.saveErrorKey) },
    ].filter((part) => part.dirty);
    // H20: teams must be able to choose before the judging starts, also between the two saves.
    const startsEarlier =
      values.judgingStartsAt !== "" && values.judgingStartsAt < stored.judgingStartsAt;
    if (startsEarlier) saves.reverse();
    const failures: string[] = [];
    for (const part of saves) {
      try {
        await part.save();
      } catch (cause) {
        failures.push(apiErrorText(cause, t, part.error));
      }
    }
    if (failures.length === 0) {
      setSaveState("saved");
      toast.success(t("saved"), { compactTitle: t("datesSettingsTitle") });
    } else {
      setSaveState("error");
      failSave(failures.join(" "));
    }
    setPending(false);
  }

  return (
    <ConfigForm
      onSubmit={submit}
      pending={pending}
      dirty={dirty}
      disabled={rest.part.invalid}
      error={saveError}
      onDiscard={() => {
        setEditing(UNEDITED);
        rest.part.discard();
      }}
    >
      {groupByDay(moments, placed).map(({ day, moments: rows }) => (
        <AnnotatedSection
          key={day}
          title={
            day ? (
              <span className="flex flex-wrap gap-x-2">
                <span className="inline-block first-letter:uppercase md:w-full">
                  {formatWall(day, language, "weekdayLong")}
                </span>
                <span className="font-normal text-muted-foreground">
                  {formatWall(day, language, "dateLong")}
                </span>
              </span>
            ) : (
              t("withoutDate")
            )
          }
        >
          <RowGroup>
            {rows.map((moment) => {
              const at = resolvedValue(moment, values);
              const issue = issues.get(moment.key);
              const isOpen = editing.open === moment.key;
              return (
                <DateRow
                  key={moment.key}
                  moment={moment}
                  values={values}
                  dated={day !== ""}
                  time={at && formatWall(at, language, "clock")}
                  before={savedText(moment)}
                  status={reminderStatus(moment)}
                  error={issue && issueText(issue)}
                  warning={
                    closesAfterJudgingStarts(moment, values)
                      ? t("submissionsCloseDuringJudging", {
                          date: formatWall(values.judgingStartsAt, language, "dayMonthTime"),
                        })
                      : undefined
                  }
                  open={isOpen}
                  custom={isOpen && editing.custom}
                  suggestedDay={suggestedDay(moments, values, moment.key)}
                  onToggle={() => toggle(moment.key)}
                  onChoose={(value) => change(moment.key, value, false)}
                  onChange={(value) => change(moment.key, value, true)}
                  onCustom={() => change(moment.key, proposedValue(moment), true)}
                  onSettled={() =>
                    setEditing((current) => ({ ...current, settled: current.edits }))
                  }
                />
              );
            })}
          </RowGroup>
        </AnnotatedSection>
      ))}
      {access.judging && <JudgingRestSection state={rest} />}
      {access.event && (
        <AnnotatedSection title={t("countdownTitle")}>
          <RowGroup>
            <CheckboxRow
              framed
              id={countdownId}
              label={t("countdownToStartLabel")}
              checked={showStartCountdown}
              onCheckedChange={(checked) =>
                setEditing((current) => ({ ...current, showStartCountdown: checked }))
              }
            />
            <CountdownRow values={values} saved={{ ...saved, showStartCountdown }} />
          </RowGroup>
        </AnnotatedSection>
      )}
    </ConfigForm>
  );
}
