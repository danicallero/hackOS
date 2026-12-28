import { WINNER_GOLD as GOLD, WINNER_MEDAL } from "@hackos/shared/winner-medal";
import { type ReactNode, useEffect, useId } from "react";
import { type ColorValue, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { useLocale } from "@/lib/i18n";
import { radius as corner, space, type } from "@/theme";
import { zIndex } from "@/theme/tokens";

/** H60: a published winner, where the word does not fit. It never tells the place. */
export function WinnerMedal({ size }: { size: number }) {
  const id = useId();
  return (
    <View
      accessible={false}
      testID="winner-medal"
      style={{ alignItems: "center", height: size, justifyContent: "center", width: size }}
    >
      <Svg
        width={size}
        height={size}
        viewBox={`0 0 ${WINNER_MEDAL.view} ${WINNER_MEDAL.view}`}
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <LinearGradient id={`${id}-rim`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={GOLD.light} />
            <Stop offset="0.5" stopColor={GOLD.base} />
            <Stop offset="1" stopColor={GOLD.deep} />
          </LinearGradient>
          <LinearGradient id={`${id}-face`} x1="1" y1="1" x2="0" y2="0">
            <Stop offset="0" stopColor={GOLD.light} />
            <Stop offset="1" stopColor={GOLD.base} />
          </LinearGradient>
        </Defs>
        <Path d={WINNER_MEDAL.edge} fill={`url(#${id}-rim)`} />
        <Circle
          cx={WINNER_MEDAL.centre}
          cy={WINNER_MEDAL.centre}
          r={WINNER_MEDAL.face}
          fill={`url(#${id}-face)`}
        />
        <Circle
          cx={WINNER_MEDAL.centre}
          cy={WINNER_MEDAL.centre}
          r={WINNER_MEDAL.face}
          fill="none"
          stroke={GOLD.deep}
          strokeOpacity={0.55}
          strokeWidth={2}
        />
        <Path
          d={WINNER_MEDAL.star}
          fill={GOLD.ink}
          stroke={GOLD.ink}
          strokeLinejoin="round"
          strokeWidth={4}
        />
      </Svg>
    </View>
  );
}

/** As wide as the symbol of the quiet line under it. */
const LINE_MEDAL = 18;

/** H60: one prize inside a list or a card, where a capsule for each would weigh too much. */
export function PrizeLine({
  color,
  lead = { width: LINE_MEDAL, gap: space.sm },
  children,
}: {
  color: ColorValue;
  /** The room before the words, when the lines around it keep another. */
  lead?: { width: number; gap: number };
  children: string;
}) {
  return (
    <View style={{ alignItems: "center", flexDirection: "row", gap: lead.gap }}>
      <View style={{ minWidth: lead.width }}>
        <WinnerMedal size={LINE_MEDAL} />
      </View>
      <Text style={[type.subhead, { color, flex: 1, fontWeight: "600" }]}>{children}</Text>
    </View>
  );
}

const SEAL = 36;

/** H60: the same mark with its word. The seal rides over the end of a pale capsule, never gold on gold. */
export function WinnerBadge() {
  const { t } = useLocale();
  return (
    <View style={{ alignItems: "center", alignSelf: "flex-start", flexDirection: "row" }}>
      <View style={{ marginRight: -SEAL / 2, zIndex: zIndex.raised }}>
        <WinnerMedal size={SEAL} />
      </View>
      <View
        style={{
          backgroundColor: GOLD.light,
          borderRadius: corner.full,
          paddingLeft: SEAL / 2 + space.xs,
          paddingRight: space.md,
          paddingVertical: space.xxs,
        }}
      >
        <Text style={[type.headline, { color: GOLD.ink }]}>{t("projectWinner")}</Text>
      </View>
    </View>
  );
}

const SHEEN_MS = 1100;
const SHEEN_DELAY_MS = 500;

/** Light crosses the metal once as it appears. */
function Sheen({ width, delay }: { width: number; delay: number }) {
  const reduced = useReducedMotion();
  const travel = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    travel.value = withDelay(
      SHEEN_DELAY_MS + delay,
      withTiming(1, { duration: SHEEN_MS, easing: Easing.inOut(Easing.cubic) }),
    );
  }, [delay, reduced, travel]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: -width + travel.value * width * 2.2 }, { skewX: "-18deg" }],
  }));
  if (reduced) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          bottom: 0,
          experimental_backgroundImage:
            "linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.45) 50%, rgba(255,255,255,0) 100%)",
          position: "absolute",
          top: 0,
          width: width * 0.6,
        },
        style,
      ]}
    />
  );
}

/** A winner's picture, framed in gold. */
export function GoldFrame({
  width,
  height,
  radius,
  thickness,
  delay = 0,
  children,
}: {
  width: number;
  height: number;
  radius: number;
  thickness: number;
  delay?: number;
  children: ReactNode;
}) {
  return (
    <View
      style={{
        borderCurve: "continuous",
        borderRadius: radius,
        experimental_backgroundImage: `linear-gradient(135deg, ${GOLD.light} 0%, ${GOLD.base} 35%, ${GOLD.deep} 65%, ${GOLD.light} 100%)`,
        height,
        overflow: "hidden",
        padding: thickness,
        width,
      }}
    >
      <View
        style={{
          borderCurve: "continuous",
          borderRadius: radius - thickness,
          flex: 1,
          overflow: "hidden",
        }}
      >
        {children}
      </View>
      <Sheen width={width} delay={delay} />
    </View>
  );
}
