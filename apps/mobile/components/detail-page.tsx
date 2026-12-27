import { type Href, useNavigation, useRouter } from "expo-router";
import { createContext, type ReactNode, useContext, useLayoutEffect } from "react";
import { type ColorValue, type LayoutChangeEvent, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePullRefresh } from "@/components/app-refresh-control";
import { BarColumn, usePageBarInset } from "@/components/bar-column";
import { FloatingBackButton, useOpenedWithNothingBelow } from "@/components/floating-back-button";
import { InkContext, useWashInk } from "@/components/form-ink";
import { GlassBackdrop, GlassBackdropContent } from "@/components/glass-backdrop";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { EntryBackToolbar } from "@/components/header-back-button";
import { KeyboardScrollView } from "@/components/keyboard-scroll-view";
import {
  safeBack,
  transparentDetailHeaderOptions,
  useBackMenuTitle,
} from "@/components/navigation";
import {
  PAGE_TOP_GAP,
  PageBarTitle,
  PageTitle,
  type PageTitleState,
  usePageTitle,
} from "@/components/page-title";
import { hasNativeScrollEdge, ScrollEdge } from "@/components/scroll-edge";
import { SideBleed } from "@/components/side-bleed";
import { SkeletonGroup, SkeletonProfileHeader, SkeletonSection } from "@/components/skeleton";
import { useRouterTabBarBottomInset } from "@/lib/router-tabs-inset";
import { useSideInsets } from "@/lib/vertical-bar-edge";
import { space } from "@/theme";
import { type ReadingColumn, useReadingColumn } from "@/theme/layout-participant";

export const DETAIL_ART = 96;

const HeadingContext = createContext<PageTitleState | null>(null);

/**
 * The page draws its own back circle where no transparent native bar can: Android, and iOS
 * without glass on a cold link, whose stack has nothing below it.
 */
function useFloatingBack() {
  const nothingBelow = useOpenedWithNothingBelow();
  return process.env.EXPO_OS === "android" || (!isRealLiquidGlassAvailable() && nothingBelow);
}

/** H55: the bar of a detail route. It stays mounted while the page loads, fails and loads again. */
export function DetailBar({ fallback, title }: { fallback: Href; title?: string }) {
  const router = useRouter();
  const navigation = useNavigation();
  const floating = useFloatingBack();
  useLayoutEffect(() => {
    navigation.setOptions(
      floating
        ? { ...transparentDetailHeaderOptions, headerShown: false }
        : transparentDetailHeaderOptions,
    );
  }, [navigation, floating]);
  useBackMenuTitle(title);
  return floating ? (
    <FloatingBackButton onPress={() => safeBack(router, fallback)} />
  ) : (
    <EntryBackToolbar fallback={fallback} />
  );
}

/** What a host that shows the page beside a list decides for it. The host owns the bar's buttons. */
export interface DetailPane {
  top: number;
  /** What the title and the content stand in, when it is not the reading column. */
  column?: ReadingColumn;
  /** Trailing room that keeps the content clear of the side column. */
  paddingRight: number;
  /** How far the scroll view itself runs under that column. */
  bleedRight: number;
}

/**
 * H16, H44, H45, H48, H55: the one page of a company, a challenge, a project and an activity. Their wash, the
 * large title and the bar title that takes over from it are only drawn here.
 */
