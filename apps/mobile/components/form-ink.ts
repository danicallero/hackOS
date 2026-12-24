import { createContext, type ReactNode, useContext } from "react";
import type { ColorValue } from "react-native";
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
  /** Set for native controls that take a scheme of their own. */
  scheme?: "dark";
  /** The wash a sheet opened from this form lays over its glass. */
  sheetTint?: string;
}

export const PAGE_INK: Ink = {
  label: colors.label,
  secondaryLabel: colors.secondaryLabel,
  tertiaryLabel: colors.tertiaryLabel,
  action: colors.interactiveText,
  destructive: colors.destructiveText,
  separator: colors.separator,
  card: colors.surface,
  row: colors.surface,
  glass: colors.glassCard,
};

export const BACKDROP_INK: Ink = {
  label: colors.onBackdrop,
  secondaryLabel: colors.onBackdropSecondary,
  tertiaryLabel: colors.onBackdropTertiary,
  action: colors.onBackdrop,
  destructive: colors.onBackdropDestructive,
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
