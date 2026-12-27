import { useIsFocused, useNavigation } from "expo-router";
import { type ReactElement, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { Platform, type RefreshControlProps, Text, View } from "react-native";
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
import { AndroidStackBack } from "@/components/android-stack-back";
import { DriftingSymbol } from "@/components/drifting-symbol";
import { ErrorToast, type FormError } from "@/components/error-toast";
import { dockClearance, FloatingDock } from "@/components/floating-dock";
import { BACKDROP_INK, InkContext } from "@/components/form-ink";
import { DrawnHeaderActions, HeaderActions } from "@/components/header-actions";
import { KeyboardRoomView } from "@/components/keyboard-room-view";
import { ACTION_HEIGHT, HeaderSearchRow } from "@/components/native-ui";
import { useBackMenuTitle, useWashStackBack } from "@/components/navigation";
import { BarRow, PageTitle } from "@/components/page-title";
import { hasNativeScrollEdge, ScrollEdge } from "@/components/scroll-edge";
import { SearchField } from "@/components/search-field";
import { SideBleed, useScrollBleed } from "@/components/side-bleed";
import type { SymbolViewProps } from "@/components/symbol";
import { DarkPageBars } from "@/components/system-bars";
import type { PageSearch } from "@/components/titled-page";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { useLocale } from "@/lib/i18n";
import { nativeBarHeight } from "@/lib/native-bar-height";
import {
  useRouterTabBarBottomInset,
  useRouterTabBarScrollBottomInset,
} from "@/lib/router-tabs-inset";
import { headerSearchOptions } from "@/lib/use-header-search";
import { useEndAboveKeyboard } from "@/lib/use-keyboard-open";
import { colors, motion, space, type } from "@/theme";
import { isIPadAppOnMac } from "@/theme/apple-platform";
import { useParticipantLayout, useReadingColumn } from "@/theme/layout-participant";

/** H51, H59 */
export function WashPage({
  wash,
  symbol,
  title,
  lead,
  search,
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
  /** Its route hides the native bar on Android, where this page draws Back and the search itself. */
  search?: PageSearch;
  refreshControl?: ReactElement<RefreshControlProps>;
  scrollEnabled?: boolean;
  /** `null` keeps the room of an action that comes and goes, so the page never moves with it. */
  dock?: ReactNode;
  error?: FormError | null;
  onDismissError?: () => void;
  testID?: string;
  children: ReactNode;
}) {
  const { t } = useLocale();
  useBackMenuTitle(title);
  useWashStackBack();
  // H47: activating UIKit's integrated search crashes the iPad app on macOS.
  const fieldSearch = isIPadAppOnMac() ? search : undefined;
  const [fieldOpen, setFieldOpen] = useState(false);
  const toggleField = () => {
    if (fieldOpen) fieldSearch?.onChange("");
    setFieldOpen(!fieldOpen);
  };
  useNativeSearch(fieldSearch ? undefined : search);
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
  const showField = fieldSearch !== undefined && fieldOpen;
  return (
    <View style={{ backgroundColor: colors.background, flex: 1 }}>
      {focused ? <DarkPageBars /> : null}
      <SideBleed>
        <ActivityBackdrop dark type={wash} vivid />
      </SideBleed>
      <InkContext.Provider value={BACKDROP_INK}>
        <KeyboardRoomView rest={dock ? dockInset - space.sm : 0} style={{ flex: 1 }}>
          {/* Absolute children ignore the keyboard padding, so the dock hangs from a view that shrinks. */}
          <View style={{ flex: 1 }}>
            {showField ? (
              <View style={[readable.content, { paddingTop: band + space.sm }]}>
                <SearchField
                  autoFocus
                  onChange={fieldSearch.onChange}
                  placeholder={fieldSearch.placeholder}
                  value={fieldSearch.query}
                />
              </View>
            ) : null}
            <ScrollEdge enabled={nativeEdge && !showField} active={underBar}>
              <Animated.ScrollView
                ref={scroll}
                // The field of a page that searches is in its bar, not at its end.
                onLayout={search ? undefined : onLayout}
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
                  paddingTop: (showField ? 0 : band) + space.sm,
                  paddingBottom:
                    dock === undefined
                      ? Math.max(space.xl, bottomInset + space.lg)
                      : dockClearance(dockHeight),
                }}
              >
                {symbol ? <DriftingSymbol name={symbol} top={insets.top + space.sm} /> : null}
                <PageTitle title={title} color={colors.onBackdrop} />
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
      {fieldSearch ? (
        <HeaderActions
          right={[
            fieldOpen
              ? { icon: "xmark", label: t("cancel"), onPress: toggleField }
              : { icon: "magnifyingglass", label: fieldSearch.label, onPress: toggleField },
          ]}
        />
      ) : null}
      {search && Platform.OS === "android" ? <DrawnSearchBar search={search} /> : null}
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

function useNativeSearch(search: PageSearch | undefined) {
  const navigation = useNavigation();
  const placeholder = Platform.OS === "android" ? undefined : search?.placeholder;
  const onChange = useRef(search?.onChange);
  onChange.current = search?.onChange;
  useLayoutEffect(() => {
    if (placeholder === undefined) return;
    navigation.setOptions({
      headerSearchBarOptions: headerSearchOptions(placeholder, (text) => onChange.current?.(text)),
    });
  }, [navigation, placeholder]);
}

/** #1997: Material's own search has no circle, no margin and an English name. */
function DrawnSearchBar({ search }: { search: PageSearch }) {
  const { t } = useLocale();
  const navigation = useNavigation();
  const column = useReadingColumn();
  const [open, setOpen] = useState(false);
  return (
    <InkContext.Provider value={BACKDROP_INK}>
      <BarRow column={column}>
        {open ? (
          <HeaderSearchRow
            cancelLabel={t("cancel")}
            onChange={search.onChange}
            onClose={() => {
              setOpen(false);
              search.onChange("");
            }}
            placeholder={search.placeholder}
            value={search.query}
          />
        ) : (
          <>
            <View>
              <AndroidStackBack canGoBack={navigation.canGoBack()} />
            </View>
            <DrawnHeaderActions
              actions={[
                { icon: "magnifyingglass", label: search.label, onPress: () => setOpen(true) },
              ]}
            />
          </>
        )}
      </BarRow>
    </InkContext.Provider>
  );
}
