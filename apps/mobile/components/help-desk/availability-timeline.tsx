import { useState } from "react";
import { View } from "react-native";
import { useInk } from "@/components/form-ink";
import { PressableFeedback, TapSurface } from "@/components/pressable-feedback";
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

/** H62. */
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
  onAdd: (day: PlanDay, minute: number | null) => void;
  onEdit: (index: number) => void;
}) {
  const { t, language } = useLocale();
  const ink = useInk();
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
                <SymbolView name="plus.circle.fill" size={24} tintColor={ink.action} />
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
      {/* Android can measure a text a fraction too narrow and drop its last word: it needs room. */}
      <AppText variant="subhead" style={{ flexGrow: 1, fontWeight: "600" }}>
        {label}
      </AppText>
      <AppText
        variant="subhead"
        tone="secondary"
        numberOfLines={1}
        style={{
          flexGrow: 1,
          flexShrink: 1,
          fontVariant: ["tabular-nums"],
          textAlign: "right",
        }}
      >
        {summary}
      </AppText>
      {children}
    </View>
  );
}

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
  nowMinute: number | null;
  language: string;
  onTouch?: (minute: number) => void;
  onEdit?: (index: number) => void;
}) {
  const [width, setWidth] = useState(0);
  const ink = useInk();
  const onBackdrop = ink.scheme === "dark";
  // A stretch on a wash is white, as the mark is on the rest of the track.
  const nowInStretch =
    nowMinute !== null &&
    pieces.some((piece) => piece.start <= nowMinute && nowMinute <= piece.end);
  const touchMark = onBackdrop && nowInStretch ? colors.onBackdropInverse : ink.label;
  const now =
    nowMinute === null ? null : (
      <View
        pointerEvents="none"
        testID="availability-now"
        style={{
          backgroundColor: onTouch ? touchMark : colors.destructive,
          bottom: onTouch ? 0 : -4,
          left: percent(nowMinute),
          position: "absolute",
          top: onTouch ? 0 : -4,
          width: 2,
        }}
      />
    );
  const trackFill = onBackdrop ? colors.onBackdropTrack : colors.elevatedSurface;
  const stretchFill = onBackdrop ? ink.label : colors.accent;
  const lineFill = onBackdrop ? ink.separator : colors.separator;
  const track = (
    <TapSurface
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
      {pieces.map((piece) => {
        const style = {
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
        } as const;
        return onEdit ? (
          <PressableFeedback
            key={piece.index}
            accessibilityRole="button"
            accessibilityLabel={`${dayLabel}, ${clockRange(piece.interval, language)}`}
            // A half-hour stretch is only a few points wide.
            hitSlop={{ bottom: 4, left: 8, right: 8, top: 4 }}
            onPress={() => onEdit(piece.index)}
            style={style}
          />
        ) : (
          <View key={piece.index} style={style} />
        );
      })}
      {onTouch ? now : null}
    </TapSurface>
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

/** H62, H63. */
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
