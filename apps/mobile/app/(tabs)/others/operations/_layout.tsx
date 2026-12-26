import { Stack } from "expo-router/stack";
import { titledPageOptions, useTabStackScreenOptions } from "@/components/navigation";
import { useLocale } from "@/lib/i18n";

/** H55: the Others stack shows no bar over its entries, so this one gives the page its own. */
export default function OperationsLayout() {
  const { t } = useLocale();
  const stackScreenOptions = useTabStackScreenOptions();
  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen name="index" options={titledPageOptions(t("tabQueueOperations"))} />
    </Stack>
  );
}
