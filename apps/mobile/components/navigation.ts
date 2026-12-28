import type { Href, ImperativeRouter } from "expo-router";
import { useNavigation } from "expo-router";
import { createElement, useLayoutEffect, useMemo } from "react";
import { Platform, useColorScheme, type ViewStyle } from "react-native";
import { AndroidStackBack } from "@/components/android-stack-back";
import { BACKDROP_INK, InkContext } from "@/components/form-ink";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { fixedScrollHeaderOptions, hiddenBarTitle } from "@/lib/screen-header-options";
import { useSideRegion } from "@/lib/side-region";
import { useSideInsets } from "@/lib/vertical-bar-edge";
import { colors } from "@/theme/colors";
import { type } from "@/theme/tokens";

/**
 * Shared `screenOptions` for every native Stack. iOS 26 draws a chevron-only
 * back item as a circular Liquid Glass button; any back title (the default
 * mode shows the previous screen's title, e.g. a root-level detail pushed over
 * the tab navigator) widens it into a capsule. The long-press back menu is
 * off too: it lists previous screens by title, and a detail pushed over the
 * tab navigator would offer the route group's name, "(tabs)".
 */
export const nativeStackScreenOptions = {
  // H55: a route with no title of its own shows its file name, "scan/person/presence/[id]".
  title: "",
  gestureEnabled: true,
  fullScreenGestureEnabled: true,
  headerBackButtonDisplayMode: "minimal",
  headerBackButtonMenuEnabled: false,
  // H55: Android draws its own bar (glass back circle, bold title on the page color, no Material
  // elevation), so native-bar screens match the ones that draw their own header.
  ...(process.env.EXPO_OS === "android"
    ? {
        headerLeft: (props: { canGoBack?: boolean }) => createElement(AndroidStackBack, props),
        headerShadowVisible: false,
        headerStyle: {
          get backgroundColor() {
            return colors.background;
          },
        },
        headerTitleStyle: {
          get color() {
            return colors.label;
          },
          fontSize: type.title2.fontSize,
          fontWeight: "700" as const,
        },
      }
    : {}),
} as const;

/**
 * `nativeStackScreenOptions` for a tab's top-level Stack. On iPhone Duo the
 * system reserves a side column and only moves a native bar into it while
 * the bar spans the full window, so the tab slot stays unpadded and each
 * screen's content keeps clear of the column here instead.
 */
export function useTabStackScreenOptions() {
  const { left, right } = useSideInsets();
  const side = useSideRegion();
  const slotPadsSide = Platform.OS === "android";
  const scheme = useColorScheme();
  // biome-ignore lint/correctness/useExhaustiveDependencies: Android's colours resolve when read, so what holds one is rebuilt with the scheme.
  return useMemo(
    () => ({
      ...nativeStackScreenOptions,
      // H55: the tablet TabSlot already clears its sidebar, including native headers.
      // One page color for every tab screen (not the fixed-black navigation canvas).
      contentStyle: {
        backgroundColor: colors.background,
        paddingLeft: slotPadsSide && side.edge === "left" ? 0 : left,
        paddingRight: slotPadsSide && side.edge === "right" ? 0 : right,
      },
    }),
    [left, right, scheme, slotPadsSide, side.edge],
  );
}

/**
 * Routes presented from the bottom. iOS uses a full-height `formSheet` (one detent, so it
 * stays as tall as UIKit's page sheet) because only formSheet draws the native grabber that
 * signals the card can be pulled down. Android keeps its full-screen modal route.
 */
export const sheetPresentation = (
  process.env.EXPO_OS === "ios"
    ? { presentation: "formSheet", sheetAllowedDetents: [1], sheetGrabberVisible: true }
    : { presentation: "modal" }
) as {
  presentation: "formSheet" | "modal";
  sheetAllowedDetents?: number[];
  sheetGrabberVisible?: boolean;
};

/**
 * How much of the window a sheet route takes. A creator or editor is a whole-screen card; every
 * other sheet is a card sized to its content, so a wide window (unfolded Duo, iPad) never
 * stretches a few options across it.
 */
