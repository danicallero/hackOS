import type { ReactNode } from "react";
import { type ColorValue, type StyleProp, View, type ViewStyle } from "react-native";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { useInk } from "@/components/form-ink";
import { GlassView, type GlassViewProps } from "@/components/glass-view";
import { PressableFeedback, type PressableFeedbackProps } from "@/components/pressable-feedback";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { colors, MIN_TARGET, radius } from "@/theme";

/** The one over the camera, reached with the thumb while the phone is held up. */
export const CAMERA_CONTROL_SIZE = 60;
const ICON_SIZE = 19;
const CAMERA_ICON_SIZE = 23;

/** The circle alone, for a menu's trigger: the menu owns the press (#935). */
export function GlassCircle({
  size = MIN_TARGET,
  colorScheme,
  style,
  ...glass
}: GlassViewProps & { size?: number }) {
  const ink = useInk();
  return (
    <GlassView
      glassEffectStyle="regular"
      isInteractive
      {...glass}
      colorScheme={colorScheme ?? ink.scheme ?? "auto"}
      style={[
        {
          alignItems: "center",
          borderRadius: radius.full,
          height: size,
          justifyContent: "center",
          width: size,
        },
        style,
      ]}
    />
  );
}

export interface IconButtonProps {
  icon?: SymbolViewProps["name"];
  /** Drawn instead of `icon`, for a mark that is not a symbol. */
  children?: ReactNode;
  accessibilityLabel: string;
  accessibilityRole?: PressableFeedbackProps["accessibilityRole"];
  accessibilityState?: PressableFeedbackProps["accessibilityState"];
  tintColor?: ColorValue;
  iconSize?: number;
  size?: number;
  busy?: boolean;
  disabled?: boolean;
  testID?: string;
  onPress: () => void;
}

/** The symbol alone, for a button inside a surface that is already there. */
export function IconButton({
  icon,
  children,
  accessibilityRole = "button",
  accessibilityState,
  tintColor,
  size = MIN_TARGET,
  iconSize = size > MIN_TARGET ? CAMERA_ICON_SIZE : ICON_SIZE,
  busy = false,
  disabled = false,
  onPress,
  ...rest
}: IconButtonProps) {
  const ink = useInk();
  const tint = tintColor ?? ink.label;
  return (
    <PressableFeedback
      {...rest}
      accessibilityRole={accessibilityRole}
      accessibilityState={{ ...accessibilityState, busy }}
      disabled={disabled || busy}
      feedback="opacity"
      focusRadius={radius.full}
      haptic="light"
      onPress={onPress}
      style={{
        alignItems: "center",
        borderRadius: radius.full,
        height: size,
        justifyContent: "center",
        width: size,
      }}
    >
      {busy ? (
        <AppActivityIndicator color={tint} size="small" />
      ) : (
        (children ??
        (icon ? (
          <SymbolView
            accessible={false}
            name={icon}
            size={iconSize}
            tintColor={tint}
            weight="semibold"
          />
        ) : null))
      )}
    </PressableFeedback>
  );
}

/**
 * Every round icon button. `prominent` is the confirm of a sheet; `flat` sits inside a page's
 * content, where glass has nothing to float over.
 */
export function GlassIconButton({
  prominent = false,
  flat = false,
  colorScheme,
  style,
  tintColor,
  ...button
}: IconButtonProps & {
  prominent?: boolean;
  flat?: boolean;
  /** `dark` over the camera, where the fallback without glass would be a white disc. */
  colorScheme?: GlassViewProps["colorScheme"];
  style?: StyleProp<ViewStyle>;
}) {
  const ink = useInk();
  const active = prominent && !button.disabled;
  const onWash = Boolean(ink.scheme);
  const fill = onWash ? colors.onBackdrop : colors.primaryAction;
  const tint = active
    ? onWash
      ? colors.onBackdropInverse
      : colors.primaryActionText
    : (tintColor ?? (colorScheme === "dark" ? colors.onBackdrop : undefined));
  if (flat) {
    return (
      <View
        style={[
          { backgroundColor: onWash ? ink.card : colors.quietAction, borderRadius: radius.full },
          style,
        ]}
      >
        <IconButton {...button} tintColor={tint} />
      </View>
    );
  }
  return (
    <GlassCircle
      colorScheme={colorScheme}
      isInteractive={!button.disabled && !button.busy}
      size={button.size}
      style={style}
      tintColor={active ? fill : undefined}
    >
      <IconButton {...button} tintColor={tint} />
    </GlassCircle>
  );
}
