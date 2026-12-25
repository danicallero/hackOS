import { useMemo } from "react";
import { useColorScheme } from "react-native";
import { useSideRegion } from "@/lib/side-region";
import { colors } from "@/theme/colors";
import { SCREEN_TITLE } from "@/theme/screen-title";

/**
 * Header options for a top-level screen's title. On a phone the native large title collapses
 * as the list scrolls. Beside a side column it sits on the bar row at the same size and line as
 * every other top-level title (Schedule, Scanner, Activities, Contacts), not a row lower.
 */
export function useBarTitleOptions(title: string) {
  const side = useSideRegion();
  const compact = Boolean(side.edge);
  const scheme = useColorScheme();
  // biome-ignore lint/correctness/useExhaustiveDependencies: Android's colours resolve when read, so what holds one is rebuilt with the scheme.
  return useMemo(
    () =>
      compact
        ? ({
            title,
            headerLargeTitle: false,
            headerTitleAlign: "left",
            headerTitleStyle: { color: colors.label, ...SCREEN_TITLE },
            headerShadowVisible: false,
          } as const)
        : ({ title, headerLargeTitle: true } as const),
    [compact, scheme, title],
  );
}
