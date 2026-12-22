import { Stack } from "expo-router/stack";

import { useTabStackScreenOptions } from "@/components/navigation";

/** #935: an own native stack, so `index.tsx` can drive a real header. */
export default function DiaryLayout() {
  const stackScreenOptions = useTabStackScreenOptions();
  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen name="index" />
    </Stack>
  );
}
