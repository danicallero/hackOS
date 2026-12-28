import { useIsFocused } from "expo-router";
import { useEffect } from "react";
import { Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useInk } from "@/components/form-ink";
import { colors, radius, space, type } from "@/theme";
import { noTextShadow } from "@/theme/android-header";

const DOT = space.sm;
const TABULAR = { fontVariant: ["tabular-nums" as const] };

/** H45. */
export function ActivityStatus({
  label,
  time,
  live,
}: {
  label: string;
  time: string;
  live: boolean;
}) {
  const ink = useInk();
  if (!live)
    return (
      <Text style={[noTextShadow, type.subhead, TABULAR, { color: colors.label }]}>
        {label} {time}
      </Text>
    );
  return (
    <View
      style={{
        alignItems: "center",
        columnGap: space.sm,
        flexDirection: "row",
        flexWrap: "wrap",
      }}
    >
      <View style={{ alignItems: "center", flexDirection: "row", gap: space.sm }}>
        <PulsingDot />
        <Text style={[noTextShadow, type.subhead, { color: colors.label, fontWeight: "600" }]}>
          {label}
        </Text>
      </View>
      <Text style={[noTextShadow, type.footnote, TABULAR, { color: ink.secondaryLabel }]}>
        {time}
      </Text>
    </View>
  );
}

function PulsingDot() {
  const reduceMotion = useReducedMotion();
  const inView = useIsFocused();
  const glow = useSharedValue(1);
  useEffect(() => {
    if (reduceMotion || !inView) return;
    glow.value = 1;
    glow.value = withRepeat(withTiming(0.25, { duration: 900 }), -1, true);
    return () => cancelAnimation(glow);
  }, [glow, inView, reduceMotion]);
  const style = useAnimatedStyle(() => ({ opacity: glow.value }));
  return (
    <Animated.View
      style={[
        { backgroundColor: colors.destructive, borderRadius: radius.full, height: DOT, width: DOT },
        style,
      ]}
    />
  );
}
