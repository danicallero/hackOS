import { type ReactNode, type Ref, useCallback, useRef, useState } from "react";
import {
  type ScrollView,
  type ScrollViewProps,
  Text,
  useWindowDimensions,
  View,
  type ViewProps,
} from "react-native";
import {
  type SharedValue,
  useAnimatedRef,
  useScrollOffset,
  useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ImageHero, useImageHeroForeground } from "@/components/ambient-hero";
import { dockClearance, FloatingDock } from "@/components/floating-dock";
import { InkContext, PAGE_INK } from "@/components/form-ink";
import { KeyboardScrollView } from "@/components/keyboard-scroll-view";
import { ACTION_HEIGHT } from "@/components/native-ui";
import { PersonHeroAvatar } from "@/components/person-hero-avatar";
import { hasNativeScrollEdge, ScrollEdge } from "@/components/scroll-edge";
import { SideBleed } from "@/components/side-bleed";
import { SkeletonProfileHeader } from "@/components/skeleton";
import { useColorScheme } from "@/components/useColorScheme";
import { mascotBackgroundRgb } from "@/lib/mascot-avatar";
import { useRouterTabBarScrollBottomInset } from "@/lib/router-tabs-inset";
import { SELECTABLE_WHEN_CUT } from "@/lib/selectable-text";
import { isPadIdiom } from "@/lib/tabs";
import { useSideInsets } from "@/lib/vertical-bar-edge";
import { colors, space, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";
import { profileHeroMargins, SCAN_DETAIL_TOP_GAP } from "@/theme/layout-scan-pane";
import { zIndex } from "@/theme/tokens";

const CONTENT_PADDING = space.lg;
const ANDROID_HEADER_CLEARANCE = 68;

/** Keeps the hero from re-measuring between the loading and the loaded page. */
const measured = { header: 0, viewport: 0 };

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === "function") ref(value);
  else if (ref) ref.current = value;
}

export interface PersonIdentity {
  name: string;
  email?: string | null;
  role?: string | null;
  photoUrl?: string | null;
}

