import { NavigationBar } from "expo-navigation-bar";
import { StatusBar } from "expo-status-bar";
import { Platform } from "react-native";

/** #1948: outside every route, because Android falls back to white icons when none asks. */
export function SystemBars() {
  return (
    <>
      <StatusBar style="auto" />
      {Platform.OS === "android" ? <NavigationBar style="auto" /> : null}
    </>
  );
}
