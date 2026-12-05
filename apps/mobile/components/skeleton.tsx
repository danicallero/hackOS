import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { type DimensionValue, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useColorScheme } from "@/components/useColorScheme";
import { useLocale } from "@/lib/i18n";
import { colors, motion, radius, space, type } from "@/theme";

/** One shimmer sweep: slow enough to read as waiting, not as an alert. */
const SHIMMER_MS = 1400;

const ShimmerContext = createContext<SharedValue<number> | null>(null);

/** A 0 → 1 sweep that repeats; static under Reduce Motion. */
function useShimmerDriver() {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) {
      progress.value = 0.5;
      return;
    }
    progress.value = 0;
    progress.value = withRepeat(withTiming(1, { duration: SHIMMER_MS, easing: Easing.linear }), -1);
    return () => cancelAnimation(progress);
  }, [progress, reduceMotion]);
  return progress;
}

/**
 * Placeholders for content still on its way (H55, #935): gray shapes in the page's own
 * sections with a light sweep passing over them, then the real sections fade in. Every bar of a
 * group shares one sweep. One announcement for the whole group.
 */
export function SkeletonGroup({ children, testID }: { children: ReactNode; testID?: string }) {
  const { t } = useLocale();
  const progress = useShimmerDriver();
  return (
    <ShimmerContext.Provider value={progress}>
      <View
        testID={testID}
        accessible
        accessibilityLabel={t("loading")}
        accessibilityRole="progressbar"
        accessibilityLiveRegion="polite"
        style={{ gap: space.xxl }}
      >
        {children}
      </View>
    </ShimmerContext.Provider>
  );
}

/** A gray bar the height of a line of text, with the shimmer sweeping across it. */
export function SkeletonBar({
  width,
  height = type.callout.fontSize,
}: {
  width: DimensionValue;
  height?: number;
}) {
  const shared = useContext(ShimmerContext);
  const own = useShimmerDriver();
  const progress = shared ?? own;
  const dark = useColorScheme() === "dark";
  const [barWidth, setBarWidth] = useState(0);
  const sweep = useAnimatedStyle(() => ({
    transform: [{ translateX: (progress.value * 2 - 1) * barWidth }],
  }));
  return (
    <View
      onLayout={(event) => setBarWidth(event.nativeEvent.layout.width)}
      style={{
        backgroundColor: colors.hover,
        borderCurve: "continuous",
        borderRadius: radius.full,
        height,
        overflow: "hidden",
        width,
      }}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          {
            experimental_backgroundImage: `linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,${dark ? 0.14 : 0.7}) 50%, rgba(255,255,255,0) 100%)`,
            height: "100%",
            width: "100%",
          },
          sweep,
        ]}
      />
    </View>
  );
}

/** Ragged line widths read as text, not as a progress bar. */
const ROW_WIDTHS = ["86%", "58%", "72%", "44%"] as const;

/** A grouped section (`Section`'s shape) with up to four placeholder lines. */
export function SkeletonSection({ rows = 2, title = false }: { rows?: number; title?: boolean }) {
  return (
    <View style={{ gap: space.sm }}>
      {title ? (
        <View style={{ paddingHorizontal: space.lg }}>
          <SkeletonBar width="28%" height={type.footnote.fontSize} />
        </View>
      ) : null}
      <View
        style={{
          backgroundColor: colors.surface,
          borderCurve: "continuous",
          borderRadius: radius.container,
          gap: space.md,
          paddingHorizontal: space.lg,
          paddingVertical: space.lg,
        }}
      >
        {ROW_WIDTHS.slice(0, rows).map((width) => (
          <SkeletonBar key={width} width={width} />
        ))}
      </View>
    </View>
  );
}

/** The header of a profile still without a list to seed it: avatar, name and subtitle. */
export function SkeletonProfileHeader({
  size,
  shape = "circle",
}: {
  size: number;
  shape?: "circle" | "tile";
}) {
  return (
    <View style={{ alignItems: "center", gap: space.md }}>
      <View
        style={{
          backgroundColor: colors.hover,
          borderCurve: "continuous",
          borderRadius: shape === "circle" ? size / 2 : radius.sheet,
          height: size,
          width: size,
        }}
      />
      <SkeletonBar width="46%" height={type.title.fontSize} />
      <SkeletonBar width="32%" />
    </View>
  );
}

/** Wraps content that replaces a skeleton, so it fades in instead of popping. */
export function RevealView({ children }: { children: ReactNode }) {
  return (
    <Animated.View entering={FadeIn.duration(motion.duration.base)} style={{ gap: space.xxl }}>
      {children}
    </Animated.View>
  );
}
