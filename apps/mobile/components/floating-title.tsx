import { type ReactNode, useCallback, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
} from "react-native-reanimated";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { nativeBarHeight } from "@/lib/native-bar-height";
import { useBarInSideColumn } from "@/lib/side-region";
import { useBarTop, useSideInsets, useWindowControlsRoom } from "@/lib/vertical-bar-edge";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER, colors, SCREEN_TITLE_CENTER, space, type } from "@/theme";
import type { ReadingColumn } from "@/theme/layout-participant";
import { zIndex } from "@/theme/tokens";

/** How far below its place the bar title starts: it rises this much over the scroll that hands over. */
const RISE = 16;
export const BAR_ROW_HEIGHT = 44;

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
  const [covered, setCovered] = useState(false);
  const update = useCallback(
    (offset: number) => {
      scrollY.value = offset;
      ref.current?.measureInWindow((_x, y, _width, height) => {
        const next = nameReveal(y + height / 2, height, barCentreY);
        progress.value = next;
        setShown(next > 0);
        setCovered(next === 1);
      });
    },
    [progress, scrollY, barCentreY],
  );
  return { progress, scrollY, ref, update, shown, covered };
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
export function useBarTitleTop({
  besideBarItems = false,
  floatingBack = false,
}: BarTitlePlace = {}) {
  const barTop = useBarTop();
  const barInColumn = useBarInSideColumn();
  if (barInColumn && besideBarItems) return SCREEN_TITLE_CENTER - BAR_ROW_HEIGHT / 2;
  return floatingBack ? barTop : barTop + (nativeBarHeight() - BAR_ROW_HEIGHT) / 2;
}

export function useBarCentreY(place: BarTitlePlace = {}) {
  return useBarTitleTop(place) + BAR_ROW_HEIGHT / 2;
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
 * H55: the band under the title is the page's own wash, solid behind the words and soft under them,
 * so what scrolls is gone before it reaches the title. A blur alone, the system's included, leaves
 * shapes behind the words and a pale box where a card passes (#1915).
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
  bandProgress = progress,
  pinnedAt = 0,
  floatingBack = false,
  besideBarItems = false,
  column,
  back = false,
  solid = false,
  announced = true,
  besideList = false,
}: {
  title?: string;
  subtitle?: string;
  /** What the bar's own buttons take from the page's edge, past its gutter with a `column`. */
  end: number;
  /** The title starts on the line of the page's rows, unless something of the bar stands there. */
  column?: ReadingColumn;
  /** With a `column`: the bar has a back circle at its leading edge. */
  back?: boolean;
  /** The page stops under the bar, so nothing passes behind it to soften. */
  solid?: boolean;
  /** False while the page's own title is still the one a screen reader finds. */
  announced?: boolean;
  /** The page is what a list opened, on its right: the window's leading edge is the list's. */
  besideList?: boolean;
  backdrop: ReactNode;
  /** The wash that scrolls with the content, and the offset it scrolls by. */
  hero?: ReactNode;
  scrollY?: SharedValue<number>;
  progress: SharedValue<number>;
  /** The route pads this page clear of the side column, and its wash runs under it. */
  padded?: boolean;
  /** iOS: how much of the band shows, when it comes before the title. */
  bandProgress?: SharedValue<number>;
  /** Where headers pinned under the bar start: the band stops there, so it never covers them. */
  pinnedAt?: number;
} & BarTitlePlace) {
  const top = useBarTitleTop({ besideBarItems, floatingBack });
  const side = useSideInsets();
  const barInColumn = useBarInSideColumn();
  const ownSide = padded || besideList ? NO_INSETS : side;
  const { left, right } = barTitleInsets(
    end,
    padded ? NO_INSETS : side,
    barInColumn && !floatingBack,
  );
  const bleed = padded ? { left: besideList ? 0 : side.left, right: side.right } : NO_INSETS;
  const controlsRoom = useWindowControlsRoom();
  const windowControls = besideList ? 0 : controlsRoom;
  const reduceMotion = useReducedMotion();
  const android = process.env.EXPO_OS === "android";
  const height = top + BAR_ROW_HEIGHT + space.xxl;
  const shown = android ? progress : bandProgress;
  const band = useAnimatedStyle(() => ({ opacity: shown.value }));
  const name = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: reduceMotion ? 0 : (1 - progress.value) * RISE }],
  }));
  // iOS un-blur: a text-shadow copy of the name, diffuse and strongest midway, cross-fades with
  // the sharp one as it rises (Android has no blur: opacity and rise only).
  const diffuse = useAnimatedStyle(() => ({ opacity: 4 * progress.value * (1 - progress.value) }));
  const row = {
    height: BAR_ROW_HEIGHT,
    justifyContent: "center",
    left: column ? ownSide.left : left,
    position: "absolute",
    right: column ? ownSide.right : right,
    top,
    zIndex: zIndex.bandContent,
  } as const;
  const taken = windowControls + (back && !barInColumn ? BACK_ROOM : 0);
  const line = column
    ? [
        column.content,
        {
          paddingLeft: column.content.paddingHorizontal + Math.max(0, taken - column.lead),
          paddingRight:
            column.content.paddingHorizontal +
            Math.max(0, end + column.content.paddingHorizontal - column.lead),
        },
      ]
    : null;
  const font = { ...(subtitle ? type.subhead : type.body), fontWeight: "600" } as const;
  return (
    <>
      {solid ? null : android ? (
        <Animated.View
          pointerEvents="none"
          style={[
            { height, left: 0, position: "absolute", right: 0, top: 0, zIndex: zIndex.band },
            band,
          ]}
        >
          <TopEdgeBlur strong height={height} backdrop={backdrop} />
        </Animated.View>
      ) : pinnedAt > 0 ? (
        <Animated.View
          pointerEvents="none"
          testID="edge-backdrop"
          style={[
            {
              backgroundColor: colors.background,
              height: pinnedAt,
              left: 0,
              position: "absolute",
              right: 0,
              top: 0,
              zIndex: zIndex.band,
            },
            band,
          ]}
        />
      ) : (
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
            progress={bandProgress}
            backdrop={<PageWash backdrop={backdrop} hero={hero} scrollY={scrollY} bleed={bleed} />}
          />
        </View>
      )}
      {title ? (
        <Animated.View
          accessibilityElementsHidden={!announced}
          importantForAccessibility={announced ? "auto" : "no-hide-descendants"}
          pointerEvents="none"
          style={[row, name]}
        >
          <View style={line}>
            <Text
              accessibilityRole="header"
              maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
              numberOfLines={1}
              style={{ ...font, color: colors.label }}
              testID="bar-title"
            >
              {title}
            </Text>
            {subtitle ? (
              <Text
                maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
                numberOfLines={1}
                style={{ ...type.caption, color: colors.label }}
              >
                {subtitle}
              </Text>
            ) : null}
          </View>
        </Animated.View>
      ) : null}
      {!title || android || reduceMotion ? null : (
        <Animated.View
          pointerEvents="none"
          style={[row, { transform: [{ translateY: 0 }] }, diffuse]}
        >
          <View style={line}>
            <Text
              accessibilityElementsHidden
              maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
              numberOfLines={1}
              style={{
                ...font,
                color: "transparent",
                textShadowColor: colors.label,
                textShadowOffset: { height: 0, width: 0 },
                textShadowRadius: DIFFUSE_BLUR,
              }}
            >
              {title}
            </Text>
          </View>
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
