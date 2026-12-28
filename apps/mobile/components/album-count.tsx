import { useEffect } from "react";
import { Text, View } from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";
import { useInk } from "@/components/form-ink";
import { SymbolView } from "@/components/symbol";
import { useLocale } from "@/lib/i18n";
import { colors, space, type } from "@/theme";

const RING = 24;
const STROKE = 4;
const RADIUS = (RING - STROKE) / 2;
const LENGTH = 2 * Math.PI * RADIUS;
/** How long the ring takes to reach a new count. */
export const RING_MS = 700;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** The point of the album is to collect them all, so the ring closes into a check (H44, #935). */
export function AlbumCount({ collected, total }: { collected: number; total: number }) {
  const { t } = useLocale();
  const ink = useInk();
  const share = total > 0 ? Math.min(1, collected / total) : 0;
  const drawn = useSharedValue(share);
  useEffect(() => {
    drawn.value = withTiming(share, { duration: RING_MS, easing: Easing.inOut(Easing.cubic) });
  }, [drawn, share]);
  const arc = useAnimatedProps(() => ({
    opacity: drawn.value > 0 ? 1 : 0,
    strokeDashoffset: LENGTH * (1 - drawn.value),
  }));
  const open = useAnimatedStyle(() => ({ opacity: interpolate(drawn.value, [0.97, 1], [1, 0]) }));
  const closed = useAnimatedStyle(() => ({
    opacity: interpolate(drawn.value, [0.97, 1], [0, 1]),
  }));
  const circle = { cx: RING / 2, cy: RING / 2, fill: "none", r: RADIUS, strokeWidth: STROKE };
  return (
    <View
      accessible
      accessibilityLabel={t("diaryCompaniesProgress", {
        collected: String(collected),
        total: String(total),
      })}
      style={{ alignItems: "center", columnGap: space.sm, flexDirection: "row", flexWrap: "wrap" }}
    >
      <View style={{ height: RING, width: RING }}>
        <Animated.View style={share < 1 ? undefined : open}>
          <Svg width={RING} height={RING}>
            <Circle {...circle} stroke={ink.separator} />
            <AnimatedCircle
              {...circle}
              animatedProps={arc}
              origin={`${RING / 2}, ${RING / 2}`}
              rotation={-90}
              stroke={ink.scheme ? ink.label : colors.accent}
              strokeDasharray={[LENGTH, LENGTH]}
              strokeLinecap="round"
            />
          </Svg>
        </Animated.View>
        {share < 1 ? null : (
          <Animated.View testID="album-complete" style={[{ position: "absolute" }, closed]}>
            <SymbolView
              accessible={false}
              name="checkmark.circle.fill"
              size={RING}
              tintColor={ink.scheme ? ink.label : colors.success}
            />
          </Animated.View>
        )}
      </View>
      <Text
        dynamicTypeRamp="title3"
        style={{ ...type.title3, color: ink.label, fontVariant: ["tabular-nums"] }}
      >
        {`${collected} / ${total}`}
      </Text>
      <Text style={{ ...type.subhead, color: ink.secondaryLabel }}>
        {t("diaryCompaniesCollected")}
      </Text>
    </View>
  );
}
