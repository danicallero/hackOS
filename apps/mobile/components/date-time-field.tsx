import DateTimePicker from "@react-native-community/datetimepicker";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { Modal, Platform, Pressable, Text, View } from "react-native";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useInk } from "@/components/form-ink";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView } from "@/components/symbol";
import { type WheelOption, WheelPicker } from "@/components/wheel-picker";
import { deviceUses24Hour } from "@/lib/clock-options";
import {
  eventZoneHint,
  formatEventTime,
  fromPickerDate,
  toPickerDate,
  useEventTimeZone,
} from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import { colors, radius, space, type } from "@/theme";

export interface DateTimeFieldProps {
  value: Date;
  onChange: (date: Date) => void;
  minimumDate?: Date;
  maximumDate?: Date;
  dateAccessibilityLabel: string;
  timeAccessibilityLabel: string;
  /** Only the clock: the date stays the value's own (a range edited within its day). */
  timeOnly?: boolean;
}

// Props are real instants. The native pickers only speak the phone's zone, so
// they are fed an event-clock picker date (see `toPickerDate`) and what they
// return is converted back; the date and time halves are merged on the
// event's wall clock, so a DST change between them cannot skew either.
function withDatePart(base: Date, patch: Date, timeZone: string): Date {
  const next = toPickerDate(base, timeZone);
  next.setFullYear(patch.getFullYear(), patch.getMonth(), patch.getDate());
  return fromPickerDate(next, timeZone);
}

function withTimePart(base: Date, patch: Date, timeZone: string): Date {
  const next = toPickerDate(base, timeZone);
  next.setHours(patch.getHours(), patch.getMinutes());
  return fromPickerDate(next, timeZone);
}

/**
 * Unlike iOS's inline `<DateTimePicker>`, Android's isn't a widget you can
 * leave mounted — mounting it launches a system dialog as a side effect.
 * Rendering a date picker and a time picker as permanent siblings (as this
 * app assumes on iOS) pops the date dialog unprompted on Android and drops
 * the time dialog's open request, since only one native dialog can be
 * active at a time. The library's own docs recommend the imperative
 * `DateTimePickerAndroid.open()` API for Android instead — this wraps that
 * behind two tappable chips so date and time each open on demand, in turn.
 */
export function DateTimeField({
  value,
  onChange,
  minimumDate,
  maximumDate,
  dateAccessibilityLabel,
  timeAccessibilityLabel,
  timeOnly = false,
}: DateTimeFieldProps) {
  const timeZone = useEventTimeZone();
  const { language } = useLocale();
  const pickerValue = toPickerDate(value, timeZone);
  const pickerMin = minimumDate ? toPickerDate(minimumDate, timeZone) : undefined;
  const pickerMax = maximumDate ? toPickerDate(maximumDate, timeZone) : undefined;
  if (Platform.OS === "android") {
    return (
      <AndroidDateTimeField
        dateAccessibilityLabel={dateAccessibilityLabel}
        language={language}
        maximumDate={pickerMax}
        minimumDate={pickerMin}
        onPickerChange={(date, mode) =>
          onChange(
            mode === "date"
              ? withDatePart(value, date, timeZone)
              : withTimePart(value, date, timeZone),
          )
        }
        pickerValue={pickerValue}
        timeAccessibilityLabel={timeAccessibilityLabel}
        timeOnly={timeOnly}
        timeZone={timeZone}
        value={value}
      />
    );
  }

  return (
    <DateTimePicker
      value={pickerValue}
      mode={timeOnly ? "time" : "datetime"}
      minimumDate={pickerMin}
      maximumDate={pickerMax}
      onValueChange={(_, date) => date && onChange(fromPickerDate(date, timeZone))}
    />
  );
}

const TIME_CHIP_MIN_WIDTH = 116;

function DateTimeChip({
  accessibilityLabel,
  icon,
  label,
  minWidth,
  onPress,
}: {
  minWidth?: number;
  accessibilityLabel: string;
  icon: "calendar.badge.clock" | "clock";
  label: string;
  onPress: () => void;
}) {
  return (
    <PressableFeedback
      feedback="opacity"
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      onPress={onPress}
      style={{
        alignItems: "center",
        backgroundColor: colors.elevatedSurface,
        borderRadius: radius.chip,
        flexDirection: "row",
        gap: 6,
        justifyContent: "center",
        minWidth,
        paddingHorizontal: 12,
        paddingVertical: 10,
      }}
    >
      <SymbolView name={icon} size={16} tintColor={colors.accent} />
      <Text style={{ color: colors.label, fontSize: type.subhead.fontSize, fontWeight: "600" }}>
        {label}
      </Text>
    </PressableFeedback>
  );
}

const MONTHS = Array.from({ length: 12 }, (_, month) => month);

function daysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate();
}

