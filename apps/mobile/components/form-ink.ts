import { createContext, type ReactNode, useContext } from "react";
import { type ColorValue, useColorScheme } from "react-native";
import { colors } from "@/theme";

export interface Ink {
  label: ColorValue;
  secondaryLabel: ColorValue;
  tertiaryLabel: ColorValue;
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

/**
 * The wash painted behind a whole-screen card. Android has no blur, so the card's title band is
 * this same wash, fading out, rather than a black rectangle over it.
 */
export const HeaderBackdropContext = createContext<ReactNode>(null);
