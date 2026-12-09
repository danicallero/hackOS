import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useInk } from "@/components/form-ink";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView } from "@/components/symbol";
import {
  type AvailabilityInterval,
  clockRange,
  DAY_MINUTES,
  type DayPiece,
  dayPieces,
  minuteAt,
  minuteNow,
  minutesBefore,
  type PlanDay,
} from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { colors, radius } from "@/theme";
import { AppText } from "../app-text";

const TRACK_HEIGHT = 40;
/** Read-only lines take no touches, so they need no touch-sized height. */
const OVERVIEW_TRACK_HEIGHT = 10;
const percent = (minutes: number) => `${(minutes / DAY_MINUTES) * 100}%` as const;

/**
 * Planned availability (H62) as the web shows it: one 24-hour line per event
 * day with the stated stretches marked, the time before hacking dimmed, and
 * the hours beneath the last line. A touch on a free spot starts a stretch
 * there, a touch on a stretch opens it; each day's plus adds one at the usual
 * hour. A stretch crossing midnight continues on the next day's line.
 */
export function AvailabilityTimeline({
  days,
  intervals,
  notBefore,
  onAdd,
  onEdit,
}: {
  days: PlanDay[];
  intervals: AvailabilityInterval[];
  /** Instant before which nobody can be available (the start of hacking). */
  notBefore?: string | null;
  /** `minute` is the touched time of the day, or null from the day's plus. */
  onAdd: (day: PlanDay, minute: number | null) => void;
  onEdit: (index: number) => void;
}) {
  const { t, language } = useLocale();
  return (
    <View style={{ gap: 16, paddingHorizontal: 16, paddingVertical: 14 }}>
      {days.map((day) => {
        const pieces = dayPieces(intervals, day.key);
        const dimmed = minutesBefore(day.key, notBefore);
        return (
          <View key={day.key} style={{ gap: 8 }}>
            <DayHeading label={day.label} summary={stretchSummary(pieces, language)}>
              <PressableFeedback
                feedback="opacity"
                accessibilityRole="button"
                accessibilityLabel={`${t("helpAddInterval")}, ${day.label}`}
                hitSlop={12}
                onPress={() => onAdd(day, null)}
              >
                <SymbolView name="plus.circle.fill" size={24} tintColor={colors.accent} />
              </PressableFeedback>
            </DayHeading>
            <DayTrack
              dayLabel={day.label}
              pieces={pieces}
              dimmed={dimmed}
              nowMinute={minuteNow(day.key)}
              language={language}
              onTouch={(minute) => onAdd(day, minute)}
              onEdit={onEdit}
            />
          </View>
        );
      })}
      <HourScale />
    </View>
  );
}

/** Each stretch is named once, on the day it starts. */
function stretchSummary(pieces: DayPiece[], language: string): string {
  return pieces
    .filter((piece) => !piece.fromPrev)
    .map((piece) => clockRange(piece.interval, language))
    .join(", ");
}

function DayHeading({
  label,
  summary,
  children,
}: {
  label: string;
  summary: string;
  children?: React.ReactNode;
}) {
  return (
    <View style={{ alignItems: "center", flexDirection: "row", gap: 8 }}>
      <AppText variant="subhead" style={{ fontWeight: "600" }}>
        {label}
      </AppText>
      <AppText
        variant="subhead"
        tone="secondary"
        numberOfLines={1}
        style={{ flex: 1, fontVariant: ["tabular-nums"], textAlign: "right" }}
      >
        {summary}
      </AppText>
      {children}
    </View>
  );
}

