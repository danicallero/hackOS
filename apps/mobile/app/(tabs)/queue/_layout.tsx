import { Stack } from "expo-router/stack";
import { titledPageOptions, useTabStackScreenOptions } from "@/components/navigation";
import { useLocale } from "@/lib/i18n";
import { colors } from "@/theme/colors";

/**
 * H16-H21, H38: the first page is My projects or, during the judging, My queue with My projects a
 * push away (`ProjectTab`).
 */
/** H55: preserve the owning screen underneath a directly opened child. */
export const unstable_settings = { anchor: "index" };

export default function QueueLayout() {
  const stackScreenOptions = useTabStackScreenOptions();
  const { t } = useLocale();
  return (
    <Stack
      screenOptions={{
        ...stackScreenOptions,
        contentStyle: { ...stackScreenOptions.contentStyle, backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="projects" options={titledPageOptions(t("projects"))} />
      <Stack.Screen name="invites" options={titledPageOptions(t("projectInvitations"))} />
    </Stack>
  );
}
