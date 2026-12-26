import { Stack } from "expo-router/stack";
import { titledPageOptions, useTabStackScreenOptions } from "@/components/navigation";
import { useLocale } from "@/lib/i18n";
import { isPadIdiom } from "@/lib/tabs";

/** H55: preserve the owning screen underneath a directly opened child. */
export const unstable_settings = { anchor: "account" };

export default function OthersLayout() {
  const stackScreenOptions = useTabStackScreenOptions();
  const { t } = useLocale();
  // H55: for a screen that pads its own content, or whose nested stack does: that stack's bar joins
  // the side column only if it spans the window.
  const unpaddedContent = {
    ...stackScreenOptions.contentStyle,
    paddingLeft: 0,
    paddingRight: 0,
  };

  return (
    <Stack initialRouteName="account" screenOptions={{ ...stackScreenOptions, headerShown: false }}>
      <Stack.Screen name="index" options={titledPageOptions(t("tabOthers"))} />
      <Stack.Screen
        name="account"
        options={{
          headerShown: isPadIdiom(),
          title: t("tabAccount"),
          // On iOS the open photo runs under the side column.
          ...(process.env.EXPO_OS === "ios" ? { contentStyle: unpaddedContent } : null),
        }}
      />
      <Stack.Screen name="people" options={{ contentStyle: unpaddedContent }} />
      <Stack.Screen name="scan-log" />
      <Stack.Screen name="queue" options={titledPageOptions(t("tabQueue"))} />
      <Stack.Screen name="diary" options={titledPageOptions(t("tabDiary"))} />
      <Stack.Screen name="operations" options={{ contentStyle: unpaddedContent }} />
      <Stack.Screen name="team" options={{ contentStyle: unpaddedContent }} />
    </Stack>
  );
}