/** One day's 24-hour line: stretches marked, the time before hacking dimmed; touchable only when handlers are given. */
export function DayTrack({
  dayLabel,
  pieces,
  dimmed,
  nowMinute,
  language,
  onTouch,
  onEdit,
}: {
  dayLabel: string;
  pieces: DayPiece[];
  dimmed: number;
  /** The current time on this line; null on any other day. */
  nowMinute: number | null;
  language: string;
  onTouch?: (minute: number) => void;
  onEdit?: (index: number) => void;
}) {
  const [width, setWidth] = useState(0);
  const now =
    nowMinute === null ? null : (
      <View
        pointerEvents="none"
        testID="availability-now"
        style={{
          backgroundColor: onTouch ? colors.label : colors.destructive,
          bottom: onTouch ? 0 : -4,
          left: percent(nowMinute),
          position: "absolute",
          top: onTouch ? 0 : -4,
          width: onTouch ? StyleSheet.hairlineWidth * 2 : 2,
        }}
      />
    );
  const ink = useInk();
  const onBackdrop = ink.scheme === "dark";
  const trackFill = onBackdrop ? colors.onBackdropTrack : colors.elevatedSurface;
  const stretchFill = onBackdrop ? ink.label : colors.accent;
  const lineFill = onBackdrop ? ink.separator : colors.separator;
  const track = (
    <Pressable
      accessible={false}
      disabled={!onTouch}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      onPress={(event) => onTouch?.(minuteAt(event.nativeEvent.locationX, width))}
      style={{
        backgroundColor: trackFill,
        borderCurve: "continuous",
        borderRadius: radius.chip,
        height: onTouch ? TRACK_HEIGHT : OVERVIEW_TRACK_HEIGHT,
        overflow: "hidden",
      }}
    >
      {dimmed > 0 ? (
        <View
          pointerEvents="none"
          style={{
            backgroundColor: lineFill,
            bottom: 0,
            left: 0,
            opacity: 0.6,
            position: "absolute",
            top: 0,
            width: percent(dimmed),
          }}
        />
      ) : null}
      {(onTouch ? [6, 12, 18] : []).map((hour) => (
        <View
          key={hour}
          pointerEvents="none"
          style={{
            backgroundColor: lineFill,
            bottom: 0,
            left: percent(hour * 60),
            position: "absolute",
            top: 0,
            width: 1,
          }}
        />
      ))}
      {pieces.map((piece) => (
        <Pressable
          key={piece.index}
          accessible={onEdit !== undefined}
          accessibilityRole={onEdit ? "button" : undefined}
          accessibilityLabel={`${dayLabel}, ${clockRange(piece.interval, language)}`}
          disabled={!onEdit}
          // A half-hour stretch is only a few points wide.
          hitSlop={{ bottom: 4, left: 8, right: 8, top: 4 }}
          onPress={() => onEdit?.(piece.index)}
          style={{
            backgroundColor: stretchFill,
            borderBottomLeftRadius: piece.fromPrev ? 0 : 6,
            borderBottomRightRadius: piece.toNext ? 0 : 6,
            borderCurve: "continuous",
            borderTopLeftRadius: piece.fromPrev ? 0 : 6,
            borderTopRightRadius: piece.toNext ? 0 : 6,
            bottom: onTouch ? 4 : 0,
            left: percent(piece.start),
            position: "absolute",
            top: onTouch ? 4 : 0,
            width: percent(piece.end - piece.start),
          }}
        />
      ))}
      {onTouch ? now : null}
    </Pressable>
  );
  // The read-only line clips its own children, and the mark has to stick out of it.
  return onTouch ? (
    track
  ) : (
    <View>
      {track}
      {now}
    </View>
  );
}

/** The hours beneath the last line. */
export function HourScale() {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ flexDirection: "row", justifyContent: "space-between", marginTop: -8 }}
    >
      {[0, 6, 12, 18, 24].map((hour) => (
        <AppText key={hour} variant="caption" tone="secondary">
          {hour}
        </AppText>
      ))}
    </View>
  );
}

/**
 * Planned availability read-only (H62, H63): the same day lines as the editor,
 * with each stretch named once, on the day it starts.
 */
export function AvailabilityOverview({
  days,
  intervals,
  language,
}: {
  days: { key: string; label: string }[];
  intervals: AvailabilityInterval[];
  language: string;
}) {
  return (
    <View style={{ gap: 16, paddingHorizontal: 16, paddingVertical: 14 }}>
      {days.map((day) => {
        const pieces = dayPieces(intervals, day.key);
        return (
          <View key={day.key} style={{ gap: 8 }}>
            <DayHeading label={day.label} summary={stretchSummary(pieces, language)} />
            <DayTrack
              dayLabel={day.label}
              pieces={pieces}
              dimmed={0}
              nowMinute={minuteNow(day.key)}
              language={language}
            />
          </View>
        );
      })}
      <HourScale />
    </View>
  );
}
