import { useEffect } from "react";
import { Text, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { colors, radius, space, type } from "@/theme";
import { noTextShadow } from "@/theme/android-header";

const DOT = space.sm;
const TABULAR = { fontVariant: ["tabular-nums" as const] };

/** H45: the countdown before an activity, or that it is on and how long it has left. */
export function ActivityStatus({
  label,
  time,
  live,
}: {
  label: string;
  time: string;
  live: boolean;
}) {
  if (!live)
    return (
      <Text style={[noTextShadow, type.subhead, TABULAR, { color: colors.warning }]}>
        {label} {time}
      </Text>
    );
  return (
    <View style={{ alignItems: "center", flexDirection: "row", gap: space.sm }}>
      <PulsingDot />
      <Text style={[noTextShadow, type.subhead, { color: colors.destructive, fontWeight: "600" }]}>
        {label}
      </Text>
      <Text style={[noTextShadow, type.footnote, TABULAR, { color: colors.secondaryLabel }]}>
        {time}
      </Text>
    </View>
  );
}

function PulsingDot() {
  const reduceMotion = useReducedMotion();
  const glow = useSharedValue(1);
  useEffect(() => {
    if (!reduceMotion) glow.value = withRepeat(withTiming(0.25, { duration: 900 }), -1, true);
  }, [glow, reduceMotion]);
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
