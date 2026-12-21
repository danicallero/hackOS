import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActivityBackdrop, ActivityHero } from "@/components/activity-hero";
import { ImageHero, useImageHeroForeground } from "@/components/ambient-hero";
import { PersonAvatar } from "@/components/person-avatar";
import { SideBleed } from "@/components/side-bleed";
import { SkeletonGroup, SkeletonProfileHeader, SkeletonSection } from "@/components/skeleton";
import { useColorScheme } from "@/components/useColorScheme";
import { mascotBackgroundRgb } from "@/lib/mascot-avatar";
import { personSeed } from "@/lib/profile-seed";
import { useRouterTabBarScrollBottomInset } from "@/lib/router-tabs-inset";
import { isPadIdiom } from "@/lib/tabs";
import { useSideInsets } from "@/lib/vertical-bar-edge";
import { colors, type } from "@/theme";
import { profileHeroMargins, SCAN_DETAIL_TOP_GAP } from "@/theme/layout-scan-pane";
import { useOperatorListColumn } from "@/theme/layout-screens";
import { zIndex } from "@/theme/tokens";

export const PROFILE_CONTENT_PADDING = 16;
const ANDROID_HEADER_CLEARANCE = 68;

/** Last measured widths: the shell and the loaded profile start from them, so the hero never re-measures. */
export const profileWidths = { header: 0, viewport: 0 };

/**
 * H22, H55: the scanner profile's first frame — hero, avatar, name and email from what the list
 * already knew, with skeleton sections below. It is light enough to be the first render of the
 * route, so the push transition starts immediately; the full screen replaces it in the same frame.
 */
export function PersonProfileShell({
  userId,
  embedded = false,
  topInset = 0,
}: {
  userId: number;
  embedded?: boolean;
  topInset?: number;
}) {
  const dark = useColorScheme() === "dark";
  const insets = useSafeAreaInsets();
  const side = useSideInsets();
  const listColumn = useOperatorListColumn();
  const tabBarBottomInset = useRouterTabBarScrollBottomInset();
  const [viewportWidth, setViewportWidth] = useState(profileWidths.viewport);
  const [headerWidth, setHeaderWidth] = useState(profileWidths.header);
  const seed = personSeed(userId);
  const noPhotoTint = mascotBackgroundRgb(userId);
  const nameColor = useImageHeroForeground(seed?.photoUrl, dark, noPhotoTint);
  const avatarSize = isPadIdiom() ? 144 : 112;
  const contentSideInsets = embedded ? { left: 0, right: 0 } : side;
  const contentRightBleed = embedded ? side.right + 48 : 0;
  const paddingTop = embedded
    ? topInset + SCAN_DETAIL_TOP_GAP
    : process.env.EXPO_OS === "ios"
      ? 0
      : insets.top + ANDROID_HEADER_CLEARANCE;
  return (
    <View
      onLayout={(event) => {
        profileWidths.viewport = event.nativeEvent.layout.width;
        setViewportWidth(profileWidths.viewport);
      }}
      style={{ backgroundColor: "transparent", flex: 1 }}
    >
      <SideBleed edge={embedded ? "right" : "both"} reach={embedded ? "column" : "window"}>
        <ActivityBackdrop dark={dark} type="activity" vivid />
      </SideBleed>
      <ScrollView
        contentInsetAdjustmentBehavior={embedded ? "never" : "automatic"}
        contentContainerStyle={{
          alignSelf: embedded ? "stretch" : listColumn.alignSelf,
          gap: 22,
          maxWidth: embedded ? undefined : listColumn.maxWidth,
          paddingBottom: Math.max(40, tabBarBottomInset + 16),
          paddingLeft: PROFILE_CONTENT_PADDING + contentSideInsets.left,
          paddingRight:
            PROFILE_CONTENT_PADDING + (embedded ? contentRightBleed : contentSideInsets.right),
          width: listColumn.width,
          paddingTop,
        }}
        style={{
          backgroundColor: "transparent",
          flex: 1,
          marginRight: embedded ? -contentRightBleed : undefined,
        }}
      >
        <ActivityHero dark={dark} type="activity" showSymbol={false} />
        {embedded ? (
          <View
            pointerEvents="none"
            style={{
              height: 0,
              left: -PROFILE_CONTENT_PADDING,
              position: "absolute",
              right: -(PROFILE_CONTENT_PADDING + contentRightBleed),
              top: 0,
            }}
          >
            <ImageHero
              uri={seed?.photoUrl}
              dark={dark}
              fallback={noPhotoTint}
              transition={0}
              testID="person-hero"
            />
          </View>
        ) : null}
        <View
          onLayout={(event) => {
            profileWidths.header = event.nativeEvent.layout.width;
            setHeaderWidth(profileWidths.header);
          }}
          style={{ gap: 2, zIndex: zIndex.raised }}
        >
          {!embedded ? (
            <View
              pointerEvents="none"
              style={{
                height: 0,
                ...profileHeroMargins(
                  viewportWidth,
                  headerWidth,
                  PROFILE_CONTENT_PADDING,
                  false,
                  side,
                ),
              }}
            >
              <ImageHero
                uri={seed?.photoUrl}
                dark={dark}
                fallback={noPhotoTint}
                transition={0}
                testID="person-hero"
              />
            </View>
          ) : null}
          <View style={{ alignItems: "center", gap: 14 }}>
            {seed ? (
              <PersonAvatar
                userId={userId}
                name={seed.displayName}
                uri={seed.photoUrl}
                size={avatarSize}
              />
            ) : (
              <SkeletonProfileHeader size={avatarSize} />
            )}
            {seed ? (
              <View style={{ alignItems: "center", gap: 4, paddingHorizontal: 8 }}>
                <Text
                  accessibilityRole="header"
                  numberOfLines={2}
                  style={{
                    ...type.title,
                    color: nameColor ?? colors.label,
                    fontWeight: "700",
                    textAlign: "center",
                  }}
                >
                  {seed.displayName}
                </Text>
                {seed.email ? (
                  <Text
                    numberOfLines={1}
                    style={{
                      ...type.callout,
                      color: seed.photoUrl ? colors.label : colors.secondaryLabel,
                      textAlign: "center",
                    }}
                  >
                    {seed.email}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>
        </View>
        <SkeletonGroup>
          <SkeletonSection rows={3} />
          <SkeletonSection title />
        </SkeletonGroup>
      </ScrollView>
    </View>
  );
}
