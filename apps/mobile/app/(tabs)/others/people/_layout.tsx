import { Stack } from "expo-router/stack";

import { nativeStackScreenOptions } from "@/components/navigation";

export default function PeopleLayout() {
  return <Stack screenOptions={nativeStackScreenOptions} />;
}
