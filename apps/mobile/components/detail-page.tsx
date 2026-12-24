import { type Href, useNavigation, useRouter } from "expo-router";
import {
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import {
  type ColorValue,
  type LayoutChangeEvent,
  type ScrollViewProps,
  type StyleProp,
  type Text,
  View,
  type ViewStyle,
} from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppRefreshControl } from "@/components/app-refresh-control";
import { FloatingBackButton } from "@/components/floating-back-button";
import {
  ScrollBarTitle,
  useBarCentreY,
  useLargeTitleFade,
  useNameReveal,
} from "@/components/floating-title";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { EntryBackToolbar } from "@/components/header-back-button";
import {
  safeBack,
  transparentDetailHeaderOptions,
  useBackMenuTitle,
} from "@/components/navigation";
import { hasNativeScrollEdge, ScrollEdge } from "@/components/scroll-edge";
import { SideBleed } from "@/components/side-bleed";
import { SkeletonGroup, SkeletonProfileHeader, SkeletonSection } from "@/components/skeleton";
import { useRouterTabBarBottomInset } from "@/lib/router-tabs-inset";
import { useSideInsets } from "@/lib/vertical-bar-edge";
import { colors, space, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

/** From the top safe area to the first line, clear of the bar's 44 pt row. */
const TOP_GAP = 56;
export const DETAIL_ART = 96;

const HeadingContext = createContext<{
  nameRef: RefObject<(Text & View) | null>;
  nameFade: ReturnType<typeof useLargeTitleFade> | null;
} | null>(null);

/**
 * The page draws its own back circle where no transparent native bar can: Android, and iOS
 * without glass on a cold link, whose stack has nothing below it.
 */
function useFloatingBack() {
  const router = useRouter();
  return (
    process.env.EXPO_OS === "android" || (!isRealLiquidGlassAvailable() && !router.canGoBack())
  );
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

/** What a host that shows the page beside a list decides for it. The host owns the bar. */
export interface DetailPane {
  top: number;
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
  barHero = hero,
  barEnd = space.lg,
  barAccessory,
  padded = false,
  pane,
  columnStyle,
  onRefresh,
  onScrollOffset,
  scrollProps,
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
  barHero?: ReactNode;
  /** Trailing room for the bar's own buttons. */
  barEnd?: number;
  barAccessory?: (shown: boolean) => ReactNode;
  /** The route already pads this page clear of the side column. */
  padded?: boolean;
  pane?: DetailPane;
  columnStyle?: StyleProp<ViewStyle>;
  onRefresh?: () => Promise<unknown>;
  onScrollOffset?: (offset: number) => void;
  scrollProps?: Pick<
    ScrollViewProps,
    "automaticallyAdjustKeyboardInsets" | "keyboardDismissMode" | "keyboardShouldPersistTaps"
  >;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const side = useSideInsets();
  const bottom = useRouterTabBarBottomInset();
  const readable = useParticipantLayout("detail");
  const floatingBack = useFloatingBack();
  const nativeEdge = !pane && !floatingBack && hasNativeScrollEdge();
  const [refreshing, setRefreshing] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { progress, scrollY, ref: nameRef, update, shown } = useNameReveal(useBarCentreY());
  const nameFade = useLargeTitleFade(progress);
  const heading = useMemo(
    () => ({ nameRef, nameFade: pane ? null : nameFade }),
    [nameRef, nameFade, pane],
  );
  const wash = backdrop ? (
    <SideBleed edge={pane ? "right" : "both"} reach={pane ? "column" : "window"}>
      {backdrop}
    </SideBleed>
  ) : null;
  return (
    <>
      {wash}
      <ScrollEdge enabled={nativeEdge} active={scrolled}>
        <Animated.ScrollView
          testID={testID}
          {...scrollProps}
          onScroll={(event) => {
            const offset = event.nativeEvent.contentOffset.y;
            onScrollOffset?.(offset);
            if (pane) return;
            setScrolled(offset > 8);
            update(offset);
          }}
          scrollEventThrottle={16}
          contentInsetAdjustmentBehavior="never"
          refreshControl={
            onRefresh ? (
              <AppRefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  setRefreshing(true);
                  void onRefresh().finally(() => setRefreshing(false));
                }}
              />
            ) : undefined
          }
          contentContainerStyle={{
            flexGrow: 1,
            paddingBottom: Math.max(40, bottom + space.xxl),
            paddingLeft: pane ? 0 : side.left,
            paddingRight: pane ? pane.paddingRight : side.right,
            paddingTop: pane ? pane.top : insets.top + TOP_GAP,
          }}
          // H55: a scroll view clips the hero it draws, so on a padded route it takes the column back.
          style={{
            flex: 1,
            marginLeft: padded && !pane ? -side.left : 0,
            marginRight: pane ? -pane.bleedRight : padded ? -side.right : 0,
          }}
        >
          {hero}
          <HeadingContext.Provider value={heading}>
            <View
              testID={testID ? `${testID}-content` : undefined}
              style={[{ flexGrow: 1, gap: space.xxl }, columnStyle ?? readable.content]}
            >
              {children}
            </View>
          </HeadingContext.Provider>
        </Animated.ScrollView>
      </ScrollEdge>
      {scrolled && title ? (
        <ScrollBarTitle
          nativeEdge={nativeEdge}
          floatingBack={floatingBack}
          progress={progress}
          title={title}
          subtitle={subtitle}
          end={barEnd}
          padded={padded}
          scrollY={scrollY}
          backdrop={backdrop}
          hero={barHero}
        />
      ) : null}
      {scrolled ? barAccessory?.(shown) : null}
    </>
  );
}

/** The large title with what stands over it (a logo and its actions, a kicker) and under it. */
export function DetailHeading({
  art,
  actions,
  kicker,
  title,
  field,
  color = colors.label,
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
  const heading = useContext(HeadingContext);
  if (!heading) throw new Error("DetailHeading must be inside DetailPage");
  const { nameRef, nameFade } = heading;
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
        {field ? (
          <Animated.View ref={nameRef} style={nameFade}>
            {field}
          </Animated.View>
        ) : title ? (
          <Animated.Text
            accessibilityRole="header"
            selectable
            ref={nameRef}
            dynamicTypeRamp="title1"
            style={[type.title, { color }, nameFade]}
          >
            {title}
          </Animated.Text>
        ) : null}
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
