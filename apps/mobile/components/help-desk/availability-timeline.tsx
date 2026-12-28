import { View, type ViewStyle } from "react-native";
import { useInk } from "@/components/form-ink";
import { DAWN, DUSK, dialDays, TURN } from "@/lib/availability-dial";
import type { AvailabilityInterval } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { colors, radius, space } from "@/theme";
import { AppText } from "../app-text";
import { readingOf } from "./availability-dial";

const LINE_HEIGHT = 40;
const RIM = 4;
/** A line breaks between two stretches, never inside one. */
const unbroken = (hours: string) => hours.replaceAll(" ", "\u00a0").replace("–", "\u2060–\u2060");
const share = (time: number) => `${(time / TURN) * 100}%` as const;

function Hours({ from, to, style }: { from: number; to: number; style: ViewStyle }) {
  return (
    <View
      style={[
        { bottom: 0, left: share(from), position: "absolute", top: 0, width: share(to - from) },
        style,
      ]}
    />
  );
}

function HourScale() {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ flexDirection: "row", justifyContent: "space-between", marginTop: -space.sm }}
    >
      {[0, 4, 8, 12, 16, 20, 24].map((hour) => (
        <AppText key={hour} variant="caption" tone="secondary">
          {hour}
        </AppText>
      ))}
    </View>
  );
}

/** H62, H63: a line per day, from midnight to midnight. */
export function AvailabilityOverview({
  intervals,
  now = Date.now(),
}: {
  intervals: AvailabilityInterval[];
  now?: number;
}) {
  const { t, language } = useLocale();
  const onWash = useInk().scheme === "dark";
  const night = { backgroundColor: onWash ? colors.onBackdropWell : colors.quietAction };
  const block: ViewStyle = {
    backgroundColor: onWash ? colors.onBackdrop : colors.accent,
    borderCurve: "continuous",
    borderRadius: radius.chip - RIM,
    bottom: RIM,
    top: RIM,
  };
  return (
    <View style={{ gap: space.lg, paddingHorizontal: space.lg, paddingVertical: space.md }}>
      {dialDays(intervals, null, language).map((item) => (
        <View key={item.key} accessible style={{ gap: space.sm }}>
          <View
            style={{
              columnGap: space.md,
              flexDirection: "row",
              flexWrap: "wrap",
              justifyContent: "space-between",
            }}
          >
            <AppText variant="headline">{item.label}</AppText>
            <AppText variant="body" tone="secondary" style={{ fontVariant: ["tabular-nums"] }}>
              {readingOf(item, language, t).map(unbroken).join(", ")}
            </AppText>
          </View>
          <View>
            <View
              style={{
                ...night,
                borderCurve: "continuous",
                borderRadius: radius.chip,
                height: LINE_HEIGHT,
                overflow: "hidden",
              }}
            >
              <Hours from={0} to={DAWN} style={night} />
              <Hours from={DUSK} to={TURN} style={night} />
              {item.stretches.map(({ start, end }) => (
                <Hours key={start} from={start - item.turn} to={end - item.turn} style={block} />
              ))}
            </View>
            {/* The line clips its own children, and the mark has to stick out of it. */}
            {now >= item.turn && now < item.next ? (
              <View
                testID="availability-now"
                style={{
                  backgroundColor: colors.destructive,
                  bottom: -space.xs,
                  left: share(now - item.turn),
                  position: "absolute",
                  top: -space.xs,
                  width: 2,
                }}
              />
            ) : null}
          </View>
        </View>
      ))}
      <HourScale />
    </View>
  );
}
