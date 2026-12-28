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
import { useInk } from "@/components/form-ink";
import { useColorScheme } from "@/components/useColorScheme";
import { useLocale } from "@/lib/i18n";
import { MIN_TARGET, motion, radius, space, type } from "@/theme";

const SHIMMER_MS = 1400;

const ShimmerContext = createContext<SharedValue<number> | null>(null);

/** Static under Reduce Motion. */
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

/** H55, #935: one sweep and one announcement per group. */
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
  const ink = useInk();
  const dark = useColorScheme() === "dark" || ink.scheme === "dark";
  const [barWidth, setBarWidth] = useState(0);
  const sweep = useAnimatedStyle(() => ({
    transform: [{ translateX: (progress.value * 2 - 1) * barWidth }],
  }));
  return (
    <View
      onLayout={(event) => setBarWidth(event.nativeEvent.layout.width)}
      style={{
        backgroundColor: ink.fill,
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

const ROW_WIDTHS = ["86%", "58%", "72%", "44%"] as const;

export function SkeletonSection({ rows = 2, title = false }: { rows?: number; title?: boolean }) {
  const ink = useInk();
  return (
    <View style={{ gap: space.sm }}>
      {title ? (
        <View style={{ paddingHorizontal: space.lg }}>
          <SkeletonBar width="28%" height={type.footnote.fontSize} />
        </View>
      ) : null}
      <View
        style={{
          backgroundColor: ink.card,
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

/** A list whose rows sit straight on the page: a face, and a line or two beside it. */
export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  const ink = useInk();
  return Array.from({ length: rows }, (_, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: the rows are all alike and never move
    <View key={index} style={{ alignItems: "center", flexDirection: "row", gap: space.lg }}>
      <View
        style={{
          backgroundColor: ink.fill,
          borderRadius: MIN_TARGET / 2,
          height: MIN_TARGET,
          width: MIN_TARGET,
        }}
      />
      <View style={{ flex: 1, gap: space.sm }}>
        <SkeletonBar width="64%" />
        <SkeletonBar width="88%" />
      </View>
    </View>
  ));
}

export function SkeletonProfileHeader({
  size,
  shape = "circle",
}: {
  size: number;
  shape?: "circle" | "tile";
}) {
  const ink = useInk();
  return (
    <View style={{ alignItems: "center", gap: space.md }}>
      <View
        style={{
          backgroundColor: ink.fill,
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

export function RevealView({ children }: { children: ReactNode }) {
  return (
    <Animated.View entering={FadeIn.duration(motion.duration.base)} style={{ gap: space.xxl }}>
      {children}
    </Animated.View>
  );
}
