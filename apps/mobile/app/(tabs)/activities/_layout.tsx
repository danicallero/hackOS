import { Redirect } from "expo-router";
import { Stack } from "expo-router/stack";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { useTabStackScreenOptions } from "@/components/navigation";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { fixedScrollHeaderOptions } from "@/lib/screen-header-options";
import { canScanActivities } from "@/lib/tabs";

/** H55: preserve the owning screen underneath a directly opened child. */
export const unstable_settings = { anchor: "index" };

export default function ActivitiesLayout() {
  const stackScreenOptions = useTabStackScreenOptions();
  const { t } = useLocale();
  const glassAvailable = isRealLiquidGlassAvailable();
  const { me } = useMeContext();
  // H8/H55: route registration is not permission to open the activity scanner.
  if (!canScanActivities(me?.capabilities ?? [])) return <Redirect href="/(tabs)/schedule" />;
  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen
        name="index"
        options={{
          // Match Schedule: the real iOS 26 header owns the search button and
          // the toolbar material; the screen supplies the fallback elsewhere.
          ...fixedScrollHeaderOptions(t("tabActivities")),
          headerShown: glassAvailable,
        }}
      />
      <Stack.Screen
        name="[id]"
        options={{
          ...fixedScrollHeaderOptions(t("scannerScanActivity")),
          headerShown: glassAvailable,
          headerBackVisible: false,
        }}
      />
    </Stack>
  );
}
