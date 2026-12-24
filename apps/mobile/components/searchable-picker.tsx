import { useNavigation, useRouter } from "expo-router";
import { HeaderHeightContext } from "expo-router/react-navigation";
import Stack from "expo-router/stack";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Keyboard, Platform, ScrollView, TextInput } from "react-native";
import { useInk } from "@/components/form-ink";
import { GlassIconButton } from "@/components/glass-icon-button";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { HeaderLeading } from "@/components/header-leading";
import { useLocale } from "@/lib/i18n";
import { searchBarTextHandlers } from "@/lib/use-header-search";
import { useTrueTopScroll } from "@/lib/use-true-top-scroll";
import { colors, radius, space, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

/** R025: one search field, never both this and the native header one. */
export function SearchField({
  placeholder,
  autoFocus,
  value,
  onChange,
}: {
  placeholder: string;
  autoFocus?: boolean;
  value?: string;
  onChange: (text: string) => void;
}) {
  return (
    <TextInput
      accessibilityLabel={placeholder}
      autoFocus={autoFocus}
      autoCapitalize="none"
      autoCorrect={false}
      clearButtonMode="while-editing"
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={colors.tertiaryLabel}
      returnKeyType="search"
      value={value}
      style={{
        ...type.body,
        backgroundColor: colors.surface,
        borderCurve: "continuous",
        borderRadius: radius.container,
        color: colors.label,
        minHeight: 44,
        paddingHorizontal: space.lg,
      }}
    />
  );
}

export type SearchExtent = { lead: number; results: number };

export const NO_EXTENT: SearchExtent = { lead: 0, results: 0 };

/** So the sheet can keep the results clear of the keyboard. */
export const SearchLead = createContext<(extent: SearchExtent) => void>(() => {});

const SEARCH_FIELD_CLEARANCE = 64;

/** Close calls `onDiscard` so a draft picker can restore; the checkmark confirms. */
export function SearchablePickerSheet({
  title,
  searchPlaceholder,
  query,
  onQuery,
  onDiscard,
  onConfirm,
  confirmDisabled = false,
  closeDisabled = false,
  hideClose = false,
  glassBackground = false,
  children,
}: {
  title: string;
  searchPlaceholder: string;
  query: string;
  onQuery: (text: string) => void;
  onDiscard?: () => void;
  /** The sheet stays open until this navigates. */
  onConfirm?: () => void;
  confirmDisabled?: boolean;
  closeDisabled?: boolean;
  /** Choices apply as tapped, so there is nothing to cancel. */
  hideClose?: boolean;
  glassBackground?: boolean;
  children: ReactNode;
}) {
  const { t } = useLocale();
  const router = useRouter();
  const navigation = useNavigation();
  const readable = useParticipantLayout("form");
  const ink = useInk();
  const glass = isRealLiquidGlassAvailable();
  const scrollRef = useRef<ScrollView>(null);
  const { scrollProps, scrollToTop } = useTrueTopScroll(scrollRef);
  const [extent, setExtent] = useState(NO_EXTENT);
  const [viewport, setViewport] = useState(0);
  const [keyboard, setKeyboard] = useState(0);
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", (event) =>
      setKeyboard(event.endCoordinates.height),
    );
    const hidden = Keyboard.addListener("keyboardDidHide", () => setKeyboard(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  // Scroll only as far as the results need to clear the keyboard, never past the first of them:
  // whatever of the chosen still fits stays on screen above.
  const visible = viewport - headerHeight - (keyboard ? keyboard + SEARCH_FIELD_CLEARANCE : 0);
  const past = Math.min(
    extent.lead,
    Math.max(0, space.lg * 2 + extent.lead + extent.results - visible),
  );
  const searched = useRef(false);
  // A new search answers at the top: a list scrolled further down would hide it behind the keyboard.
  useEffect(() => {
    // Not on opening: the true top is unknown until iOS has applied its automatic inset.
    if (!searched.current && !query && past === 0) return;
    searched.current = true;
    // After layout, so the room made for the lead exists before scrolling past it.
    const frame = requestAnimationFrame(() => scrollToTop(false, past));
    return () => cancelAnimationFrame(frame);
  }, [query, past, scrollToTop]);
  const confirmLabel = t(onConfirm ? "save" : "close");
  const confirm = () => {
    if (confirmDisabled) return;
    if (onConfirm) onConfirm();
    else router.back();
  };
  const close = () => {
    if (closeDisabled) return;
    onDiscard?.();
    router.back();
  };
  useLayoutEffect(() => {
    navigation.setOptions({
      title,
      headerShown: true,
      headerLargeTitle: false,
      headerShadowVisible: false,
      // The bar follows the system appearance, so its title needs the dark wash's ink.
      ...(ink.sheetTint ? { headerTitleStyle: { color: ink.label as string } } : null),
      // Android's bar paints its own surface: the sheet's wash, so the title never sits on white.
      ...(process.env.EXPO_OS === "android"
        ? {
            headerTransparent: false,
            headerStyle: { backgroundColor: ink.sheetTint ?? colors.background },
          }
        : null),
      headerLeft:
        glass || hideClose
          ? undefined
          : () => (
              <HeaderLeading>
                <GlassIconButton
                  icon="xmark"
                  accessibilityLabel={t("cancel")}
                  disabled={closeDisabled}
                  onPress={close}
                />
              </HeaderLeading>
            ),
      // iOS 26 draws the toolbar Done below as a glass circle.
      headerRight: glass
        ? undefined
        : () => (
            <GlassIconButton
              icon="checkmark"
              accessibilityLabel={confirmLabel}
              prominent
              disabled={confirmDisabled}
              onPress={confirm}
            />
          ),
      ...(Platform.OS === "ios"
        ? {
            headerSearchBarOptions: {
              placeholder: searchPlaceholder,
              autoCapitalize: "none",
              hideWhenScrolling: false,
              // Searching must keep the sheet's title, Close and confirm, and the list live.
              hideNavigationBar: false,
              obscureBackground: false,
              ...searchBarTextHandlers(onQuery),
            },
          }
        : {}),
    });
  });
  return (
    <>
      {glass && !hideClose ? (
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button
            icon="xmark"
            accessibilityLabel={t("cancel")}
            disabled={closeDisabled}
            onPress={close}
          />
        </Stack.Toolbar>
      ) : null}
      {glass ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button
            separateBackground
            variant="prominent"
            icon="checkmark"
            accessibilityLabel={confirmLabel}
            disabled={confirmDisabled}
            onPress={confirm}
          />
        </Stack.Toolbar>
      ) : null}
      <ScrollView
        ref={scrollRef}
        {...scrollProps}
        onLayout={({ nativeEvent }) => setViewport(nativeEvent.layout.height)}
        alwaysBounceVertical
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        style={{
          backgroundColor:
            glassBackground && glass ? "transparent" : (ink.sheetTint ?? colors.background),
        }}
        contentContainerStyle={{
          gap: 24,
          paddingVertical: 16,
          ...readable.content,
          paddingBottom: 32,
          // H55: a transparent bar does not inset the list on Android, so it covered the search.
          ...(Platform.OS === "android" ? { paddingTop: headerHeight + 16 } : null),
          // Even a short answer must be able to scroll past what is chosen.
          minHeight: past > 0 ? viewport + past : undefined,
        }}
      >
        {Platform.OS !== "ios" ? (
          <SearchField placeholder={searchPlaceholder} value={query} onChange={onQuery} />
        ) : null}
        <SearchLead.Provider value={setExtent}>{children}</SearchLead.Provider>
      </ScrollView>
    </>
  );
}
