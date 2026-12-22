import { Redirect } from "expo-router";
import { Stack } from "expo-router/stack";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { useTabStackScreenOptions } from "@/components/navigation";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { isOperator } from "@/lib/tabs";

import { colors } from "@/theme/colors";

/** H55: preserve the owning screen underneath a directly opened child. */
export const unstable_settings = { anchor: "index" };

export default function ScannerLayout() {
  const stackScreenOptions = useTabStackScreenOptions();
  const { t } = useLocale();
  const glassAvailable = isRealLiquidGlassAvailable();
  const { me } = useMeContext();
  // H8/H22/H55: route registration is not permission to open scanner tools.
  if (!isOperator(me?.capabilities ?? [])) return <Redirect href="/(tabs)/schedule" />;
  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen
        name="index"
        options={{
          headerStyle: { backgroundColor: colors.transparent },
          headerTintColor: colors.label,
          title: t("tabScan"),
          // Keep the camera edge-to-edge while letting iOS place its native
          // directory action alongside the regular-width navigation chrome.
          headerShown: glassAvailable,
          headerTransparent: true,
          headerShadowVisible: false,
          // The bar draws no title; the back menu still names the scanner.
          headerTitleStyle: { color: "transparent" },
        }}
      />
      <Stack.Screen name="scan-log" />
    </Stack>
  );
}
