import { useLocalSearchParams } from "expo-router";
import { Stack } from "expo-router/stack";
import { type ComponentType, useEffect, useState } from "react";
import { PeopleDirectoryScreen } from "@/components/people-directory-screen";
import { PersonProfileShell } from "@/components/person-profile-shell";
import { PresenceScreen } from "@/components/presence-screen";
import { transparentDetailHeaderOptions } from "@/lib/navigation";

/**
 * H22, H55: a person route's first render is only the shell, so the push transition starts on
 * the tap. The full screen (scanner hooks, presence, badge input) mounts on the next frame,
 * while the transition runs.
 */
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

function withDetailHeader(Screen: ComponentType): ComponentType {
  return function DetailHeaderRoute() {
    return (
      <>
        <Stack.Screen options={transparentDetailHeaderOptions} />
        <Screen />
      </>
    );
  };
}

/** H22, H55: one definition for every stack that mounts the person profile, so headers cannot drift. */
export function makePersonRoute(): ComponentType {
  return withDetailHeader(PersonRouteScreen);
}

export function makePresenceRoute(): ComponentType {
  return withDetailHeader(PresenceScreen);
}

export function makePeopleDirectoryRoute(): ComponentType {
  return PeopleDirectoryScreen;
}
