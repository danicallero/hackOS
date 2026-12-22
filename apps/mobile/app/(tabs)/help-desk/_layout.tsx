import { Redirect } from "expo-router";
import { Stack } from "expo-router/stack";
import { useTabStackScreenOptions } from "@/components/navigation";
import { useMeContext } from "@/lib/me-context";
import { canUseHelpDesk } from "@/lib/tabs";

const fixedListOptions = {
  headerLargeTitle: false,
  headerShadowVisible: false,
  headerTransparent: true,
  scrollEdgeEffects: { top: "soft" },
} as const;

/** H61-H67. */
export default function HelpDeskLayout() {
  const stackScreenOptions = useTabStackScreenOptions();
  const { me } = useMeContext();
  // H8/H61: route registration is not permission to open the help desk.
  if (!canUseHelpDesk(me?.capabilities ?? [])) return <Redirect href="/(tabs)/schedule" />;
  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen name="index" />
      <Stack.Screen name="helpers" options={fixedListOptions} />
      <Stack.Screen name="coverage" options={fixedListOptions} />
    </Stack>
  );
}
