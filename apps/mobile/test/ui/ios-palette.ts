import type * as ColorsModule from "@/theme/colors";
import type { Palette, Scheme } from "./android-palette";

const { colors } = jest.requireActual<typeof ColorsModule>("@/theme/colors");

/** UIKit's own colours: the greys as Apple publishes them, the hues as iOS 27 draws them. */
const UIKIT: Record<string, Record<Scheme, string>> = {
  label: { light: "#000000", dark: "#ffffff" },
  secondaryLabel: { light: "rgba(60, 60, 67, 0.6)", dark: "rgba(235, 235, 245, 0.6)" },
  tertiaryLabel: { light: "rgba(60, 60, 67, 0.3)", dark: "rgba(235, 235, 245, 0.3)" },
  separator: { light: "rgba(60, 60, 67, 0.29)", dark: "rgba(84, 84, 88, 0.6)" },
  tertiarySystemFill: { light: "rgba(118, 118, 128, 0.12)", dark: "rgba(118, 118, 128, 0.24)" },
  quaternarySystemFill: { light: "rgba(116, 116, 128, 0.08)", dark: "rgba(116, 116, 128, 0.18)" },
  systemGroupedBackground: { light: "#f2f2f7", dark: "#000000" },
  secondarySystemGroupedBackground: { light: "#ffffff", dark: "#1c1c1e" },
  tertiarySystemGroupedBackground: { light: "#f2f2f7", dark: "#2c2c2e" },
  systemBlue: { light: "#0088ff", dark: "#0091ff" },
  systemRed: { light: "#ff383c", dark: "#ff4245" },
  systemPurple: { light: "#cb30e0", dark: "#db34f2" },
};

export function iosColor(token: keyof Palette, scheme: Scheme): string {
  const value: unknown = colors[token];
  if (typeof value === "string") return value;
  const { dynamic, semantic } = value as {
    dynamic?: Record<Scheme, string>;
    semantic?: string[];
  };
  const color = dynamic?.[scheme] ?? UIKIT[semantic?.[0] ?? ""]?.[scheme];
  if (!color) throw new Error(`${token} has no published value here: ${JSON.stringify(value)}`);
  return color;
}
