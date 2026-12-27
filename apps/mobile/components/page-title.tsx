import type { ComponentProps, ReactNode } from "react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ColorValue } from "react-native";
import { Text, useWindowDimensions, View } from "react-native";
import Animated, { useDerivedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  BAR_ROW_HEIGHT,
  ScrollBarTitle,
  useBarCentreY,
  useBarTitleTop,
  useLargeTitleFade,
  useNameReveal,
} from "@/components/floating-title";
import { useNativeBarClearance } from "@/lib/use-native-bar-clearance";
import { useWindowControlsRoom } from "@/lib/vertical-bar-edge";
import { colors, SCREEN_TITLE, space, type } from "@/theme";
import type { ReadingColumn } from "@/theme/layout-participant";
import { MIN_TARGET, zIndex } from "@/theme/tokens";

/** H55: how much of the band under a bar title shows at this scroll. */
export function scrolledEdgeProgress(offset: number) {
  "worklet";
  return Math.min(1, Math.max(0, (offset - 8) / 8));
}

/** H55: the band under a bar title, for a wash that a screen draws outside its page. */
export function useBarBandHeight() {
  return useBarTitleTop() + BAR_ROW_HEIGHT + space.xxl;
}

/** From the top safe area to the content of a page, clear of the bar's buttons. */
export const PAGE_TOP_GAP = 56;

/**
 * H55: where the content of a page starts, title included when it is not in the bar. The same on
 * every page, so a screen adds nothing over its first row.
 */
export function usePageTop(): number {
  const underRow = useBarTitleTop() + BAR_ROW_HEIGHT + space.sm;
  return useNativeBarClearance(Math.max(useSafeAreaInsets().top + PAGE_TOP_GAP, underRow));
}

/** The row of the buttons where the app draws them, on the line of the page's rows. */
export function BarRow({
  column,
  width,
  children,
}: {
  column: ReadingColumn;
  /** Of the list pane it stands over; the page's own without it. */
  width?: number;
  children: ReactNode;
}) {
  const top = useBarTitleTop();
  return (
    <View
      pointerEvents="box-none"
      style={{
        alignItems: "center",
        flexDirection: "row",
        justifyContent: "space-between",
        left: 0,
        minHeight: BAR_ROW_HEIGHT,
        paddingHorizontal: column.content.paddingHorizontal,
        position: "absolute",
        top,
        width: width ?? "100%",
        zIndex: zIndex.control,
      }}
    >
      {children}
    </View>
  );
}

/**
 * H55: a `page` is a place in the app, named with a word of ours. A `name` is what someone called a
 * company, a project or an activity: it runs longer and stands under a logo or a kicker.
 */
const TITLE_KIND = {
  page: { ramp: "largeTitle", style: type.largeTitle },
  name: { ramp: "title1", style: type.title },
} as const;

/**
 * H55: beside a list, how much lower the smaller name of what it opened starts, so it and the list's
 * title stand on one line: San Francisco's ascent is 0.95 of its size.
 */
export const PANE_NAME_DROP = Math.round((type.largeTitle.fontSize - type.title.fontSize) * 0.95);

const ITEM_GAP = { native: 14, drawn: space.sm };

/**
 * What `count` buttons take from the bar, past the page's gutter. UIKit answers for the place of an
 * item only after it has drawn it, too late to choose where the title stands without a jump.
 */
export function barItemsRoom(count: number, bar: keyof typeof ITEM_GAP): number {
  return count > 0 ? count * MIN_TARGET + (count - 1) * ITEM_GAP[bar] : 0;
}

/** More room than it left for, so a title does not flip while a window is being resized. */
const RETURN_ROOM = 6;

/** H55: whether a title stands whole in the row of the buttons, on the line of the page's rows. */
export function titleFitsBar({
  title,
  pageWidth,
  lead,
  gutter,
  end,
  windowControls,
  inBar,
}: {
  /** The natural size of the title, on one line. */
  title: { width: number; height: number };
  pageWidth: number;
  /** From the page's leading edge to its rows. */
  lead: number;
  gutter: number;
  /** What the buttons take from the page's trailing edge, past its gutter. */
  end: number;
  windowControls: number;
  /** It stands there now. */
  inBar: boolean;
}): boolean {
  const firstButton = pageWidth - gutter - end;
  const needed = title.width + space.sm + (inBar ? 0 : RETURN_ROOM);
  return title.height <= BAR_ROW_HEIGHT && lead >= windowControls && lead + needed <= firstButton;
}

/**
 * The scroll of a page and where its title stands. A `root` page has no Back, so its title stands in
 * the bar while it fits there; every other title is the first line of the page and hands over to a
 * small one in the bar.
 */
export function usePageTitle({
  root = false,
  ...place
}: Parameters<typeof useBarCentreY>[0] & { root?: boolean } = {}) {
  const { update, ...reveal } = useNameReveal(useBarCentreY(place));
  const [scrolled, setScrolled] = useState(false);
  const [fits, setFits] = useState(true);
  const inBar = root && fits;
  const lastOffset = useRef(0);
  const onOffset = useCallback(
    (offset: number) => {
      lastOffset.current = offset;
      setScrolled(offset > 8);
      update(offset);
    },
    [update],
  );
  // A title that leaves the bar on a scrolled page is already under it.
  useEffect(() => {
    if (root && !inBar && lastOffset.current > 0) update(lastOffset.current);
  }, [root, inBar, update]);
  return { ...reveal, inBar, onOffset, root, scrolled, setFits };
}

