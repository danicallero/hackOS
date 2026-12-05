import { useLocalSearchParams } from "expo-router";
import { type ComponentType, useEffect, useState } from "react";
import { PersonProfileShell } from "@/components/person-profile-shell";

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
