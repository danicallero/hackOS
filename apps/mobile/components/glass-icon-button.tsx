import type { ReactNode } from "react";
import { type ColorValue, type StyleProp, View, type ViewStyle } from "react-native";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { useInk } from "@/components/form-ink";
import { GlassView, type GlassViewProps } from "@/components/glass-view";
import { PressableFeedback, type PressableFeedbackProps } from "@/components/pressable-feedback";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { colors, MIN_TARGET, pressed, radius } from "@/theme";

/** The one over the camera, reached with the thumb while the phone is held up. */
export const CAMERA_CONTROL_SIZE = 60;
const ICON_SIZE = 19;
const CAMERA_ICON_SIZE = 23;
/** Half of the 8 pt between two circles: a finger on the edge still presses the button. */
const EDGE_SLOP = 4;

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
export function IconButton(button: IconButtonProps) {
  const { tint } = useTint(button.tintColor);
  return (
    <CirclePress {...button} pressTint={tint}>
      <ButtonSymbol {...button} tintColor={tint} />
    </CirclePress>
  );
}

function useTint(tintColor?: ColorValue) {
  const ink = useInk();
  return { ink, tint: tintColor ?? ink.label };
}

/** The press belongs to the whole circle, so the surface is drawn inside it and never around it. */
function CirclePress({
  accessibilityLabel,
  accessibilityRole = "button",
  accessibilityState,
  size = MIN_TARGET,
  busy = false,
  disabled = false,
  testID,
  onPress,
  pressTint,
  style,
  children,
}: IconButtonProps & { pressTint: ColorValue; style?: StyleProp<ViewStyle> }) {
  return (
    <PressableFeedback
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityRole}
      accessibilityState={{ ...accessibilityState, busy }}
      disabled={disabled || busy}
      feedback="circle"
      focusRadius={radius.full}
      haptic="light"
      hitSlop={EDGE_SLOP}
      onPress={onPress}
      pressTint={pressTint}
      testID={testID}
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
    >
      {children}
    </PressableFeedback>
  );
}

function ButtonSymbol({
  icon,
  children,
  size = MIN_TARGET,
  iconSize = size > MIN_TARGET ? CAMERA_ICON_SIZE : ICON_SIZE,
  busy,
  disabled,
  tintColor,
}: IconButtonProps) {
  if (busy) return <AppActivityIndicator color={tintColor} size="small" />;
  return (
    <View testID="button-symbol" style={disabled ? { opacity: pressed.disabledOpacity } : null}>
      {children ??
        (icon ? (
          <SymbolView
            accessible={false}
            name={icon}
            size={iconSize}
            tintColor={tintColor}
            weight="semibold"
          />
        ) : null)}
    </View>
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
  const { ink, tint: ownTint } = useTint(
    tintColor ?? (colorScheme === "dark" ? colors.onBackdrop : undefined),
  );
  const onWash = Boolean(ink.scheme);
  const active = prominent && !button.disabled;
  const activeTint = onWash ? colors.onBackdropInverse : colors.primaryActionText;
  const tint = active ? activeTint : ownTint;
  const symbol = <ButtonSymbol {...button} tintColor={tint} />;
  if (flat) {
    return (
      <CirclePress
        {...button}
        pressTint={tint}
        style={[{ backgroundColor: onWash ? ink.card : colors.quietAction }, style]}
      >
        {symbol}
      </CirclePress>
    );
  }
  return (
    <CirclePress {...button} pressTint={tint} style={style}>
      <GlassCircle
        colorScheme={colorScheme}
        isInteractive={!button.disabled && !button.busy}
        size={button.size}
        tintColor={active ? (onWash ? colors.onBackdrop : colors.primaryAction) : undefined}
      >
        {symbol}
      </GlassCircle>
    </CirclePress>
  );
}
