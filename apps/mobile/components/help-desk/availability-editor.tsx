import { useState } from "react";
import { Text, View } from "react-native";
import { DateTimeField } from "@/components/date-time-field";
import { Section, Separator } from "@/components/native-ui";
import { NavRow } from "@/components/project-ui";
import { ModalSheet } from "@/components/sheet-scaffold";
import { showError } from "@/lib/error-toast";
import { eventDayKey } from "@/lib/event-time";
import {
  type AvailabilityInterval,
  dayLabel,
  type PlanDay,
  planDays,
  slotInterval,
  validAvailability,
} from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { colors } from "@/theme";
import { AppText } from "../app-text";
import { AvailabilityTimeline } from "./availability-timeline";

const HOUR = 3_600_000;

interface Draft {
  label: string;
  index: number | null;
  startsAt: Date;
  endsAt: Date;
}

/** H62: the hours by day, each stretch edited in its own sheet. */
export function AvailabilityEditor({
  intervals,
  window,
  onSave,
}: {
  intervals: AvailabilityInterval[];
  window: AvailabilityInterval | null;
  /** Resolves false when the hours could not be kept, and the sheet stays open. */
  onSave: (intervals: AvailabilityInterval[]) => Promise<boolean>;
}) {
  const { t, language } = useLocale();
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const days = planDays(window, intervals, language);

  function openNew(day: PlanDay, minute: number | null) {
    // The day's plus continues after what is already stated, else starts at the usual hour.
    const last = day.ranges[day.ranges.length - 1];
    const interval =
      minute === null
        ? (() => {
            const start = Math.max(
              last ? Date.parse(last.interval.endsAt) + HOUR : day.anchor.getTime(),
              window ? Date.parse(window.startsAt) : 0,
            );
            return {
              startsAt: new Date(start).toISOString(),
              endsAt: new Date(start + 2 * HOUR).toISOString(),
            };
          })()
        : slotInterval(day.key, minute, intervals, window?.startsAt);
    setDraft({
      label: day.label,
      index: null,
      startsAt: new Date(interval.startsAt),
      endsAt: new Date(interval.endsAt),
    });
  }
  function openExisting(index: number) {
    const interval = intervals[index];
    if (!interval) return;
    setDraft({
      label: dayLabel(interval.startsAt, language),
      index,
      startsAt: new Date(interval.startsAt),
      endsAt: new Date(interval.endsAt),
    });
  }
  function commit(next: AvailabilityInterval[]) {
    if (!validAvailability(next)) {
      showError(t("helpInvalidInterval"));
      return;
    }
    // Nobody is available before the hacking time (H62).
    if (window && next.some((item) => Date.parse(item.startsAt) < Date.parse(window.startsAt))) {
      showError(t("helpDeskIntervalBeforeHacking"));
      return;
    }
    setBusy(true);
    void onSave(next).then((saved) => {
      setBusy(false);
      if (saved) setDraft(null);
    });
  }
  function commitDraft() {
    if (!draft) return;
    commit([
      ...intervals.filter((_, index) => index !== draft.index),
      { startsAt: draft.startsAt.toISOString(), endsAt: draft.endsAt.toISOString() },
    ]);
  }
  const endsNextDay =
    draft !== null && eventDayKey(draft.endsAt) !== eventDayKey(draft.startsAt)
      ? dayLabel(draft.endsAt.toISOString(), language)
      : null;

  return (
    <>
      <AvailabilityTimeline
        days={days}
        intervals={intervals}
        notBefore={window?.startsAt}
        onAdd={openNew}
        onEdit={openExisting}
      />
      <ModalSheet
        visible={draft !== null}
        title={draft?.label ?? ""}
        closes="cancel"
        closeDisabled={busy}
        onClose={() => setDraft(null)}
        action={{
          icon: "checkmark",
          label: t("save"),
          prominent: true,
          busy,
          onPress: commitDraft,
        }}
      >
        {draft ? (
          <Section>
            <RangeRow
              range={draft}
              onChange={(patch) => setDraft({ ...draft, ...patch })}
              endsNextDay={endsNextDay}
            />
            {draft.index !== null ? (
              <>
                <Separator inset={16} />
                <NavRow
                  destructive
                  title={t("helpRemoveInterval")}
                  disabled={busy}
                  onPress={() => commit(intervals.filter((_, index) => index !== draft.index))}
                />
              </>
            ) : null}
          </Section>
        ) : null}
      </ModalSheet>
    </>
  );
}

/**
 * One stretch by clock. An end at or before the start means the next day, so a
 * night shift needs no date field; the day it then ends on is shown beside it.
 */
function RangeRow({
  range,
  onChange,
  endsNextDay,
}: {
  range: { startsAt: Date; endsAt: Date };
  onChange: (patch: Partial<{ startsAt: Date; endsAt: Date }>) => void;
  endsNextDay: string | null;
}) {
  const { t } = useLocale();
  return (
    <View
      style={{
        alignItems: "center",
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 8,
        justifyContent: "space-between",
        minHeight: 50,
        paddingHorizontal: 16,
        paddingVertical: 8,
      }}
    >
      <DateTimeField
        timeOnly
        value={range.startsAt}
        onChange={(startsAt) => {
          // Moving the start keeps the duration, as Calendar does.
          const length = range.endsAt.getTime() - range.startsAt.getTime();
          onChange({ startsAt, endsAt: new Date(startsAt.getTime() + length) });
        }}
        dateAccessibilityLabel={t("helpStart")}
        timeAccessibilityLabel={t("helpStart")}
      />
      <Text style={{ color: colors.secondaryLabel }}>–</Text>
      <DateTimeField
        timeOnly
        value={range.endsAt}
        onChange={(picked) => {
          let end = picked.getTime();
          const start = range.startsAt.getTime();
          while (end <= start) end += 24 * HOUR;
          while (end - start > 24 * HOUR) end -= 24 * HOUR;
          onChange({ endsAt: new Date(end) });
        }}
        dateAccessibilityLabel={t("helpEnd")}
        timeAccessibilityLabel={t("helpEnd")}
      />
      {endsNextDay ? (
        <AppText variant="footnote" tone="secondary">
          {endsNextDay}
        </AppText>
      ) : null}
    </View>
  );
}