function clampDate(date: Date, min?: Date, max?: Date) {
  if (min && date < min) return new Date(min);
  if (max && date > max) return new Date(max);
  return date;
}

/**
 * Android: two chips, each opening an iOS-style wheel sheet instead of the
 * Material date/time dialogs (H55, H59). Wheels edit the picker date (the
 * event's wall clock in device-local fields) live, like iOS's inline picker.
 */
function AndroidDateTimeField({
  value,
  pickerValue,
  minimumDate,
  maximumDate,
  onPickerChange,
  dateAccessibilityLabel,
  timeAccessibilityLabel,
  timeOnly,
  timeZone,
  language,
}: {
  value: Date;
  pickerValue: Date;
  minimumDate?: Date;
  maximumDate?: Date;
  onPickerChange: (date: Date, mode: "date" | "time") => void;
  dateAccessibilityLabel: string;
  timeAccessibilityLabel: string;
  timeOnly: boolean;
  timeZone: string;
  language: string;
}) {
  const [mode, setMode] = useState<"date" | "time" | null>(null);
  return (
    <>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
        {timeOnly ? null : (
          <DateTimeChip
            accessibilityLabel={dateAccessibilityLabel}
            icon="calendar.badge.clock"
            label={formatEventTime(value, language, { dateStyle: "short" }, timeZone)}
            onPress={() => setMode("date")}
          />
        )}
        <DateTimeChip
          accessibilityLabel={timeAccessibilityLabel}
          icon="clock"
          // One width for every hour, so stacked start and end rows line up.
          minWidth={TIME_CHIP_MIN_WIDTH}
          label={[
            formatEventTime(value, language, { hour: "2-digit", minute: "2-digit" }, timeZone),
            eventZoneHint(language, timeZone, value.getTime()),
          ]
            .filter(Boolean)
            .join(" ")}
          onPress={() => setMode("time")}
        />
      </View>
      {mode ? (
        <WheelSheet
          date={pickerValue}
          label={mode === "date" ? dateAccessibilityLabel : timeAccessibilityLabel}
          language={language}
          maximumDate={maximumDate}
          minimumDate={minimumDate}
          mode={mode}
          onChange={(date) => onPickerChange(clampDate(date, minimumDate, maximumDate), mode)}
          onClose={() => setMode(null)}
        />
      ) : null}
    </>
  );
}

