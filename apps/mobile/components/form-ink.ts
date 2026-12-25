import { createContext, type ReactNode, useContext, useMemo } from "react";
import { type ColorValue, useColorScheme } from "react-native";
import { colors } from "@/theme";

export interface Ink {
  label: ColorValue;
  secondaryLabel: ColorValue;
  tertiaryLabel: ColorValue;
  placeholder: ColorValue;
  /** Text that can be pressed, and text for what went wrong or cannot be undone. */
  action: ColorValue;
  destructive: ColorValue;
  separator: ColorValue;
  card: ColorValue;
  row: ColorValue;
  glass: ColorValue;
  /** A notice, or what stands in for content that is loading. */
  fill: ColorValue;
  /** Set for native controls that take a scheme of their own. */
  scheme?: "dark";
  /** The wash a sheet opened from this form lays over its glass. */
  sheetTint?: string;
}

/**
 * Android has no colour that follows the system by itself: each token resolves when it is read. A
 * colour read once, outside a component, would keep the scheme the app started in.
 */
export const PAGE_INK: Ink = {
  get label() {
    return colors.label;
  },
  get secondaryLabel() {
    return colors.secondaryLabel;
  },
  get tertiaryLabel() {
    return colors.tertiaryLabel;
  },
  get placeholder() {
    return colors.placeholder;
  },
  get action() {
    return colors.interactiveText;
  },
  get destructive() {
    return colors.destructiveText;
  },
  get separator() {
    return colors.separator;
  },
  get card() {
    return colors.surface;
  },
  get row() {
    return colors.surface;
  },
  get glass() {
    return colors.glassCard;
  },
  get fill() {
    return colors.hover;
  },
};

export const BACKDROP_INK: Ink = {
  get label() {
    return colors.onBackdrop;
  },
  get secondaryLabel() {
    return colors.onBackdropSecondary;
  },
  get tertiaryLabel() {
    return colors.onBackdropTertiary;
  },
  get placeholder() {
    return colors.onBackdropSecondary;
  },
  get action() {
    return colors.onBackdrop;
  },
  get destructive() {
    return colors.onBackdropDestructive;
  },
  get separator() {
    return colors.onBackdropSeparator;
  },
  get card() {
    return colors.onBackdropCard;
  },
  row: "transparent",
  get glass() {
    return colors.onBackdropCard;
  },
  get fill() {
    return colors.onBackdropCard;
  },
  scheme: "dark",
};

/** The off track of a switch, which the page's own colour would lose on a wash. */
export function switchOffTrack(ink: Ink): ColorValue {
  return ink.scheme ? colors.onBackdropTrack : colors.separator;
}

export const InkContext = createContext<Ink>(PAGE_INK);

export function useInk() {
  useColorScheme();
  return useContext(InkContext);
}

/** The page's ink over a light or dark category wash, where the page's greys sink. (#2005) */
export function washInk(): Ink {
  return {
    ...PAGE_INK,
    secondaryLabel: colors.washSecondaryLabel,
    tertiaryLabel: colors.washTertiaryLabel,
    placeholder: colors.washPlaceholder,
  };
}

/** For a page that draws a wash: an ink set by its caller already knows that wash. */
export function useWashInk(): Ink {
  const scheme = useColorScheme();
  const page = useContext(InkContext);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the colours resolve per scheme, so the ink is rebuilt when it changes.
  return useMemo(() => (page === PAGE_INK ? washInk() : page), [page, scheme]);
}

/**
 * The wash painted behind a whole-screen card. Android has no blur, so the card's title band is
 * this same wash, fading out, rather than a black rectangle over it.
 */
export const HeaderBackdropContext = createContext<ReactNode>(null);
