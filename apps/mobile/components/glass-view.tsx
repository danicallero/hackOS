import { GlassView as ExpoGlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import type { ComponentProps } from "react";
import { type ColorSchemeName, Platform, useColorScheme, View } from "react-native";
import { colors } from "@/theme/colors";

export type GlassViewProps = ComponentProps<typeof ExpoGlassView>;

type GlassColorScheme = NonNullable<GlassViewProps["colorScheme"]>;

/** Resolve the fallback surface without letting Android dynamic colors ignore an explicit scheme. */
export function glassFallbackSurface(colorScheme: GlassColorScheme, systemScheme: ColorSchemeName) {
  if (colorScheme === "dark") return colors.glassDarkSurface;
  if (colorScheme === "light") return colors.glassLightSurface;
  return systemScheme === "dark" ? colors.elevatedSurface : colors.surface;
}

/**
 * True only where native Liquid Glass renders; for screens that need a different layout elsewhere.
 */
export function isRealLiquidGlassAvailable(): boolean {
  return (Platform.OS === "ios" || Platform.OS === "macos") && isLiquidGlassAvailable();
}

/**
 * `expo-glass-effect` renders a background-less View on Android and iOS < 26, which would make
 * floating controls invisible: both get an opaque surface with a soft shadow.
 */
export function GlassView({
  colorScheme = "auto",
  glassEffectStyle: _glassEffectStyle,
  isInteractive: _isInteractive,
  tintColor,
  style,
  ...viewProps
}: GlassViewProps) {
  const systemScheme = useColorScheme();
  if ((Platform.OS === "ios" || Platform.OS === "macos") && isLiquidGlassAvailable()) {
    return (
      <ExpoGlassView
        colorScheme={colorScheme}
        glassEffectStyle={_glassEffectStyle}
        isInteractive={_isInteractive}
        tintColor={tintColor}
        style={style}
        {...viewProps}
      />
    );
  }
  const background = tintColor ?? glassFallbackSurface(colorScheme, systemScheme);
  return (
    <View
      {...viewProps}
      style={[
        {
          backgroundColor: background,
          boxShadow: colors.controlShadow,
        },
        style,
      ]}
    />
  );
}
