import { Stack } from "expo-router/stack";
import { Platform } from "react-native";
import { useTabStackScreenOptions } from "@/components/navigation";
import { useLocale } from "@/lib/i18n";
import { isPadIdiom } from "@/lib/tabs";

/**
 * The custom `Others` menu uses `router.replace` for these pseudo-tabs on
 * every platform. Keep compact screens header-less, while regular-width
 * iPad/macOS screens retain a native large-title header.
 */
const compactHeaderOptions = {
  headerShown: true,
  headerLargeTitle: false,
  headerShadowVisible: false,
  headerTransparent: Platform.OS === "ios",
} as const;

/** H55: preserve the owning screen underneath a directly opened child. */
export const unstable_settings = { anchor: "account" };

export default function OthersLayout() {
  const stackScreenOptions = useTabStackScreenOptions();
  const { t } = useLocale();
  const headerShown = isPadIdiom();
  // H55: for a screen that pads its own content, or whose nested stack does: that stack's bar joins
  // the side column only if it spans the window.
  const unpaddedContent = {
    ...stackScreenOptions.contentStyle,
    paddingLeft: 0,
    paddingRight: 0,
  };

  return (
    <Stack initialRouteName="account" screenOptions={{ ...stackScreenOptions, headerShown: false }}>
      <Stack.Screen
        name="index"
        options={{ headerShown, headerLargeTitle: true, title: t("tabOthers") }}
      />
      <Stack.Screen
        name="account"
        options={{
          headerShown,
          headerLargeTitle: true,
          title: t("tabAccount"),
          // On iOS the open photo runs under the side column.
          ...(process.env.EXPO_OS === "ios" ? { contentStyle: unpaddedContent } : null),
        }}
      />
      <Stack.Screen name="people" options={{ contentStyle: unpaddedContent }} />
      <Stack.Screen name="scan-log" />
      <Stack.Screen
        name="queue"
        options={
          headerShown
            ? { headerShown, headerLargeTitle: true, title: t("tabQueue") }
            : { ...compactHeaderOptions, title: t("tabQueue") }
        }
      />
      <Stack.Screen
        name="wallet"
        // Deep links only; Account opens the wallet as an overlay. Back button
        // without a title, so the Ticket/Badge control leads the page (H28).
        options={{
          headerLargeTitle: false,
          headerShadowVisible: false,
          headerShown: true,
          headerTitleStyle: { color: "transparent" },
          title: t("tabWallet"),
        }}
      />
      <Stack.Screen
        name="diary"
        options={{ headerShown, headerLargeTitle: true, title: t("tabDiary") }}
      />
      <Stack.Screen
        name="operations"
        options={{
          ...(headerShown ? null : { contentStyle: unpaddedContent }),
          headerShown,
          headerLargeTitle: true,
          headerTransparent: true,
          headerShadowVisible: false,
          title: t("tabQueueOperations"),
          headerSearchBarOptions: {
            placeholder: t("queueOpsSearchPlaceholder"),
            autoCapitalize: "none",
            hideWhenScrolling: true,
            allowToolbarIntegration: false,
            placement: "integratedButton",
          },
        }}
      />
      <Stack.Screen
        name="team"
        options={{
          ...(headerShown ? null : { contentStyle: unpaddedContent }),
          headerShown,
          headerLargeTitle: true,
        }}
      />
    </Stack>
  );
}