/** H22, H55: the loading and the loaded person are this one page, so opening one never changes its ground. */
export function PersonHeroPage({
  userId,
  identity,
  embedded = false,
  topInset = 0,
  overscroll,
  notices,
  headerAccessory,
  children,
  scrollRef,
  viewportRef,
  viewportProps,
  wholeName = false,
  dock,
  ...scrollProps
}: {
  userId: number;
  /** Null while nothing is known about the person: the header is a placeholder. */
  identity: PersonIdentity | null;
  embedded?: boolean;
  topInset?: number;
  overscroll?: SharedValue<number>;
  notices?: ReactNode;
  headerAccessory?: ReactNode;
  children: ReactNode;
  scrollRef?: Ref<ScrollView>;
  viewportRef?: Ref<View>;
  viewportProps?: Pick<ViewProps, "accessibilityElementsHidden" | "importantForAccessibility">;
  wholeName?: boolean;
  /** Actions that stay in reach at the bottom while the page scrolls. */
  dock?: ReactNode;
} & Pick<
  ScrollViewProps,
  | "onScroll"
  | "onScrollBeginDrag"
  | "onScrollEndDrag"
  | "onMomentumScrollBegin"
  | "onMomentumScrollEnd"
  | "scrollEventThrottle"
  | "scrollToOverflowEnabled"
  | "refreshControl"
>) {
  const dark = useColorScheme() === "dark";
  const insets = useSafeAreaInsets();
  const side = useSideInsets();
  const { content: column } = useParticipantLayout("detail");
  const tabBarBottomInset = useRouterTabBarScrollBottomInset();
  const [viewportWidth, setViewportWidth] = useState(measured.viewport);
  const [viewportHeight, setViewportHeight] = useState<number | null>(null);
  const window = useWindowDimensions();
  const [dockHeight, setDockHeight] = useState(ACTION_HEIGHT);
  const [headerWidth, setHeaderWidth] = useState(measured.header);
  const [headerTop, setHeaderTop] = useState(0);
  const [drained, setDrained] = useState(false);
  const page = useRef<View>(null);
  const setPage = useCallback(
    (view: View | null) => {
      page.current = view;
      assignRef(viewportRef, view);
    },
    [viewportRef],
  );
  const animatedScroll = useAnimatedRef<ScrollView>();
  const setScroll = useCallback(
    (view: ScrollView | null) => {
      assignRef(animatedScroll, view);
      assignRef(scrollRef, view);
    },
    [animatedScroll, scrollRef],
  );
  // Under a native bar the page rests at an offset that only its first scroll event tells.
  const restingScroll = useSharedValue(embedded || process.env.EXPO_OS !== "ios" ? 0 : Number.NaN);
  const scroll = useScrollOffset(animatedScroll, restingScroll);
  // H44, H48: the photo's colors, or the assigned mascot's color without one.
  const noPhotoTint = mascotBackgroundRgb(userId);
  const headerColor = useImageHeroForeground(identity?.photoUrl, dark, noPhotoTint) ?? colors.label;
  const avatarSize = isPadIdiom() ? 144 : 112;
  const contentSideInsets = embedded ? { left: 0, right: 0 } : side;
  const contentRightBleed = embedded ? side.right + 48 : 0;
  const paddingTop = embedded
    ? topInset + SCAN_DETAIL_TOP_GAP
    : process.env.EXPO_OS === "ios"
      ? 0
      : insets.top + ANDROID_HEADER_CLEARANCE;
  const hero = (
    <ImageHero
      uri={identity?.photoUrl}
      dark={dark}
      fallback={noPhotoTint}
      overscroll={overscroll}
      transition={0}
      testID={embedded ? "person-operations-pane-hero" : "person-hero"}
    />
  );

  return (
    <View
      ref={setPage}
      testID="person-operations-backdrop"
      {...viewportProps}
      onLayout={(event) => {
        measured.viewport = event.nativeEvent.layout.width;
        setViewportWidth(measured.viewport);
        setViewportHeight(event.nativeEvent.layout.height);
      }}
      style={{ backgroundColor: "transparent", flex: 1 }}
    >
      <SideBleed
        edge={embedded ? "right" : "both"}
        reach={embedded ? "column" : "window"}
        testID="person-operations-side-bleed"
      >
        <View
          testID="person-operations-neutral-backdrop"
          pointerEvents="none"
          style={{ backgroundColor: colors.background, flex: 1 }}
        />
      </SideBleed>
      {/* The bar's blur would cover the photo on its way into the camera. */}
      <ScrollEdge enabled={!embedded && hasNativeScrollEdge()} active={drained}>
        <KeyboardScrollView
          testID="person-operations-scroll"
          alwaysBounceVertical
          ref={setScroll}
          {...scrollProps}
          contentInsetAdjustmentBehavior={embedded ? "never" : "automatic"}
          contentContainerStyle={{
            alignSelf: embedded ? "stretch" : column.alignSelf,
            gap: space.xxl,
            maxWidth: embedded ? undefined : column.maxWidth,
            paddingBottom: dock
              ? dockClearance(dockHeight) + space.lg
              : Math.max(40, tabBarBottomInset + 16),
            paddingLeft: CONTENT_PADDING + contentSideInsets.left,
            paddingRight:
              CONTENT_PADDING + (embedded ? contentRightBleed : contentSideInsets.right),
            width: column.width,
            paddingTop,
          }}
          style={{
            backgroundColor: "transparent",
            flex: 1,
            marginRight: embedded ? -contentRightBleed : undefined,
          }}
        >
          {embedded ? (
            <View
              pointerEvents="none"
              style={{
                height: 0,
                left: -CONTENT_PADDING,
                position: "absolute",
                right: -(CONTENT_PADDING + contentRightBleed),
                top: 0,
              }}
            >
              {hero}
            </View>
          ) : null}
          {notices}
          <View
            onLayout={(event) => {
              measured.header = event.nativeEvent.layout.width;
              setHeaderTop(event.nativeEvent.layout.y);
              setHeaderWidth(measured.header);
            }}
            style={{ gap: 2, zIndex: zIndex.raised }}
          >
            {embedded ? null : (
              <View
                pointerEvents="none"
                style={{
                  height: 0,
                  ...profileHeroMargins(viewportWidth, headerWidth, CONTENT_PADDING, false, side),
                }}
              >
                {hero}
              </View>
            )}
            {identity ? (
              <View style={{ alignItems: "center", gap: space.md }}>
                <PersonHeroAvatar
                  userId={userId}
                  name={identity.name}
                  uri={identity.photoUrl ?? null}
                  size={avatarSize}
                  page={page}
                  scroll={scroll}
                  startsAtTop={embedded}
                  inSheet={
                    process.env.EXPO_OS === "ios" &&
                    !embedded &&
                    viewportHeight !== null &&
                    viewportHeight < window.height - 1
                  }
                  placement={`${headerTop},${headerWidth},${viewportWidth}`}
                  onDrained={setDrained}
                />
                <View style={{ alignItems: "center", gap: 4, paddingHorizontal: 8 }}>
                  <Text
                    selectable={wholeName || SELECTABLE_WHEN_CUT}
                    accessibilityRole="header"
                    numberOfLines={wholeName ? undefined : 2}
                    dynamicTypeRamp="title1"
                    style={{
                      ...type.title,
                      color: headerColor,
                      fontWeight: "700",
                      textAlign: "center",
                    }}
                  >
                    {identity.name}
                  </Text>
                  {identity.email ? (
                    <Text
                      selectable={SELECTABLE_WHEN_CUT}
                      numberOfLines={1}
                      style={{ ...type.callout, color: headerColor, textAlign: "center" }}
                    >
                      {identity.email}
                    </Text>
                  ) : null}
                  {identity.role ? (
                    <Text
                      selectable
                      style={{ ...type.subhead, color: headerColor, textAlign: "center" }}
                    >
                      {identity.role}
                    </Text>
                  ) : null}
                </View>
              </View>
            ) : (
              <SkeletonProfileHeader size={avatarSize} />
            )}
            {headerAccessory}
          </View>
          <InkContext.Provider
            value={{ ...PAGE_INK, card: colors.glassCard, secondaryLabel: colors.label }}
          >
            {children}
          </InkContext.Provider>
        </KeyboardScrollView>
      </ScrollEdge>
      {dock ? (
        <FloatingDock
          height={dockHeight}
          onHeight={setDockHeight}
          style={{
            left: 0,
            paddingBottom: Math.max(space.lg, tabBarBottomInset),
            paddingLeft: CONTENT_PADDING + contentSideInsets.left,
            paddingRight: CONTENT_PADDING + contentSideInsets.right,
            right: 0,
          }}
        >
          {dock}
        </FloatingDock>
      ) : null}
    </View>
  );
}
