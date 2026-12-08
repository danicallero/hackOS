import { useEffect } from "react";
import {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { motion } from "@/theme";

/**
 * H4: the list pane's width glides to a new target (a foldable entering book mode aligns the
 * divider with the crease) instead of jumping. The first render sits on the target, and reduced
 * motion snaps. Spread the returned style on an `Animated.View`.
 */
export function useAnimatedPaneWidth(target: number) {
  const reducedMotion = useReducedMotion();
  const width = useSharedValue(target);
  useEffect(() => {
    width.value = reducedMotion
      ? target
      : withTiming(target, { duration: motion.duration.base, easing: Easing.out(Easing.cubic) });
  }, [reducedMotion, target, width]);
  return useAnimatedStyle(() => ({ width: width.value }));
}
