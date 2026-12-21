import { type ReactNode, useCallback, useRef, useState } from "react";
import { Text, type View } from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { hasNativeScrollEdge } from "@/components/scroll-edge";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { useSideRegion } from "@/lib/side-region";
import { useBarTop, useSideInsets } from "@/lib/vertical-bar-edge";
import { colors, space, type } from "@/theme";
import { zIndex } from "@/theme/tokens";

/** How far below its place the bar title starts: it rises this much over the scroll that hands over. */
const RISE = 16;

/** The bar's leading corner where a back circle stands: its inset, 44 pt and a gap. */
const BACK_ROOM = 84;

/**
 * Where a bar title may run, from the window's edges. H55: beside an iOS side column the native
 * back item stands in the column, so the title starts at the band; `end` is counted from the band.
 * Android's rail column never hosts a back item.
 */
export function barTitleInsets(
  end: number,
  side: { left: number; right: number },
  backInColumn: boolean,
) {
  return { left: backInColumn ? side.left + space.lg : BACK_ROOM, right: end + side.right };
}

function useBarTitleInsets(end: number, floatingBack: boolean) {
  const side = useSideInsets();
  const edge = useSideRegion().edge;
  return barTitleInsets(end, side, process.env.EXPO_OS === "ios" && edge !== null && !floatingBack);
}
/** The soft shadow copy of the name that stands in for blur while it rises. */
const DIFFUSE_BLUR = 8;
const clamp01 = (value: number) => {
  "worklet";
  return Math.min(1, Math.max(0, value));
};
/** Only the name's own position decides, never the kicker, headline or artwork around it. */
export function nameReveal(centreY: number, height: number, barCentreY: number) {
  "worklet";
  if (height <= 0) return 0;
  return clamp01((barCentreY + height / 2 - centreY) / height);
}

/** Measures the name on screen, so no offset arithmetic over the layout above it can drift. */
export function useNameReveal(barCentreY: number) {
  const progress = useSharedValue(0);
  const ref = useRef<Text & View>(null);
  const [shown, setShown] = useState(false);
  const update = useCallback(() => {
    ref.current?.measureInWindow((_x, y, _width, height) => {
      const next = nameReveal(y + height / 2, height, barCentreY);
      progress.value = next;
      setShown(next > 0);
    });
  }, [progress, barCentreY]);
  return { progress, ref, update, shown };
}

export function useBarCentreY() {
  return useSafeAreaInsets().top + 22;
}

/** Android has no blur, so it draws the page's wash itself as the edge. */
export function ScrollBarTitle({
  title,
  subtitle,
  end,
  backdrop,
  progress,
  nativeEdge = hasNativeScrollEdge(),
  floatingBack = false,
}: {
  title?: string;
  subtitle?: string;
  end: number;
  backdrop: ReactNode;
  progress: SharedValue<number>;
  /** False for a screen without a native header region, which keeps the custom band. */
  nativeEdge?: boolean;
  floatingBack?: boolean;
}) {
  const barTop = useBarTop();
  const { left, right } = useBarTitleInsets(end, floatingBack);
  const reduceMotion = useReducedMotion();
  const height = barTop + 44 + space.xxl;
  const band = useAnimatedStyle(() => ({ opacity: progress.value }));
  const name = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: reduceMotion ? 0 : (1 - progress.value) * RISE }],
  }));
  // iOS un-blur: a text-shadow copy of the name, diffuse and strongest midway, cross-fades with
  // the sharp one as it rises (Android has no blur: opacity and rise only).
  const diffuse = useAnimatedStyle(() => ({ opacity: 4 * progress.value * (1 - progress.value) }));
  const android = process.env.EXPO_OS === "android";
  const blurProgress = progress;
  return (
    <>
      {android ? (
        <Animated.View
          pointerEvents="none"
          style={[
            { height, left: 0, position: "absolute", right: 0, top: 0, zIndex: zIndex.band },
            band,
          ]}
        >
          <TopEdgeBlur strong height={height} backdrop={backdrop} />
        </Animated.View>
      ) : nativeEdge ? null : (
        <TopEdgeBlur strong height={height} progress={blurProgress} />
      )}
      {title ? (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              height: 44,
              justifyContent: "center",
              left,
              position: "absolute",
              right,
              top: barTop,
              zIndex: zIndex.bandContent,
            },
            name,
          ]}
        >
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={{
              ...(subtitle ? type.subhead : type.body),
              color: colors.label,
              fontWeight: "600",
            }}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text numberOfLines={1} style={{ ...type.caption, color: colors.label }}>
              {subtitle}
            </Text>
          ) : null}
        </Animated.View>
      ) : null}
      {!title || android || reduceMotion ? null : (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              height: 44,
              justifyContent: "center",
              left,
              position: "absolute",
              right,
              top: barTop,
              transform: [{ translateY: 0 }],
              zIndex: zIndex.bandContent,
            },
            diffuse,
          ]}
        >
          <Text
            accessibilityElementsHidden
            numberOfLines={1}
            style={{
              ...(subtitle ? type.subhead : type.body),
              color: "transparent",
              fontWeight: "600",
              textShadowColor: colors.label,
              textShadowOffset: { height: 0, width: 0 },
              textShadowRadius: DIFFUSE_BLUR,
            }}
          >
            {title}
          </Text>
        </Animated.View>
      )}
    </>
  );
}

/**
 * The large in-page title's opacity: gone by the time its bottom edge meets the bar, so it has
 * faded out before reaching the back button's zone and never overprints the bar's title.
 */
export function useLargeTitleFade(progress: SharedValue<number> | null) {
  return useAnimatedStyle(() => ({
    opacity: progress ? 1 - progress.value : 1,
  }));
}
