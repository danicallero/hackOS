import { useLocalSearchParams } from "expo-router";
import { Stack } from "expo-router/stack";
import { type ComponentType, useEffect, useState } from "react";
import { transparentDetailHeaderOptions } from "@/components/navigation";
import { PeopleDirectoryScreen } from "@/components/people-directory-screen";
import { PersonProfileShell } from "@/components/person-profile-shell";
import { PresenceScreen } from "@/components/presence-screen";

/** H22, H55: the full screen mounts a frame later, so the push transition starts on the tap. */
export function PersonRouteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [Screen, setScreen] = useState<ComponentType | null>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const { PersonOperationsScreen } = require("@/components/person-operations-screen");
      setScreen(() => PersonOperationsScreen);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return Screen ? <Screen /> : <PersonProfileShell userId={Number(id)} />;
}

/** H22, H55: shared by every stack, so headers cannot drift. */
export function makePersonRoute(): ComponentType {
  return function PersonRoute() {
    return (
      <>
        <Stack.Screen options={transparentDetailHeaderOptions} />
        <PersonRouteScreen />
      </>
    );
  };
}

export function makePresenceRoute(): ComponentType {
  return PresenceScreen;
}

export function makePeopleDirectoryRoute(): ComponentType {
  return PeopleDirectoryScreen;
}
