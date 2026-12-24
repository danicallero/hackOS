import { StatusBar } from "expo-status-bar";
import { type ReactElement, type ReactNode, useState } from "react";
import { type RefreshControlProps, Text, View } from "react-native";
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActivityBackdrop } from "@/components/activity-hero";
import { DriftingSymbol } from "@/components/drifting-symbol";
import { BACKDROP_INK, InkContext } from "@/components/form-ink";
import { useBackMenuTitle } from "@/components/navigation";
import { hasNativeScrollEdge, ScrollEdge } from "@/components/scroll-edge";
import { SideBleed } from "@/components/side-bleed";
import type { SymbolViewProps } from "@/components/symbol";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { useRouterTabBarScrollBottomInset } from "@/lib/router-tabs-inset";
import { colors, space, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

const BAR_HEIGHT = 44;

/** H51, H59 */
export function WashPage({
  wash,
  symbol,
  title,
  lead,
  refreshControl,
  scrollEnabled,
  children,
}: {
  wash: string;
  symbol: SymbolViewProps["name"];
  title: string;
  lead?: string;
  refreshControl?: ReactElement<RefreshControlProps>;
  scrollEnabled?: boolean;
  children: ReactNode;
}) {
  useBackMenuTitle(title);
  const readable = useParticipantLayout("form", true);
  const bottomInset = useRouterTabBarScrollBottomInset();
  const insets = useSafeAreaInsets();
  const band = insets.top + BAR_HEIGHT;
  // The band shows only once the page runs under Back: at rest the wash reads as one surface.
  const scrolled = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => {
    scrolled.value = interpolate(event.contentOffset.y, [0, space.xl], [0, 1], "clamp");
  });
  // iOS 26 draws its own edge under the bar, a solid band unless told otherwise.
  const nativeEdge = hasNativeScrollEdge();
  const [underBar, setUnderBar] = useState(false);
  useAnimatedReaction(
    () => scrolled.value > 0,
    (under, previous) => {
      if (under !== previous) runOnJS(setUnderBar)(under);
    },
  );
  return (
    <View style={{ backgroundColor: colors.background, flex: 1 }}>
      <StatusBar style="light" />
      <SideBleed>
        <ActivityBackdrop dark type={wash} vivid />
      </SideBleed>
      <InkContext.Provider value={BACKDROP_INK}>
        <ScrollEdge enabled={nativeEdge} active={underBar}>
          <Animated.ScrollView
            contentInsetAdjustmentBehavior="never"
            onScroll={onScroll}
            scrollEventThrottle={16}
            refreshControl={refreshControl}
            scrollEnabled={scrollEnabled}
            contentContainerStyle={{
              ...readable.content,
              gap: space.xxl,
              paddingTop: band + space.sm,
              paddingBottom: Math.max(space.xl, bottomInset + space.lg),
            }}
          >
            <DriftingSymbol name={symbol} top={insets.top + space.sm} />
            <Text
              accessibilityRole="header"
              selectable
              dynamicTypeRamp="largeTitle"
              style={{ ...type.largeTitle, color: colors.onBackdrop, fontWeight: "700" }}
            >
              {title}
            </Text>
            {lead ? (
              <Text selectable style={{ ...type.callout, color: BACKDROP_INK.secondaryLabel }}>
                {lead}
              </Text>
            ) : null}
            {children}
          </Animated.ScrollView>
        </ScrollEdge>
      </InkContext.Provider>
      {nativeEdge ? null : (
        <TopEdgeBlur
          dark
          height={band + space.lg}
          progress={scrolled}
          backdrop={<ActivityBackdrop dark type={wash} vivid />}
        />
      )}
    </View>
  );
}