export function DetailPage({
  testID,
  title,
  subtitle,
  backdrop,
  hero,
  barBackdrop = backdrop,
  barHero = hero,
  barEnd = space.lg,
  barAccessory,
  padded = false,
  pane,
  onRefresh,
  onScrollOffset,
  form = false,
  children,
}: {
  testID?: string;
  /** What the bar says once the large title has gone under it. */
  title?: string;
  subtitle?: string;
  /** The wash that stays still behind the page. */
  backdrop: ReactNode;
  /** The wash that scrolls with the content. */
  hero: ReactNode;
  /** The washes as the bar title's band paints them, for a page that draws its own elsewhere. */
  barBackdrop?: ReactNode;
  barHero?: ReactNode;
  /** Trailing room for the bar's own buttons. */
  barEnd?: number;
  barAccessory?: (shown: boolean) => ReactNode;
  /** The route already pads this page clear of the side column. */
  padded?: boolean;
  pane?: DetailPane;
  onRefresh?: () => Promise<unknown>;
  onScrollOffset?: (offset: number) => void;
  /** The page has fields: the keyboard never covers the one being written. */
  form?: boolean;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const side = useSideInsets();
  const bottom = useRouterTabBarBottomInset();
  const readable = useReadingColumn();
  const column = pane?.column ?? readable;
  const paneEnd = pane ? pane.paddingRight - pane.bleedRight : -column.content.paddingHorizontal;
  const floatingBack = useFloatingBack() && !pane;
  const nativeEdge = !pane && !floatingBack && hasNativeScrollEdge();
  const barInset = usePageBarInset(!pane);
  const refreshControl = usePullRefresh(() => onRefresh?.());
  const page = usePageTitle({ floatingBack });
  const ink = useWashInk();
  const Scroll = form ? KeyboardScrollView : Animated.ScrollView;
  const wash = backdrop ? (
    <SideBleed edge={pane ? "right" : "both"} reach={pane ? "column" : "window"}>
      {backdrop}
    </SideBleed>
  ) : null;
  return (
    <GlassBackdrop>
      <GlassBackdropContent>
        {wash}
        {/* The system's edge is of one colour, which draws a stripe over a wash; the bar title's band has the wash. */}
        <ScrollEdge enabled={nativeEdge} active={false}>
          <Scroll
            testID={testID}
            onScroll={(event) => {
              const offset = event.nativeEvent.contentOffset.y;
              onScrollOffset?.(offset);
              page.onOffset(offset);
            }}
            scrollEventThrottle={16}
            contentInsetAdjustmentBehavior="never"
            refreshControl={onRefresh ? refreshControl : undefined}
            contentContainerStyle={{
              flexGrow: 1,
              paddingBottom: Math.max(40, bottom + space.xxl),
              paddingLeft: pane ? 0 : side.left,
              paddingRight: pane ? pane.paddingRight : side.right,
              paddingTop: pane ? pane.top : insets.top + PAGE_TOP_GAP,
            }}
            // H55: a scroll view clips the hero it draws, so on a padded route it takes the column back.
            style={{
              flex: 1,
              marginLeft: padded && !pane ? -side.left : 0,
              marginRight: pane ? -pane.bleedRight : padded ? -side.right : 0,
            }}
          >
            {hero}
            <HeadingContext.Provider value={page}>
              <View
                testID={testID ? `${testID}-content` : undefined}
                style={[{ flexGrow: 1, gap: space.xxl }, column.content]}
              >
                <InkContext.Provider value={ink}>{children}</InkContext.Provider>
              </View>
            </HeadingContext.Provider>
          </Scroll>
        </ScrollEdge>
      </GlassBackdropContent>
      {title ? (
        <PageBarTitle
          page={page}
          floatingBack={floatingBack}
          title={title}
          subtitle={subtitle}
          column={column}
          back={!pane}
          besideList={Boolean(pane)}
          end={barEnd + barInset + paneEnd}
          padded={padded}
          backdrop={barBackdrop}
          hero={barHero}
        />
      ) : null}
      {pane ? null : <BarColumn inset={barInset} />}
      {page.scrolled ? barAccessory?.(page.shown) : null}
    </GlassBackdrop>
  );
}

/** The large title with what stands over it (a logo and its actions, a kicker) and under it. */
export function DetailHeading({
  art,
  actions,
  kicker,
  title,
  field,
  color,
  onLayout,
  children,
}: {
  art?: ReactNode;
  actions?: ReactNode;
  kicker?: ReactNode;
  title?: string;
  /** An editable title in the place of `title`. */
  field?: ReactNode;
  color?: ColorValue;
  onLayout?: (event: LayoutChangeEvent) => void;
  children?: ReactNode;
}) {
  const page = useContext(HeadingContext);
  if (!page) throw new Error("DetailHeading must be inside DetailPage");
  return (
    <View onLayout={onLayout} style={{ gap: space.md }}>
      {art || actions ? (
        <View
          style={{
            alignItems: "flex-end",
            flexDirection: "row",
            justifyContent: "space-between",
          }}
        >
          {art ?? <View />}
          <View style={{ flexDirection: "row", gap: space.sm }}>{actions}</View>
        </View>
      ) : null}
      <View style={{ gap: space.xs }}>
        {kicker}
        <PageTitle page={page} title={title} field={field} kind="name" color={color} />
        {children}
      </View>
    </View>
  );
}

/** The page's shape while it loads. `header` stays out when a list already gave the name. */
export function DetailSkeleton({ testID, header = false }: { testID?: string; header?: boolean }) {
  return (
    <SkeletonGroup testID={testID}>
      {header ? <SkeletonProfileHeader size={DETAIL_ART} shape="tile" /> : null}
      <SkeletonSection rows={3} />
      <SkeletonSection title rows={2} />
    </SkeletonGroup>
  );
}
