import { Stack } from "expo-router/stack";
import { useLocale } from "@/lib/i18n";
import { glassSheetOptions, useTabStackScreenOptions } from "@/lib/navigation";
import { colors } from "@/theme";

/** H51: the inbox is a sheet on this stack; notification settings live in Account. */
/** H55: preserve the owning screen underneath a directly opened child. */
export const unstable_settings = { anchor: "index" };

export default function ScheduleLayout() {
  const stackScreenOptions = useTabStackScreenOptions();
  const { t } = useLocale();
  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen name="index" />
      <Stack.Screen
        name="alerts"
        options={{
          ...glassSheetOptions({ backgroundColor: colors.background }, { fullHeight: true }),
          title: t("tabNotifications"),
        }}
      />
    </Stack>
  );
}
