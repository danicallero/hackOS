import { NavigationBar } from "expo-navigation-bar";
import { StatusBar } from "expo-status-bar";
import { Platform } from "react-native";

/** #1997: on a dark page the three buttons of Android's bar need the light icons the clock has. */
export function DarkPageBars() {
  return (
    <>
      <StatusBar style="light" />
      {Platform.OS === "android" ? <NavigationBar style="light" /> : null}
    </>
  );
}

/** #1948: outside every route, because Android falls back to white icons when none asks. */
export function SystemBars() {
  return (
    <>
      <StatusBar style="auto" />
      {Platform.OS === "android" ? <NavigationBar style="auto" /> : null}
    </>
  );
}
