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
 * motion snaps. Pass the returned style to an `Animated.View`.
 *
 * H55, #1908: the target width is also a plain style. Reanimated leaves a style that a view gets
 * after its first render out of React's layout, so when its first update was lost while a foldable
 * unfolded, the list pane had no width and collapsed.
 */
export function useAnimatedPaneWidth(target: number) {
  const reducedMotion = useReducedMotion();
  const width = useSharedValue(target);
  useEffect(() => {
    width.value = reducedMotion
      ? target
      : withTiming(target, { duration: motion.duration.base, easing: Easing.out(Easing.cubic) });
  }, [reducedMotion, target, width]);
  const glide = useAnimatedStyle(() => ({ width: width.value }));
  return [{ width: target }, glide];
}
