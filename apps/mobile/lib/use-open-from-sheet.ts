import { type Href, useRouter } from "expo-router";
import { Platform } from "react-native";

/**
 * H55: a page opened from a row of a `TitledGlassSheet`. The sheet goes first, so Back returns to the
 * page under it: on iOS the sheet is a route, on Android a window over a route that must stay.
 */
export function useOpenFromSheet(close: () => void) {
  const router = useRouter();
  return (href: Href) => {
    if (Platform.OS === "ios") router.back();
    else close();
    router.push(href);
  };
}
