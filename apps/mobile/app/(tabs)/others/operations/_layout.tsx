import { Slot } from "expo-router";
import { Stack } from "expo-router/stack";
import { useTabStackScreenOptions } from "@/components/navigation";
import { useLocale } from "@/lib/i18n";
import { isPadIdiom } from "@/lib/tabs";

/**
 * iPad/macOS leaves this route in the parent Others stack so its controls can
 * integrate with the regular-width header. Compact devices reach it as a
 * header-less pseudo-tab, so it still needs its own stack to provide the title
 * and search.
 */
export default function OperationsLayout() {
  const { t } = useLocale();
  const stackScreenOptions = useTabStackScreenOptions();
  if (isPadIdiom()) return <Slot />;

  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen
        name="index"
        options={{
          headerLargeTitle: true,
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
    </Stack>
  );
}