function WheelSheet({
  date,
  label,
  mode,
  minimumDate,
  maximumDate,
  language,
  onChange,
  onClose,
}: {
  date: Date;
  label: string;
  mode: "date" | "time";
  minimumDate?: Date;
  maximumDate?: Date;
  language: string;
  onChange: (date: Date) => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const insets = useSafeAreaInsets();
  const years = useMemo(() => {
    const from = minimumDate?.getFullYear() ?? date.getFullYear() - 5;
    const to = maximumDate?.getFullYear() ?? date.getFullYear() + 5;
    return Array.from(
      { length: Math.max(1, to - from + 1) },
      (_, i): WheelOption => ({
        label: String(from + i),
        value: from + i,
      }),
    );
  }, [date, minimumDate, maximumDate]);
  const monthOptions = useMemo(
    () =>
      MONTHS.map(
        (month): WheelOption => ({
          label: new Date(2000, month, 1).toLocaleDateString(language, { month: "short" }),
          value: month,
        }),
      ),
    [language],
  );
  const pad = (n: number) => String(n).padStart(2, "0");
  const set = (patch: { y?: number; m?: number; d?: number; h?: number; min?: number }) => {
    const next = new Date(date);
    const year = patch.y ?? date.getFullYear();
    const month = patch.m ?? date.getMonth();
    const day = Math.min(patch.d ?? date.getDate(), daysInMonth(year, month));
    next.setFullYear(year, month, day);
    next.setHours(patch.h ?? date.getHours(), patch.min ?? date.getMinutes());
    onChange(next);
  };

  return (
    <Modal animationType="slide" onRequestClose={onClose} statusBarTranslucent transparent visible>
      <Pressable
        accessibilityLabel={t("close")}
        accessibilityRole="button"
        onPress={onClose}
        style={{ backgroundColor: colors.scrim, flex: 1 }}
      />
      <View
        style={{
          backgroundColor: colors.background,
          borderCurve: "continuous",
          borderTopLeftRadius: radius.sheet,
          borderTopRightRadius: radius.sheet,
          paddingBottom: insets.bottom + space.lg,
          paddingHorizontal: space.lg,
        }}
      >
        <View style={{ alignItems: "flex-end", height: 48, justifyContent: "center" }}>
          <PressableFeedback accessibilityRole="button" hitSlop={8} onPress={onClose}>
            <Text style={{ ...type.headline, color: colors.accent }}>{t("close")}</Text>
          </PressableFeedback>
        </View>
        <View style={{ flexDirection: "row", gap: space.sm }}>
          {mode === "date" ? (
            <>
              <WheelPicker
                accessibilityLabel={label}
                onChange={(i) => set({ d: i + 1 })}
                options={Array.from(
                  { length: daysInMonth(date.getFullYear(), date.getMonth()) },
                  (_, i): WheelOption => ({ label: String(i + 1), value: i + 1 }),
                )}
                selectedIndex={date.getDate() - 1}
              />
              <WheelPicker
                accessibilityLabel={label}
                flex={1.4}
                onChange={(i) => set({ m: i })}
                options={monthOptions}
                selectedIndex={date.getMonth()}
              />
              <WheelPicker
                accessibilityLabel={label}
                flex={1.2}
                onChange={(i) => set({ y: years[i]?.value })}
                options={years}
                selectedIndex={Math.max(
                  0,
                  years.findIndex((y) => y.value === date.getFullYear()),
                )}
              />
            </>
          ) : (
            <>
              <WheelPicker
                accessibilityLabel={label}
                onChange={(i) => set({ h: i })}
                options={Array.from(
                  { length: 24 },
                  (_, i): WheelOption => ({
                    // The wheel stays 0–23; a 12-hour phone reads each as its AM/PM hour.
                    label:
                      deviceUses24Hour() === false
                        ? `${i % 12 || 12} ${i < 12 ? "AM" : "PM"}`
                        : pad(i),
                    value: i,
                  }),
                )}
                selectedIndex={date.getHours()}
              />
              <WheelPicker
                accessibilityLabel={label}
                onChange={(i) => set({ min: i })}
                options={Array.from(
                  { length: 60 },
                  (_, i): WheelOption => ({ label: pad(i), value: i }),
                )}
                selectedIndex={date.getMinutes()}
              />
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

/** UIKit's wheels have one height. */
const WHEEL_HEIGHT = 216;

/** Grows and shrinks to `height`, so the rows below slide; unmounts once closed. */
function Collapsible({
  open,
  height,
  children,
}: {
  open: boolean;
  height: number;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(open);
  const progress = useSharedValue(open ? 1 : 0);
  if (open && !mounted) setMounted(true);

  useEffect(() => {
    progress.value = withTiming(
      open ? 1 : 0,
      { duration: 300, easing: Easing.bezier(0.25, 0.1, 0.25, 1) },
      (finished) => {
        if (finished && !open) runOnJS(setMounted)(false);
      },
    );
  }, [open, progress]);

  const style = useAnimatedStyle(() => ({
    height: progress.value * height,
    opacity: progress.value,
  }));

  return mounted ? (
    <Animated.View style={[{ overflow: "hidden" }, style]}>{children}</Animated.View>
  ) : null;
}

/**
 * A start or end row: the label, then one tappable value ("Tue, 8 Dec at 14:00") whose wheels open
 * under the row, so the other cards stay put. `timeOnly` shortens the text to the clock, for an end
 * on the start's own day; the wheels still change the day.
 */
export function DateTimeValueRow({
  label,
  value,
  onChange,
  minimumDate,
  timeOnly = false,
  leadingInset,
  open,
  onToggle,
}: {
  label: string;
  value: Date;
  onChange: (date: Date) => void;
  minimumDate?: Date;
  timeOnly?: boolean;
  leadingInset: number;
  /** Owned by the form, so opening one row closes the other. */
  open: boolean;
  onToggle: () => void;
}) {
  const ink = useInk();
  const timeZone = useEventTimeZone();
  const { language } = useLocale();
  const text = timeOnly
    ? formatEventTime(value, language, { hour: "2-digit", minute: "2-digit" }, timeZone)
    : formatEventTime(
        value,
        language,
        { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" },
        timeZone,
      );
  return (
    <View>
      <PressableFeedback
        accessibilityLabel={`${label}, ${text}`}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        feedback="opacity"
        onPress={onToggle}
        style={{
          alignItems: "center",
          flexDirection: "row",
          gap: space.md,
          justifyContent: "space-between",
          minHeight: 56,
          paddingLeft: leadingInset,
          paddingRight: space.lg,
        }}
      >
        <Text
          numberOfLines={1}
          style={{ color: ink.secondaryLabel, flexShrink: 1, fontSize: type.body.fontSize }}
        >
          {label}
        </Text>
        <Text style={{ color: ink.label, fontSize: type.body.fontSize }}>{text}</Text>
      </PressableFeedback>
      <Collapsible height={WHEEL_HEIGHT} open={open}>
        <DateTimePicker
          display="spinner"
          themeVariant={ink.scheme}
          minimumDate={minimumDate ? toPickerDate(minimumDate, timeZone) : undefined}
          mode="datetime"
          onValueChange={(_, date) => date && onChange(fromPickerDate(date, timeZone))}
          value={toPickerDate(value, timeZone)}
        />
      </Collapsible>
    </View>
  );
}
