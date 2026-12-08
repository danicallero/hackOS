import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { Appearance } from "react-native";

/**
 * Native controls and dynamic colours on a dark wash must resolve as dark. The override is app
 * wide, so it only lasts while the screen is focused.
 */
export function useDarkAppearance(enabled = true) {
  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      Appearance.setColorScheme("dark");
      return () => Appearance.setColorScheme("unspecified");
    }, [enabled]),
  );
}
