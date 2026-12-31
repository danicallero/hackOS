import { type ReactNode, type Ref, useState } from "react";
import { type ScrollView, type ScrollViewProps, Text, View, type ViewProps } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ImageHero, useImageHeroForeground } from "@/components/ambient-hero";
import { dockClearance, FloatingDock } from "@/components/floating-dock";
import { InkContext, PAGE_INK } from "@/components/form-ink";
import { KeyboardScrollView } from "@/components/keyboard-scroll-view";
import { ACTION_HEIGHT } from "@/components/native-ui";
import { PersonAvatar } from "@/components/person-avatar";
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
  const [dockHeight, setDockHeight] = useState(ACTION_HEIGHT);
  const [headerWidth, setHeaderWidth] = useState(measured.header);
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
      ref={viewportRef}
      testID="person-operations-backdrop"
      {...viewportProps}
      onLayout={(event) => {
        measured.viewport = event.nativeEvent.layout.width;
        setViewportWidth(measured.viewport);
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
      <KeyboardScrollView
        testID="person-operations-scroll"
        alwaysBounceVertical
        ref={scrollRef}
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
          paddingRight: CONTENT_PADDING + (embedded ? contentRightBleed : contentSideInsets.right),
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
              <PersonAvatar
                testID="person-avatar"
                userId={userId}
                name={identity.name}
                uri={identity.photoUrl ?? null}
                size={avatarSize}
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
