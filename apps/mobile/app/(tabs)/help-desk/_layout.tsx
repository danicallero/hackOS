import { Redirect } from "expo-router";
import { Stack } from "expo-router/stack";
import { titledPageOptions, useTabStackScreenOptions } from "@/components/navigation";
import { useMeContext } from "@/lib/me-context";
import { canUseHelpDesk } from "@/lib/tabs";

/** H61-H67. */
export default function HelpDeskLayout() {
  const stackScreenOptions = useTabStackScreenOptions();
  const { me } = useMeContext();
  // H8/H61: route registration is not permission to open the help desk.
  if (!canUseHelpDesk(me?.capabilities ?? [])) return <Redirect href="/(tabs)/schedule" />;
  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen name="index" />
      <Stack.Screen name="helpers" options={titledPageOptions("")} />
      <Stack.Screen name="coverage" options={titledPageOptions("")} />
    </Stack>
  );
}
