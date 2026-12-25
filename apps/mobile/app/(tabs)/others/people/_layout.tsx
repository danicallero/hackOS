import { Stack } from "expo-router/stack";

import { useTabStackScreenOptions } from "@/components/navigation";

export default function PeopleLayout() {
  return <Stack screenOptions={useTabStackScreenOptions()} />;
}
