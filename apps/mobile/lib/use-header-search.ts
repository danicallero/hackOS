import { useNavigation } from "expo-router";
import type { NativeStackNavigationOptions } from "expo-router/build/react-navigation/native-stack/types";
import { useLayoutEffect, useState } from "react";

type SearchBar = NonNullable<NativeStackNavigationOptions["headerSearchBarOptions"]> & {
  /** Read once, when the header's search is created (`patches/expo-router@57.0.21.patch`). */
  getInitialText?: () => string;
};

/** Cancel (iOS) and close (Android) report no empty text, so the list would stay filtered. */
function textHandlers(setText?: (text: string) => void): Partial<SearchBar> {
  if (!setText) return {};
  return {
    onChangeText: (event) => setText(event.nativeEvent.text),
    onCancelButtonPress: () => setText(""),
    onClose: () => setText(""),
  };
}

/**
 * The search of a page's native header, as Schedule's: a round button that opens the field, and the
 * control owns its expansion and focus (R025). A layout that draws the bar before its screen loads
 * has no `setText`. A screen that moves its search to another header while it is open passes
 * `getInitialText`, or the new field starts empty over a list that is still filtered (#1908).
 * `setOpen` tells a page that draws over the bar when the field covers it.
 */
export function headerSearchOptions(
  placeholder: string,
  setText?: (text: string) => void,
  getInitialText?: () => string,
  setOpen?: (open: boolean) => void,
): SearchBar {
  return {
    placeholder,
    autoCapitalize: "none",
    hideWhenScrolling: true,
    allowToolbarIntegration: false,
    placement: "integratedButton",
    getInitialText,
    ...textHandlers(setText),
    ...(setOpen && { onBlur: () => setOpen(false), onFocus: () => setOpen(true) }),
  };
}

/** The search of a sheet: a field always in view that keeps the title, Close and confirm. */
export function sheetSearchOptions(
  placeholder: string,
  setText: (text: string) => void,
): SearchBar {
  return {
    placeholder,
    autoCapitalize: "none",
    hideWhenScrolling: false,
    hideNavigationBar: false,
    obscureBackground: false,
    ...textHandlers(setText),
  };
}

/** The query of the header's search; a null placeholder leaves the header untouched. */
export function useHeaderSearch(placeholder: string | null): string {
  const navigation = useNavigation();
  const [query, setQuery] = useState("");
  useLayoutEffect(() => {
    if (placeholder === null) return;
    navigation.setOptions({ headerSearchBarOptions: headerSearchOptions(placeholder, setQuery) });
  }, [navigation, placeholder]);
  return query;
}

export function matchesQuery(query: string, ...fields: (string | null | undefined)[]): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return fields.some((field) => field?.toLowerCase().includes(needle));
}
