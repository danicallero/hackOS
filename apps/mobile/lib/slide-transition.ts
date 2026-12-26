import {
  type EntryAnimationsValues,
  type ExitAnimationsValues,
  type WithTimingConfig,
  withTiming,
} from "react-native-reanimated";

type Side = "left" | "right";

/**
 * Reanimated's Slide presets animate the x the view had when it mounted, so a layout that settles
 * mid-slide (a modal's first size, an unfold) leaves the view off center. These move a transform.
 */
export function slideIn(from: Side, timing?: WithTimingConfig) {
  const sign = from === "right" ? 1 : -1;
  return ({ windowWidth }: EntryAnimationsValues) => {
    "worklet";
    return {
      initialValues: { transform: [{ translateX: sign * windowWidth }] },
      animations: { transform: [{ translateX: withTiming(0, timing) }] },
    };
  };
}

export function slideOut(to: Side, timing?: WithTimingConfig) {
  const sign = to === "right" ? 1 : -1;
  return ({ windowWidth }: ExitAnimationsValues) => {
    "worklet";
    return {
      initialValues: { transform: [{ translateX: 0 }] },
      animations: { transform: [{ translateX: withTiming(sign * windowWidth, timing) }] },
    };
  };
}
