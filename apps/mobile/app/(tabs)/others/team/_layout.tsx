import { Stack } from "expo-router/stack";
import { titledPageOptions, useTabStackScreenOptions } from "@/components/navigation";

/** H55: the Others stack shows no bar over its entries, so this one gives the page its own. */
export default function TeamLayout() {
  const stackScreenOptions = useTabStackScreenOptions();
  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen name="[entryId]" options={titledPageOptions("")} />
    </Stack>
  );
}
