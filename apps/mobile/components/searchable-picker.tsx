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
import { Keyboard, Platform, ScrollView, Text, TextInput, View } from "react-native";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { useInk } from "@/components/form-ink";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { HeaderLeading } from "@/components/header-leading";
import { PressableFeedback } from "@/components/pressable-feedback";
import { CircleButton } from "@/components/project-ui";
import { SymbolView } from "@/components/symbol";
import { useLocale } from "@/lib/i18n";
import { searchBarTextHandlers } from "@/lib/use-header-search";
import { useTrueTopScroll } from "@/lib/use-true-top-scroll";
import { colors, radius, space, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

/**
 * The inset search field Android shows where iOS uses the native header
 * search (R025): one field leading the list, never both.
 */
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

/**
 * A choice in an inset-grouped list, as in Settings: the trailing checkmark
 * marks it, a lock marks a choice that cannot be undone here.
 */
export function CheckRow({
  label,
  detail,
  selected,
  locked = false,
  disabled = false,
  busy = false,
  leading,
  onPress,
}: {
  /** An avatar or logo before the label. */
  leading?: ReactNode;
  label: string;
  detail?: string;
  selected: boolean;
  locked?: boolean;
  disabled?: boolean;
  /** This row's change is being saved: a spinner takes the checkmark's place. */
  busy?: boolean;
  onPress?: () => void;
}) {
  const inert = locked || disabled;
  const ink = useInk();
  return (
    <PressableFeedback
      feedback="row"
      // A checkmark list row is a button with the selected trait, as in UIKit.
      accessibilityRole="button"
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      accessibilityState={{ selected, disabled: inert, busy }}
      disabled={inert}
      onPress={onPress}
      style={{
        alignItems: "center",
        flexDirection: "row",
        gap: space.md,
        minHeight: 50,
        opacity: disabled && !selected ? 0.5 : 1,
        paddingHorizontal: space.lg,
        paddingVertical: space.row,
      }}
    >
      {leading}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ ...type.body, color: ink.label }}>{label}</Text>
        {detail ? (
          <Text style={{ ...type.compact, color: ink.secondaryLabel }}>{detail}</Text>
        ) : null}
      </View>
      {busy ? (
        <AppActivityIndicator size="small" />
      ) : locked ? (
        <SymbolView name="lock.fill" tintColor={ink.tertiaryLabel} size={15} accessible={false} />
      ) : selected ? (
        <SymbolView
          name="checkmark"
          tintColor={ink.scheme ? ink.label : colors.accent}
          size={17}
          weight="semibold"
          accessible={false}
        />
      ) : null}
    </PressableFeedback>
  );
}

/** Heights of a searching list: what is chosen above, then its results (with "Add"). */
export type SearchExtent = { lead: number; results: number };

export const NO_EXTENT: SearchExtent = { lead: 0, results: 0 };

/** A searching list reports its heights so the sheet can keep the results clear of the keyboard. */
export const SearchLead = createContext<(extent: SearchExtent) => void>(() => {});

/** The system search field that floats on top of the iOS keyboard. */
const SEARCH_FIELD_CLEARANCE = 64;

/**
 * A sheet that picks from a searchable catalog (project challenges, help
 * topics): inline title, native header search on iOS, the inset field on
 * Android. Close (xmark, leading) dismisses and calls `onDiscard` so a picker
 * that edits a draft can restore it; the checkmark (trailing) confirms.
 */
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
  /** Close: undo this visit's edits before the sheet dismisses. */
  onDiscard?: () => void;
  /** The checkmark saves through this instead of just dismissing; the sheet stays open until it navigates. */
  onConfirm?: () => void;
  confirmDisabled?: boolean;
  /** Holds the sheet open while a save is in flight. */
  closeDisabled?: boolean;
  /** For pickers whose choices apply as they are tapped: there is nothing to cancel. */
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
                <CircleButton
                  icon="xmark"
                  label={t("cancel")}
                  disabled={closeDisabled}
                  onPress={close}
                />
              </HeaderLeading>
            ),
      // iOS 26 draws the toolbar Done below as a glass circle.
      headerRight: glass
        ? undefined
        : () => (
            <CircleButton
              icon="checkmark"
              label={confirmLabel}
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
