import { createContext, type ReactNode, useContext } from "react";
import type { ColorValue } from "react-native";
import { colors } from "@/theme";

/** What text and cards are painted with, so a form on a dark backdrop reads in either appearance. */
export interface Ink {
  label: ColorValue;
  secondaryLabel: ColorValue;
  tertiaryLabel: ColorValue;
  separator: ColorValue;
  /** A grouped card, a swipeable row inside one, and the creator's translucent card. */
  card: ColorValue;
  row: ColorValue;
  glass: ColorValue;
  /** Set for native controls that take a scheme of their own. */
  scheme?: "dark";
  /** The wash a sheet opened from this form lays over its glass. */
  sheetTint?: string;
}

export const PAGE_INK: Ink = {
  label: colors.label,
  secondaryLabel: colors.secondaryLabel,
  tertiaryLabel: colors.tertiaryLabel,
  separator: colors.separator,
  card: colors.surface,
  row: colors.surface,
  glass: colors.glassCard,
};

/** White on the category's dark backdrop. */
export const BACKDROP_INK: Ink = {
  label: colors.onBackdrop,
  secondaryLabel: colors.onBackdropSecondary,
  tertiaryLabel: colors.onBackdropTertiary,
  separator: colors.onBackdropSeparator,
  card: colors.onBackdropCard,
  row: "transparent",
  glass: colors.onBackdropCard,
  scheme: "dark",
};

export const InkContext = createContext<Ink>(PAGE_INK);
export const useInk = () => useContext(InkContext);

/**
 * The wash painted behind a whole-screen card. Android has no blur, so the card's title band is
 * this same wash, fading out, rather than a black rectangle over it.
 */
export const HeaderBackdropContext = createContext<ReactNode>(null);
