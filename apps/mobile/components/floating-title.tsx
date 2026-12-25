import { type ReactNode, useCallback, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
} from "react-native-reanimated";
import { hasNativeScrollEdge } from "@/components/scroll-edge";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { nativeBarHeight } from "@/lib/native-bar-height";
import { useBarInSideColumn } from "@/lib/side-region";
import { useBarTop, useSideInsets } from "@/lib/vertical-bar-edge";
import { colors, SCREEN_TITLE_CENTER, space, type } from "@/theme";
import { zIndex } from "@/theme/tokens";

/** How far below its place the bar title starts: it rises this much over the scroll that hands over. */
const RISE = 16;
const ROW_HEIGHT = 44;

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

/**
 * Measures the name on screen, so no offset arithmetic over the layout above it can drift.
 * `scrollY` is for the page's hero alone (`ScrollBarTitle`).
 */
export function useNameReveal(barCentreY: number) {
  const progress = useSharedValue(0);
  const scrollY = useSharedValue(0);
  const ref = useRef<Text & View>(null);
  const [shown, setShown] = useState(false);
  const update = useCallback(
    (offset: number) => {
      scrollY.value = offset;
      ref.current?.measureInWindow((_x, y, _width, height) => {
        const next = nameReveal(y + height / 2, height, barCentreY);
        progress.value = next;
        setShown(next > 0);
      });
    },
    [progress, scrollY, barCentreY],
  );
  return { progress, scrollY, ref, update, shown };
}

interface BarTitlePlace {
  /** The screen keeps buttons in the native bar that iOS does not move into a side column. */
  besideBarItems?: boolean;
  /** The page draws its own back circle, so the row is as tall as the circle on both platforms. */
  floatingBack?: boolean;
}

/**
 * The top of the bar title's row. Beside a side column, `besideBarItems` puts it on the line of the
 * buttons iOS leaves in the bar (a text button, a custom view); with none left it stays at the top.
 */
function useBarTitleTop({ besideBarItems = false, floatingBack = false }: BarTitlePlace) {
  const barTop = useBarTop();
  const barInColumn = useBarInSideColumn();
  if (barInColumn && besideBarItems) return SCREEN_TITLE_CENTER - ROW_HEIGHT / 2;
  return floatingBack ? barTop : barTop + (nativeBarHeight() - ROW_HEIGHT) / 2;
}

export function useBarCentreY(place: BarTitlePlace = {}) {
  return useBarTitleTop(place) + ROW_HEIGHT / 2;
}

const NO_INSETS = { left: 0, right: 0 };

/**
 * What the page shows with its content taken away: the fixed backdrop and the hero where the scroll
 * left it. Any other color would read as a slab over the page.
 */
function PageWash({
  backdrop,
  hero,
  scrollY,
  bleed,
}: {
  backdrop: ReactNode;
  hero: ReactNode;
  scrollY?: SharedValue<number>;
  bleed: { left: number; right: number };
}) {
  const scrolled = useAnimatedStyle(() => ({
    transform: [{ translateY: -(scrollY?.value ?? 0) }],
  }));
  return (
    <>
      <View style={[StyleSheet.absoluteFill, bleed]}>{backdrop}</View>
      {hero ? (
        <Animated.View style={[StyleSheet.absoluteFill, scrolled]}>{hero}</Animated.View>
      ) : null}
    </>
  );
}

/**
 * Android has no blur, so it draws the page's wash itself as the edge. So does iOS beside a side
 * column, where no native bar draws one (H55, #1915).
 */
export function ScrollBarTitle({
  title,
  subtitle,
  end,
  backdrop,
  hero,
  scrollY,
  progress,
  padded = false,
  nativeEdge = hasNativeScrollEdge(),
  floatingBack = false,
  besideBarItems = false,
}: {
  title?: string;
  subtitle?: string;
  end: number;
  backdrop: ReactNode;
  /** The wash that scrolls with the content, and the offset it scrolls by. */
  hero?: ReactNode;
  scrollY?: SharedValue<number>;
  progress: SharedValue<number>;
  /** The route pads this page clear of the side column, and its wash runs under it. */
  padded?: boolean;
  /** False for a screen without a native header region, which keeps the custom band. */
  nativeEdge?: boolean;
} & BarTitlePlace) {
  const top = useBarTitleTop({ besideBarItems, floatingBack });
  const side = useSideInsets();
  const barInColumn = useBarInSideColumn();
  const { left, right } = barTitleInsets(
    end,
    padded ? NO_INSETS : side,
    barInColumn && !floatingBack,
  );
  const bleed = padded ? side : NO_INSETS;
  const reduceMotion = useReducedMotion();
  const height = top + ROW_HEIGHT + space.xxl;
  const band = useAnimatedStyle(() => ({ opacity: progress.value }));
  const name = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: reduceMotion ? 0 : (1 - progress.value) * RISE }],
  }));
  // iOS un-blur: a text-shadow copy of the name, diffuse and strongest midway, cross-fades with
  // the sharp one as it rises (Android has no blur: opacity and rise only).
  const diffuse = useAnimatedStyle(() => ({ opacity: 4 * progress.value * (1 - progress.value) }));
  const android = process.env.EXPO_OS === "android";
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
      ) : barInColumn ? (
        <View
          pointerEvents="none"
          style={{
            height,
            left: -bleed.left,
            position: "absolute",
            right: -bleed.right,
            top: 0,
            zIndex: zIndex.band,
          }}
        >
          <TopEdgeBlur
            strong
            painted
            height={height}
            progress={progress}
            backdrop={<PageWash backdrop={backdrop} hero={hero} scrollY={scrollY} bleed={bleed} />}
          />
        </View>
      ) : nativeEdge ? null : (
        <TopEdgeBlur strong height={height} progress={progress} />
      )}
      {title ? (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              height: ROW_HEIGHT,
              justifyContent: "center",
              left,
              position: "absolute",
              right,
              top,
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
              height: ROW_HEIGHT,
              justifyContent: "center",
              left,
              position: "absolute",
              right,
              top,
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
