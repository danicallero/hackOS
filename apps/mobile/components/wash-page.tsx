import { useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { type ReactElement, type ReactNode, useRef, useState } from "react";
import { type RefreshControlProps, Text, View } from "react-native";
import Animated, {
  FadeInDown,
  FadeOutDown,
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActivityBackdrop } from "@/components/activity-hero";
import { DriftingSymbol } from "@/components/drifting-symbol";
import { ErrorToast, type FormError } from "@/components/error-toast";
import { dockClearance, FloatingDock } from "@/components/floating-dock";
import { BACKDROP_INK, InkContext } from "@/components/form-ink";
import { KeyboardRoomView } from "@/components/keyboard-room-view";
import { ACTION_HEIGHT } from "@/components/native-ui";
import { useBackMenuTitle } from "@/components/navigation";
import { hasNativeScrollEdge, ScrollEdge } from "@/components/scroll-edge";
import { SideBleed, useScrollBleed } from "@/components/side-bleed";
import type { SymbolViewProps } from "@/components/symbol";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { nativeBarHeight } from "@/lib/native-bar-height";
import {
  useRouterTabBarBottomInset,
  useRouterTabBarScrollBottomInset,
} from "@/lib/router-tabs-inset";
import { useEndAboveKeyboard } from "@/lib/use-keyboard-open";
import { colors, motion, space, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

/** H51, H59 */
export function WashPage({
  wash,
  symbol,
  title,
  lead,
  refreshControl,
  scrollEnabled,
  dock,
  error,
  onDismissError,
  testID,
  children,
}: {
  wash: string;
  /** None over a field, which it would sit behind. */
  symbol?: SymbolViewProps["name"];
  title: string;
  lead?: string;
  refreshControl?: ReactElement<RefreshControlProps>;
  scrollEnabled?: boolean;
  /** `null` keeps the room of an action that comes and goes, so the page never moves with it. */
  dock?: ReactNode;
  error?: FormError | null;
  onDismissError?: () => void;
  testID?: string;
  children: ReactNode;
}) {
  useBackMenuTitle(title);
  // The page stays mounted under the one opened from it, which has a clock of its own color.
  const focused = useIsFocused();
  const readable = useParticipantLayout("form", true);
  const bleed = useScrollBleed();
  const bottomInset = useRouterTabBarScrollBottomInset();
  const insets = useSafeAreaInsets();
  const dockInset = Math.max(space.lg, useRouterTabBarBottomInset());
  const scroll = useRef<Animated.ScrollView>(null);
  const onLayout = useEndAboveKeyboard(scroll);
  const [dockHeight, setDockHeight] = useState(2 * space.sm + ACTION_HEIGHT);
  const band = insets.top + nativeBarHeight();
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
      {focused ? <StatusBar style="light" /> : null}
      <SideBleed>
        <ActivityBackdrop dark type={wash} vivid />
      </SideBleed>
      <InkContext.Provider value={BACKDROP_INK}>
        <KeyboardRoomView rest={dock ? dockInset - space.sm : 0} style={{ flex: 1 }}>
          {/* Absolute children ignore the keyboard padding, so the dock hangs from a view that shrinks. */}
          <View style={{ flex: 1 }}>
            <ScrollEdge enabled={nativeEdge} active={underBar}>
              <Animated.ScrollView
                ref={scroll}
                onLayout={onLayout}
                testID={testID}
                keyboardDismissMode="interactive"
                keyboardShouldPersistTaps="handled"
                contentInsetAdjustmentBehavior="never"
                onScroll={onScroll}
                scrollEventThrottle={16}
                refreshControl={refreshControl}
                scrollEnabled={scrollEnabled}
                style={bleed.scroll}
                contentContainerStyle={{
                  ...bleed.column(readable.content),
                  gap: space.xxl,
                  paddingTop: band + space.sm,
                  paddingBottom:
                    dock === undefined
                      ? Math.max(space.xl, bottomInset + space.lg)
                      : dockClearance(dockHeight),
                }}
              >
                {symbol ? <DriftingSymbol name={symbol} top={insets.top + space.sm} /> : null}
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
            {dock ? (
              <FloatingDock
                wash={wash}
                height={dockHeight}
                onHeight={setDockHeight}
                style={{
                  ...readable.content,
                  paddingBottom: space.sm,
                  paddingTop: space.sm,
                }}
              >
                <Animated.View
                  entering={FadeInDown.duration(motion.duration.slow)}
                  exiting={FadeOutDown.duration(motion.duration.fast)}
                >
                  {dock}
                </Animated.View>
              </FloatingDock>
            ) : null}
          </View>
        </KeyboardRoomView>
      </InkContext.Provider>
      {nativeEdge ? null : (
        <TopEdgeBlur
          dark
          height={band + space.lg}
          progress={scrolled}
          backdrop={<ActivityBackdrop dark type={wash} vivid />}
        />
      )}
      {error ? (
        <ErrorToast
          error={error}
          onDismiss={onDismissError ?? (() => undefined)}
          top={band + space.sm}
        />
      ) : null}
    </View>
  );
}