export type PageTitleState = ReturnType<typeof usePageTitle>;

/**
 * H55: the title of a page, the first line of what scrolls and inside the same column as the rows,
 * so both start on one line at every window size. Nothing while `PageBarTitle` has it in the bar.
 */
export function PageTitle({
  page,
  title,
  field,
  kind = "page",
  color = colors.label,
}: {
  /** None on a page whose bar never takes the title over. */
  page?: PageTitleState;
  title?: string;
  /** An editable title in the place of `title`. */
  field?: ReactNode;
  kind?: keyof typeof TITLE_KIND;
  color?: ColorValue;
}) {
  const fade = useLargeTitleFade(page?.progress ?? null);
  if (field)
    return (
      <Animated.View ref={page?.ref} style={fade}>
        {field}
      </Animated.View>
    );
  if (!title || page?.inBar) return null;
  const { ramp, style } = TITLE_KIND[kind];
  return (
    <Animated.Text
      ref={page?.ref}
      accessibilityElementsHidden={page?.covered}
      accessibilityRole="header"
      dynamicTypeRamp={ramp}
      importantForAccessibility={page?.covered ? "no-hide-descendants" : "auto"}
      selectable={kind === "name" || !page}
      style={[style, { color }, fade]}
      testID="page-title"
    >
      {title}
    </Animated.Text>
  );
}

/**
 * What the bar shows of a page's title: all of it on a `root` page where it fits, else the small one
 * once the page's own has gone under it. Render it after the page.
 */
export function PageBarTitle({
  page,
  title,
  searching = false,
  ...props
}: { page: PageTitleState /** The search field has the row. */; searching?: boolean } & Omit<
  ComponentProps<typeof ScrollBarTitle>,
  "announced" | "progress" | "bandProgress" | "scrollY"
>) {
  const { besideBarItems, column, end } = props;
  const { inBar, scrollY } = page;
  const scrolledEdge = useDerivedValue(() => scrolledEdgeProgress(scrollY.value));
  return (
    <>
      {page.scrolled ? (
        <ScrollBarTitle
          {...props}
          end={column ? end + space.sm : end}
          title={inBar || searching ? undefined : title}
          announced={page.covered}
          progress={inBar ? scrolledEdge : page.progress}
          bandProgress={scrolledEdge}
          scrollY={scrollY}
        />
      ) : null}
      {page.root && column && title ? (
        <RootTitle
          page={page}
          title={title}
          column={column}
          end={end}
          besideBarItems={besideBarItems}
          hidden={searching}
        />
      ) : null}
    </>
  );
}

/** Wider than any title, so the measured one never wraps. */
const UNBOUNDED = 10_000;

/** H55: the title in the row of the buttons, and the measure that decides whether it stands there. */
function RootTitle({
  page: { inBar, setFits },
  title,
  column,
  end,
  besideBarItems,
  hidden,
}: {
  page: PageTitleState;
  title: string;
  column: ReadingColumn;
  end: number;
  besideBarItems?: boolean;
  hidden: boolean;
}) {
  const top = useBarTitleTop({ besideBarItems });
  const windowControls = useWindowControlsRoom();
  const { fontScale } = useWindowDimensions();
  const row = useRef<View>(null);
  const natural = useRef<Text>(null);
  const { lead } = column;
  const gutter = column.content.paddingHorizontal;
  const measure = useCallback(() => {
    row.current?.measure((_x, _y, pageWidth) => {
      natural.current?.measure((_left, _top, width, height) => {
        // A page in a tab that is not on screen has no size.
        if (!pageWidth || !width) return;
        setFits((current) =>
          titleFitsBar({
            title: { width, height },
            pageWidth,
            lead,
            gutter,
            end,
            windowControls,
            inBar: current,
          }),
        );
      });
    });
  }, [end, gutter, lead, setFits, windowControls]);
  // Before the first paint, so the title is never seen moving to its place.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the title and the text size change what is measured.
  useLayoutEffect(measure, [measure, title, fontScale]);
  const text = { ...SCREEN_TITLE, color: colors.label };
  return (
    <View
      ref={row}
      collapsable={false}
      onLayout={measure}
      pointerEvents="none"
      style={{
        height: BAR_ROW_HEIGHT,
        justifyContent: "center",
        left: 0,
        position: "absolute",
        right: 0,
        top,
        zIndex: zIndex.bandContent,
      }}
    >
      {inBar && !hidden ? (
        <View style={column.content}>
          <Text
            accessibilityRole="header"
            dynamicTypeRamp="title1"
            style={text}
            testID="page-title"
          >
            {title}
          </Text>
        </View>
      ) : null}
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{
          alignItems: "flex-start",
          flexDirection: "row",
          left: 0,
          opacity: 0,
          position: "absolute",
          top: 0,
          width: UNBOUNDED,
        }}
      >
        <Text
          ref={natural}
          dynamicTypeRamp="title1"
          onLayout={measure}
          style={text}
          testID="title-measure"
        >
          {title}
        </Text>
      </View>
    </View>
  );
}
