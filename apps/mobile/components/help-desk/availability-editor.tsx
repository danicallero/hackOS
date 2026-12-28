import { useRef, useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import { useInk } from "@/components/form-ink";
import { AvailabilityDial, DayRing, hoursOf } from "@/components/help-desk/availability-dial";
import { ActionButton } from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import {
  type DialDay,
  dialDays,
  dialIntervals,
  type Stretch,
  usualHours,
  withAnother,
  without,
} from "@/lib/availability-dial";
import { formatEventTime } from "@/lib/event-time";
import type { AvailabilityInterval } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { radius, space, type } from "@/theme";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER } from "@/theme/dynamic-type";

const DIAL = 340;
const SHORT_DAY = { weekday: "short", day: "numeric" } as const;
/** The page's and the card's own margins, either side. */
const AROUND_DIAL = 4 * space.lg;

/** H62: one clock, the day it shows chosen above it. */
export function AvailabilityEditor({
  intervals,
  window,
  onChange,
}: {
  intervals: AvailabilityInterval[];
  window: AvailabilityInterval | null;
  onChange: (intervals: AvailabilityInterval[]) => void;
}) {
  const { t, language } = useLocale();
  const { width } = useWindowDimensions();
  const [chosen, setChosen] = useState<string | null>(null);
  const [dragged, setDragged] = useState<DialDay | null>(null);
  // The stretch last moved or added is the one offered to remove.
  const [touched, setTouched] = useState(-1);
  // What a day had before it was turned off, to give back while the screen is open.
  const before = useRef(new Map<string, Stretch[]>());

  const stated = dialDays(intervals, window, language);
  const days = stated.map((item) => (item.key === dragged?.key ? dragged : item));
  const day = days.find(({ key }) => key === chosen) ?? days[0];
  if (!day) return null;

  function save(next: DialDay, index = -1) {
    setDragged(null);
    setTouched(index);
    const plan = dialIntervals(stated.map((item) => (item.key === next.key ? next : item)));
    // A finger that let go where it started states nothing new.
    if (JSON.stringify(plan) !== JSON.stringify(dialIntervals(stated))) onChange(plan);
  }

  function turnOff() {
    before.current.set(day.key, day.stretches);
    save({ ...day, stretches: [] });
  }

  const turnOn = () =>
    save({ ...day, stretches: before.current.get(day.key) ?? [usualHours(day, window)] });

  const more = withAnother(day);
  const extra = day.stretches[touched] ? touched : day.stretches.length - 1;
  return (
    <View style={{ alignItems: "center", gap: space.md, padding: space.lg }}>
      <View
        accessibilityRole="tablist"
        style={{ alignSelf: "stretch", flexDirection: "row", flexWrap: "wrap", gap: space.xs }}
      >
        {days.map((item) => (
          <DayChoice
            key={item.key}
            day={item}
            selected={item.key === day.key}
            onPress={() => {
              setChosen(item.key);
              setTouched(-1);
            }}
          />
        ))}
      </View>
      <AvailabilityDial
        key={day.key}
        day={day}
        size={Math.min(DIAL, width - AROUND_DIAL)}
        onChange={(next, index) => {
          setDragged(next);
          setTouched(index);
        }}
        onSettle={save}
      />
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          justifyContent: "center",
        }}
      >
        {day.stretches.length === 0 ? (
          <ActionButton size="compact" label={t("helpDayYes")} onPress={turnOn} />
        ) : null}
        {more && day.stretches.length > 0 ? (
          <ActionButton
            size="compact"
            label={t("helpAddStretch")}
            onPress={() => save(more.day, more.index)}
          />
        ) : null}
        {day.stretches.length === 1 ? (
          <ActionButton size="compact" label={t("helpDayNo")} onPress={turnOff} />
        ) : null}
        {day.stretches.length > 1 ? (
          <ActionButton
            size="compact"
            label={t("helpRemoveStretch", { hours: hoursOf(day, day.stretches[extra], language) })}
            onPress={() => save(without(day, extra))}
          />
        ) : null}
      </View>
    </View>
  );
}

function DayChoice({
  day,
  selected,
  onPress,
}: {
  day: DialDay;
  selected: boolean;
  onPress: () => void;
}) {
  const ink = useInk();
  const { language } = useLocale();
  return (
    <PressableFeedback
      accessibilityRole="tab"
      accessibilityLabel={day.label}
      accessibilityState={{ selected }}
      focusRadius={radius.control}
      haptic="selection"
      onPress={onPress}
      style={{
        alignItems: "center",
        backgroundColor: selected ? ink.fill : undefined,
        borderCurve: "continuous",
        borderRadius: radius.control,
        flex: 1,
        gap: space.xs,
        minWidth: 72,
        paddingVertical: space.sm,
      }}
    >
      <DayRing day={day} />
      <Text
        maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
        numberOfLines={1}
        style={[
          type.footnote,
          {
            color: selected ? ink.label : ink.secondaryLabel,
            fontWeight: selected ? "600" : "400",
          },
        ]}
      >
        {formatEventTime(new Date(day.turn).toISOString(), language, SHORT_DAY)}
      </Text>
    </PressableFeedback>
  );
}
