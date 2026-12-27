import type { ReactNode } from "react";
import { type ColorValue, type StyleProp, View, type ViewStyle } from "react-native";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { useInk } from "@/components/form-ink";
import { useGlassBackdrop } from "@/components/glass-backdrop";
import {
  GlassView,
  type GlassViewProps,
  isRealLiquidGlassAvailable,
} from "@/components/glass-view";
import {
  PressableFeedback,
  type PressableFeedbackProps,
  type PressFeedback,
} from "@/components/pressable-feedback";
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
  const realGlass = isRealLiquidGlassAvailable();
  return (
    <CirclePress {...button} feedback={realGlass ? "opacity" : "circle"} pressTint={tint}>
      <ButtonSymbol {...button} fades={!realGlass} tintColor={tint} />
    </CirclePress>
  );
}

function useTint(tintColor?: ColorValue) {
  const ink = useInk();
  return { ink, tint: tintColor ?? ink.label };
}

function CirclePress({
  accessibilityLabel,
  accessibilityRole = "button",
  accessibilityState,
  size = MIN_TARGET,
  busy = false,
  disabled = false,
  testID,
  onPress,
  feedback,
  pressTint,
  style,
  children,
}: IconButtonProps & {
  feedback: PressFeedback;
  pressTint: ColorValue;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <PressableFeedback
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityRole}
      accessibilityState={{ ...accessibilityState, busy }}
      disabled={disabled || busy}
      feedback={feedback}
      focusRadius={radius.full}
      haptic="light"
      hitSlop={Math.max(EDGE_SLOP, (MIN_TARGET - size) / 2)}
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
  fades,
}: IconButtonProps & {
  /** A `circle` press leaves the fading to the symbol; the others fade by themselves. */
  fades: boolean;
}) {
  if (busy) return <AppActivityIndicator color={tintColor} size="small" />;
  return (
    <View
      testID="button-symbol"
      style={disabled && fades ? { opacity: pressed.disabledOpacity } : null}
    >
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
 * Every round icon button. `prominent` is the confirm of a sheet, tinted glass off a wash and
 * clear on one; `flat` sits inside a page's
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
  const backdrop = useGlassBackdrop();
  const filled = prominent && !button.disabled && !onWash;
  const tint = filled ? colors.primaryActionText : ownTint;
  const realGlass = isRealLiquidGlassAvailable();
  const symbol = <ButtonSymbol {...button} fades={!realGlass} tintColor={tint} />;
  // An opaque disc on a wash is a black hole in it.
  const noGlassOnWash = onWash && !realGlass && !backdrop;
  if (flat || noGlassOnWash) {
    return (
      <CirclePress
        {...button}
        feedback={realGlass ? "opacity" : "circle"}
        pressTint={tint}
        style={[{ backgroundColor: ink.card }, style]}
      >
        {symbol}
      </CirclePress>
    );
  }
  const glass = {
    colorScheme,
    isInteractive: !button.disabled && !button.busy,
    size: button.size,
    tintColor: filled ? colors.primaryAction : undefined,
  };
  // R040: the system moves and lights real glass, so nothing of ours is drawn over or around it.
  if (realGlass) {
    return (
      <GlassCircle {...glass} style={style}>
        <CirclePress {...button} feedback="none" pressTint={tint}>
          {symbol}
        </CirclePress>
      </GlassCircle>
    );
  }
  return (
    <CirclePress {...button} feedback="circle" pressTint={tint} style={style}>
      <GlassCircle {...glass}>{symbol}</GlassCircle>
    </CirclePress>
  );
}
