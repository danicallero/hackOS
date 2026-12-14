import { Text, type TextProps } from "react-native";
import { useInk } from "@/components/form-ink";
import { colors, type TypeVariant, type } from "@/theme";

type Tone = "primary" | "secondary" | "accent" | "destructive";

// Keys, not values: Android colors resolve against the scheme when read, so a
// module-scope palette would freeze the launch scheme (see theme/colors.ts).
const TONE_KEY = {
  primary: "label",
  secondary: "secondaryLabel",
  accent: "interactiveText",
  destructive: "destructive",
} as const;

/**
 * The app's text. `variant` picks a step of the Apple ramp (`theme/tokens.ts`)
 * and `tone` a semantic label color, so screens never write a font size.
 * Scales with Dynamic Type; pass `style` last for layout only.
 */
export function AppText({
  variant = "body",
  tone = "primary",
  style,
  ...props
}: TextProps & { variant?: TypeVariant; tone?: Tone }) {
  const ink = useInk();
  // On a painted backdrop the plain label tones follow its ink; accent and destructive stay semantic.
  const onBackdrop = ink.scheme === "dark";
  const color =
    onBackdrop && tone === "primary"
      ? ink.label
      : onBackdrop && tone === "secondary"
        ? ink.secondaryLabel
        : colors[TONE_KEY[tone]];
  return <Text {...props} style={[type[variant], { color }, style]} />;
}
