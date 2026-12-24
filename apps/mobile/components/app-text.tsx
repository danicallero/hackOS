import { Text, type TextProps } from "react-native";
import { useInk } from "@/components/form-ink";
import { colors, type TypeVariant, type } from "@/theme";

type Tone = "primary" | "secondary";

// Keys, not values: Android colors resolve against the scheme when read, so a
// module-scope palette would freeze the launch scheme (see theme/colors.ts).
const TONE_KEY = {
  primary: "label",
  secondary: "secondaryLabel",
} as const;

/** Screens never write a font size. Pass `style` last, for layout only. */
export function AppText({
  variant = "body",
  tone = "primary",
  style,
  ...props
}: TextProps & { variant?: TypeVariant; tone?: Tone }) {
  const ink = useInk();
  const color = (ink.scheme === "dark" ? ink : colors)[TONE_KEY[tone]];
  return <Text {...props} style={[type[variant], { color }, style]} />;
}
