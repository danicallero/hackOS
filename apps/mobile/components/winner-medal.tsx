import { type ReactNode, useEffect, useId } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { type } from "@/theme";
import { metalOf } from "@/theme/metals";

const VIEW = 100;
const CENTRE = VIEW / 2;
const LOBES = 14;
const EDGE = Array.from({ length: LOBES * 10 }, (_, step) => {
  const angle = (step / (LOBES * 10)) * Math.PI * 2;
  const reach = 45.5 + 2.5 * Math.cos(angle * LOBES);
  const x = CENTRE + reach * Math.cos(angle);
  const y = CENTRE + reach * Math.sin(angle);
  return `${step ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`;
}).join("");

/** H60: the place a published winner took, as a struck medal. The text beside it names the prize. */
export function WinnerMedal({ rank, size }: { rank: number; size: number }) {
  const metal = metalOf(rank);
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
        viewBox={`0 0 ${VIEW} ${VIEW}`}
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <LinearGradient id={`${id}-rim`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={metal.light} />
            <Stop offset="0.5" stopColor={metal.base} />
            <Stop offset="1" stopColor={metal.deep} />
          </LinearGradient>
          <LinearGradient id={`${id}-face`} x1="1" y1="1" x2="0" y2="0">
            <Stop offset="0" stopColor={metal.light} />
            <Stop offset="1" stopColor={metal.base} />
          </LinearGradient>
        </Defs>
        <Path d={`${EDGE}Z`} fill={`url(#${id}-rim)`} />
        <Circle cx={CENTRE} cy={CENTRE} r={34} fill={`url(#${id}-face)`} />
        <Circle
          cx={CENTRE}
          cy={CENTRE}
          r={34}
          fill="none"
          stroke={metal.deep}
          strokeOpacity={0.55}
          strokeWidth={2}
        />
      </Svg>
      <Text
        dynamicTypeRamp="title1"
        maxFontSizeMultiplier={1}
        style={[
          type.title,
          {
            color: metal.ink,
            fontSize: size * 0.42,
            fontVariant: ["tabular-nums"],
            lineHeight: size * 0.5,
          },
        ]}
      >
        {rank}
      </Text>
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

/** A picture framed in the metal of its place. */
export function MetalFrame({
  rank,
  width,
  height,
  radius,
  thickness,
  delay = 0,
  children,
}: {
  rank: number;
  width: number;
  height: number;
  radius: number;
  thickness: number;
  delay?: number;
  children: ReactNode;
}) {
  const metal = metalOf(rank);
  return (
    <View
      style={{
        borderCurve: "continuous",
        borderRadius: radius,
        experimental_backgroundImage: `linear-gradient(135deg, ${metal.light} 0%, ${metal.base} 35%, ${metal.deep} 65%, ${metal.light} 100%)`,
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
