import { Stack } from "expo-router/stack";
import { useTabStackScreenOptions } from "@/components/navigation";
import { useLocale } from "@/lib/i18n";
import { colors } from "@/theme/colors";

/**
 * H16-H21: My queue is not a route: it opens out of its button over the whole display, like
 * the wallet (`QueueReveal`).
 */
/** H55: preserve the owning screen underneath a directly opened child. */
export const unstable_settings = { anchor: "index" };

export default function QueueLayout() {
  const stackScreenOptions = useTabStackScreenOptions();
  const { t } = useLocale();
  const header = {
    contentStyle: { ...stackScreenOptions.contentStyle, backgroundColor: colors.background },
    headerShadowVisible: false,
  };
  return (
    <Stack
      screenOptions={{
        ...stackScreenOptions,
        contentStyle: { ...stackScreenOptions.contentStyle, backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen
        name="invites"
        options={{ ...header, headerLargeTitle: true, title: t("projectInvitations") }}
      />
    </Stack>
  );
}
