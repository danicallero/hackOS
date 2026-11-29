import { useNavigation } from "expo-router";
import { useLayoutEffect, useState } from "react";

/**
 * Native integrated search in the navigation header, configured exactly like
 * Schedule's so the control owns its expansion and focus lifecycle (R025).
 * Returns the current query; a null placeholder leaves the header untouched.
 */
export function useHeaderSearch(placeholder: string | null): string {
  const navigation = useNavigation();
  const [query, setQuery] = useState("");
  useLayoutEffect(() => {
    if (placeholder === null) return;
    navigation.setOptions({
      headerSearchBarOptions: {
        placeholder,
        autoCapitalize: "none",
        hideWhenScrolling: false,
        allowToolbarIntegration: false,
        placement: "integratedButton",
        ...searchBarTextHandlers(setQuery),
      },
    });
  }, [navigation, placeholder]);
  return query;
}

/**
 * Text callbacks for a native header search bar. The cancel (X) control and
 * Android's close do not report an empty change, so a screen that only listens
 * to `onChangeText` keeps its list filtered after the field is dismissed.
 */
export function searchBarTextHandlers(setText: (text: string) => void) {
  return {
    onChangeText: (event: { nativeEvent: { text: string } }) => setText(event.nativeEvent.text),
    onCancelButtonPress: () => setText(""),
    onClose: () => setText(""),
  };
}

/** Case-insensitive substring match over the given fields. */
export function matchesQuery(query: string, ...fields: (string | null | undefined)[]): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return fields.some((field) => field?.toLowerCase().includes(needle));
}
