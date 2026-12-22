import { BlurView } from "expo-blur";
import type { StyleProp, ViewStyle } from "react-native";
import { useColorScheme } from "react-native";
import Animated, { type SharedValue, useAnimatedProps } from "react-native-reanimated";

const AnimatedBlurView = Animated.createAnimatedComponent(BlurView);

/** Fill a parent with it. */
export function SystemBlur({
  style,
  intensity = 40,
  dark,
  progress,
}: {
  style?: StyleProp<ViewStyle>;
  intensity?: number;
  dark?: boolean;
  progress?: SharedValue<number>;
}) {
  const scheme = useColorScheme();
  const animated = useAnimatedProps(() => ({
    intensity: progress ? intensity * progress.value : intensity,
  }));
  return (
    <AnimatedBlurView
      pointerEvents="none"
      animatedProps={progress ? animated : undefined}
      intensity={progress ? 0 : intensity}
      tint={dark || scheme === "dark" ? "systemChromeMaterialDark" : "systemChromeMaterialLight"}
      style={[{ bottom: 0, left: 0, position: "absolute", right: 0, top: 0 }, style]}
    />
  );
}
