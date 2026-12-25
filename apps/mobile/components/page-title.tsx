import type { ComponentProps, ReactNode } from "react";
import { useCallback, useState } from "react";
import type { ColorValue } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ScrollBarTitle,
  useBarCentreY,
  useLargeTitleFade,
  useNameReveal,
} from "@/components/floating-title";
import { useNativeBarClearance } from "@/lib/use-native-bar-clearance";
import { colors, type } from "@/theme";

/** From the top safe area to the first line of a page, clear of the bar's buttons. */
export const PAGE_TOP_GAP = 56;

/** H55: where the first line of a page stands, the same on every tab. */
export function usePageTop(): number {
  return useNativeBarClearance(useSafeAreaInsets().top + PAGE_TOP_GAP);
}

/**
 * H55: a `page` is a place in the app, named with a word of ours. A `name` is what someone called a
 * company, a project or an activity: it runs longer and stands under a logo or a kicker.
 */
const TITLE_KIND = {
  page: { ramp: "largeTitle", style: type.largeTitle },
  name: { ramp: "title1", style: type.title },
} as const;

/** The scroll of a page and the handover of its title to the bar. */
export function usePageTitle(place: Parameters<typeof useBarCentreY>[0] = {}) {
  const { update, ...reveal } = useNameReveal(useBarCentreY(place));
  const [scrolled, setScrolled] = useState(false);
  const onOffset = useCallback(
    (offset: number) => {
      setScrolled(offset > 8);
      update(offset);
    },
    [update],
  );
  return { ...reveal, onOffset, scrolled };
}

export type PageTitleState = ReturnType<typeof usePageTitle>;

/**
 * H55: the title of a page, the first line of what scrolls and inside the same column as the rows,
 * so both start on one line at every window size.
 */
export function PageTitle({
  page,
  title,
  field,
  kind = "page",
  color = colors.label,
}: {
  /** None on a page whose bar never takes the title over. */
  page?: PageTitleState;
  title?: string;
  /** An editable title in the place of `title`. */
  field?: ReactNode;
  kind?: keyof typeof TITLE_KIND;
  color?: ColorValue;
}) {
  const fade = useLargeTitleFade(page?.progress ?? null);
  if (field)
    return (
      <Animated.View ref={page?.ref} style={fade}>
        {field}
      </Animated.View>
    );
  if (!title) return null;
  const { ramp, style } = TITLE_KIND[kind];
  return (
    <Animated.Text
      ref={page?.ref}
      accessibilityElementsHidden={page?.covered}
      accessibilityRole="header"
      dynamicTypeRamp={ramp}
      importantForAccessibility={page?.covered ? "no-hide-descendants" : "auto"}
      selectable={kind === "name" || !page}
      style={[style, { color }, fade]}
      testID="page-title"
    >
      {title}
    </Animated.Text>
  );
}

/** The small title in the bar, once the page's own has gone under it. Render it after the page. */
export function PageBarTitle({
  page,
  ...props
}: { page: PageTitleState } & Omit<
  ComponentProps<typeof ScrollBarTitle>,
  "announced" | "progress" | "scrollY"
>) {
  if (!page.scrolled) return null;
  return (
    <ScrollBarTitle
      {...props}
      announced={page?.covered}
      progress={page.progress}
      scrollY={page.scrollY}
    />
  );
}
