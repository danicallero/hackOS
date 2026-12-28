import { useEffect, useRef } from "react";
import {
  cancelAnimation,
  Easing,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

/** One way of the mark's idle drift: slow enough not to pull the eye from the form. */
const DRIFT_MS = 6000;

/** `moving` is false under another page: it stays mounted there, and nobody sees it drift. (H55) */
export function useDrift(moving = true) {
  const reducedMotion = useReducedMotion();
  const drift = useSharedValue(0);
  const begun = useRef(false);
  useEffect(() => {
    if (reducedMotion || !moving) return;
    const way = { duration: DRIFT_MS, easing: Easing.inOut(Easing.sin) };
    const sway = withRepeat(withTiming(1, way), -1, true);
    // A repeat swings from where it starts, so one stopped half way has to go back first.
    drift.value = begun.current ? withSequence(withTiming(0, way), sway) : sway;
    begun.current = true;
    return () => cancelAnimation(drift);
  }, [drift, moving, reducedMotion]);
  return drift;
}