export const SHEET_SIZE = {
  "/form-screen": "full",
  "/form-sheet": "compact",
  "/glass-sheet": "compact",
} as const;

export type SheetRoute = keyof typeof SHEET_SIZE;

/**
 * H61-H67: the help desk's modal sheets (request form, categories picker) share
 * the help desk pages' header: transparent, inline title, soft scroll edge.
 */
export const helpSheetOptions = {
  headerLargeTitle: false,
  headerShadowVisible: false,
  headerShown: true,
  // Only iOS insets the content under a transparent bar: Android's would cover its first rows.
  headerTransparent: Platform.OS === "ios",
  ...sheetPresentation,
  scrollEdgeEffects: { top: "soft" },
} as const;

/**
 * The activity creator's glass sheet (audience, publishing, pickers): a resizable formSheet whose
 * content paints no background of its own on Liquid Glass, so the system material reaches the top
 * of the screen. `contentStyle` is the page background everywhere else. `fullHeight` opens
 * straight to the top with no half-height stop.
 */
export function glassSheetOptions(
  contentStyle: ViewStyle,
  { fullHeight = false }: { fullHeight?: boolean } = {},
) {
  return {
    ...helpSheetOptions,
    contentStyle: [
      contentStyle,
      isRealLiquidGlassAvailable() ? { backgroundColor: "transparent" } : null,
    ],
    ...(process.env.EXPO_OS === "ios"
      ? {
          // One stop at the top: the sheet is either open or dismissed. Detent 1 would make iOS draw
          // the sheet opaque; 0.95 keeps the glass material, as in the creator's panel.
          sheetAllowedDetents: fullHeight ? [0.95] : [0.6, 0.95],
          ...(fullHeight
            ? { sheetInitialDetentIndex: 0, sheetExpandsWhenScrolledToEdge: false }
            : null),
        }
      : null),
    // Android's bar is opaque: on another colour than the page it reads as a band.
    ...(Platform.OS === "android"
      ? { headerStyle: { backgroundColor: contentStyle.backgroundColor } }
      : null),
  };
}

export const transparentDetailHeaderOptions = {
  headerBackButtonDisplayMode: "minimal",
  headerBackButtonMenuEnabled: false,
  // Keep the previous page's name available to native pointer-hover labels.
  headerBlurEffect: "none",
  headerLargeTitle: false,
  headerShadowVisible: false,
  headerShown: true,
  headerStyle: { backgroundColor: "transparent" },
  // The bar draws no title, but the screen keeps one (`useBackMenuTitle`, or the route's own):
  // the back button's long-press menu lists earlier screens by it, and an empty one left those
  // rows blank.
  headerTitle: Platform.OS === "android" ? "" : hiddenBarTitle,
  headerTransparent: true,
} as const;

/**
 * H55: the route of a `TitledPage`, so its bar is already right before the page mounts. Without real
 * glass the page draws the bar itself.
 */
export function titledPageOptions(title: string) {
  return { ...fixedScrollHeaderOptions(title), headerShown: isRealLiquidGlassAvailable() };
}

export function useBackMenuTitle(title: string | null | undefined) {
  const navigation = useNavigation();
  useLayoutEffect(() => {
    if (title) navigation.setOptions({ title });
  }, [navigation, title]);
}

/** Android's bar draws Back outside the page, so it cannot read the ink of the page's wash. */
export function useWashStackBack() {
  const navigation = useNavigation();
  useLayoutEffect(() => {
    if (process.env.EXPO_OS !== "android") return;
    navigation.setOptions({
      headerLeft: (props: { canGoBack?: boolean }) =>
        createElement(
          InkContext.Provider,
          { value: BACKDROP_INK },
          createElement(AndroidStackBack, props),
        ),
    });
  }, [navigation]);
}

/**
 * Back buttons are also rendered on routes that can be opened directly from a
 * notification or a deep link. In that case there is no stack entry to pop;
 * replacing with the owning surface keeps the button useful without sending
 * an unhandled GO_BACK action through React Navigation.
 */
export function safeBack(
  router: Pick<ImperativeRouter, "back" | "canGoBack" | "replace">,
  fallback: Href,
): void {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}
