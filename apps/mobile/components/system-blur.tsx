import { BlurView } from "expo-blur";
import type { StyleProp, ViewStyle } from "react-native";
import { useColorScheme } from "react-native";
import Animated, { type SharedValue, useAnimatedProps } from "react-native-reanimated";

const AnimatedBlurView = Animated.createAnimatedComponent(BlurView);

/** The system's chrome material, the same blur a native bar draws. Fill a parent with it. */
export function SystemBlur({
  style,
  intensity = 40,
  dark,
  progress,
}: {
  style?: StyleProp<ViewStyle>;
  intensity?: number;
  /** For a surface painted dark in either appearance. */
  dark?: boolean;
  /** 0 to 1: scales the intensity with the page's scroll, so the blur arrives with the content. */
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
