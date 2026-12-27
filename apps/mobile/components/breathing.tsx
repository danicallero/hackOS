import { type ReactNode, useEffect } from "react";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

export function Breathing({ active, children }: { active: boolean; children: ReactNode }) {
  const reduced = useReducedMotion();
  const level = useSharedValue(1);
  useEffect(() => {
    if (!active || reduced) {
      level.value = 1;
      return;
    }
    level.value = withRepeat(
      withTiming(0.35, { duration: 900, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    );
    return () => cancelAnimation(level);
  }, [active, level, reduced]);
  const style = useAnimatedStyle(() => ({ opacity: level.value }));
  return <Animated.View style={style}>{children}</Animated.View>;
}
