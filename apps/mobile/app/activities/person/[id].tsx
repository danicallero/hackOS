import { Stack } from "expo-router/stack";

import { PersonRouteScreen } from "@/components/person-route";
import { transparentDetailHeaderOptions } from "@/lib/navigation";

export default function ActivitiesPersonRoute() {
  return (
    <>
      <Stack.Screen options={transparentDetailHeaderOptions} />
      <PersonRouteScreen />
    </>
  );
}
