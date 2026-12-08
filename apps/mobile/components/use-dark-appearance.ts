import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { Appearance } from "react-native";

let release: ReturnType<typeof setTimeout> | undefined;

/**
 * Native controls and dynamic colours on a dark wash must resolve as dark. The override is app
 * wide, so it only lasts while the screen is focused, plus the length of the dismissal: resetting
 * at once re-themes the screen that is still sliding away.
 */
export function useDarkAppearance(enabled = true) {
  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      clearTimeout(release);
      Appearance.setColorScheme("dark");
      return () => {
        release = setTimeout(() => Appearance.setColorScheme("unspecified"), 450);
      };
    }, [enabled]),
  );
}
