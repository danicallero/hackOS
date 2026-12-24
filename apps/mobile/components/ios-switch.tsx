import { useEffect } from "react";
import type { SwitchProps } from "react-native";
import Animated, {
  interpolateColor,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { switchOffTrack, useInk } from "@/components/form-ink";
import { PressableFeedback } from "@/components/pressable-feedback";
import { colors, motion } from "@/theme";

const WIDTH = 51;
const HEIGHT = 31;
const THUMB = 27;
const INSET = 2;

/**
 * H55, H59: replaces Material's Switch on Android. Colors are read per render so a scheme change
 * recolors the track.
 */
export function IosSwitch({
  value = false,
  onValueChange,
  disabled = false,
  style,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: SwitchProps) {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(value ? 1 : 0);
  const position = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    const to = value ? 1 : 0;
    // Under Reduce Motion the thumb jumps and only the color fades.
    position.value = reduceMotion ? to : withSpring(to, motion.spring);
    progress.value = reduceMotion
      ? withTiming(to, { duration: motion.duration.fast, reduceMotion: ReduceMotion.Never })
      : withSpring(to, motion.spring);
  }, [value, reduceMotion, position, progress]);

  const off = String(switchOffTrack(useInk()));
  const on = String(colors.success);
  const track = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [off, on]),
  }));
  const thumb = useAnimatedStyle(() => ({
    transform: [{ translateX: position.value * (WIDTH - THUMB - INSET * 2) }],
  }));

  return (
    <PressableFeedback
      feedback="none"
      haptic="selection"
      accessibilityHint={accessibilityHint}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      hitSlop={6}
      onPress={() => onValueChange?.(!value)}
      style={style}
      testID={testID}
    >
      <Animated.View
        style={[
          { borderRadius: HEIGHT / 2, height: HEIGHT, justifyContent: "center", width: WIDTH },
          track,
        ]}
      >
        <Animated.View
          style={[
            {
              backgroundColor: colors.glassLightSurface,
              borderRadius: THUMB / 2,
              boxShadow: "0 2px 4px rgba(0, 0, 0, 0.25)",
              height: THUMB,
              marginLeft: INSET,
              width: THUMB,
            },
            thumb,
          ]}
        />
      </Animated.View>
    </PressableFeedback>
  );
}
