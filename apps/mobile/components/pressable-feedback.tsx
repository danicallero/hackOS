import { type ReactNode, type Ref, useState } from "react";
import {
  type ColorValue,
  type GestureResponderEvent,
  Pressable,
  type PressableProps,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useInk } from "@/components/form-ink";
import { type HapticIntent, pressWithHaptic } from "@/lib/haptics";
import {
  colors,
  motion,
  pointer as pointerTokens,
  pressed as pressedTokens,
  radius,
  space,
} from "@/theme";

/**
 * A tap on something that is not a control: the scrim behind a sheet, a full-screen moment, the empty
 * part of a field that focuses it. It shows nothing on purpose; a control is `PressableFeedback`.
 */
export const TapSurface = Pressable;

/** Short of the narrowest page margin, so the highlight never touches the window's edge. */
const ROW_HIGHLIGHT_REACH = space.md;

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** One vocabulary on iOS and Android; Android deliberately gets no Material ripple. */
export type PressFeedback = "row" | "opacity" | "scale" | "circle" | "none";

type PointerHandlers = Pick<PressableProps, "onHoverIn" | "onHoverOut" | "onFocus" | "onBlur">;

/** Hover never fires for touch. Call `clearFocus` on press-in so a click leaves no focus ring. */
export function usePointerState({ disabled }: { disabled?: boolean | null } = {}) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const handlers: PointerHandlers = {
    onHoverIn: () => setHovered(true),
    onHoverOut: () => setHovered(false),
    onFocus: () => setFocused(true),
    onBlur: () => setFocused(false),
  };
  return {
    hovered: !disabled && hovered,
    focusVisible: !disabled && focused,
    handlers,
    clearFocus: () => setFocused(false),
  };
}

export function focusRingStyle(focusRadius: number = radius.control): ViewStyle {
  return {
    borderRadius: focusRadius,
    borderCurve: "continuous",
    outlineColor: colors.accent,
    outlineWidth: pointerTokens.focusRingWidth,
    outlineOffset: pointerTokens.focusRingOffset,
    outlineStyle: "solid",
  };
}

export type PressableFeedbackProps = Omit<PressableProps, "style" | "children"> & {
  feedback?: PressFeedback;
  haptic?: HapticIntent;
  /**
   * `row` only: the row's content starts at its edges, so the highlight reaches past them into the
   * page's margin. Without it the row pads its own content.
   */
  flush?: boolean;
  /** Radius of the focus ring and of the row highlight. */
  focusRadius?: number;
  ref?: Ref<View>;
  /** `circle` only: the color of what is drawn on it, so the highlight shows on any surface. */
  pressTint?: ColorValue;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

export function PressableFeedback({
  feedback = "opacity",
  haptic: hapticIntent,
  flush = false,
  focusRadius = radius.control,
  focusable = true,
  disabled,
  pressTint = colors.label,
  style,
  onPress,
  onPressIn,
  onPressOut,
  onHoverIn,
  onHoverOut,
  onFocus,
  onBlur,
  children,
  ...rest
}: PressableFeedbackProps) {
  const reduceMotion = useReducedMotion();
  const ink = useInk();
  const progress = useSharedValue(0);
  const hover = useSharedValue(0);
  const pointerState = usePointerState({ disabled });
  const ring = pointerState.focusVisible ? focusRingStyle(focusRadius) : null;
  // Reanimated skips every animation under Reduce Motion; a fade is what that setting asks for.
  const hoverTo = (to: 0 | 1) => {
    hover.value = withTiming(to, {
      duration: motion.duration.fast,
      reduceMotion: ReduceMotion.Never,
    });
  };
  const pointerHandlers: PointerHandlers = {
    onHoverIn: (event) => {
      pointerState.handlers.onHoverIn?.(event);
      if (!disabled) hoverTo(1);
      onHoverIn?.(event);
    },
    onHoverOut: (event) => {
      pointerState.handlers.onHoverOut?.(event);
      hoverTo(0);
      onHoverOut?.(event);
    },
    onFocus: (event) => {
      pointerState.handlers.onFocus?.(event);
      onFocus?.(event);
    },
    onBlur: (event) => {
      pointerState.handlers.onBlur?.(event);
      onBlur?.(event);
    },
  };

  const animated = useAnimatedStyle(() => {
    const shrink = reduceMotion ? 0 : progress.value;
    if (feedback === "opacity") {
      return {
        opacity:
          (1 - hover.value * (1 - pointerTokens.hoverOpacity)) *
          (1 - progress.value * (1 - pressedTokens.opacity)),
      };
    }
    if (feedback === "scale") {
      return {
        opacity:
          (1 - hover.value * (1 - pointerTokens.hoverFilledOpacity)) *
          (1 - progress.value * (1 - pressedTokens.filledOpacity)),
        transform: [{ scale: 1 - shrink * (1 - pressedTokens.scale) }],
      };
    }
    if (feedback === "circle") {
      return { transform: [{ scale: 1 - shrink * (1 - pressedTokens.circleScale) }] };
    }
    return {};
  });
  const highlight = useAnimatedStyle(() => ({
    opacity: Math.max(
      hover.value * pointerTokens.circleHighlight,
      progress.value * pressedTokens.circleHighlight,
    ),
  }));

  const animate = (to: 0 | 1) => {
    progress.value = reduceMotion
      ? withTiming(to, { duration: motion.duration.fast, reduceMotion: ReduceMotion.Never })
      : withSpring(to, motion.spring);
  };

  const press = (event: GestureResponderEvent) => {
    if (hapticIntent) pressWithHaptic(hapticIntent, () => onPress?.(event));
    else onPress?.(event);
  };

  const accessibilityState = { disabled: !!disabled, ...rest.accessibilityState };
  // A control at work keeps its full color: faded, it would read as unavailable.
  // Glass disappears under a faded parent, so a circle fades its symbol instead.
  const dimmed = disabled && !accessibilityState.busy && feedback !== "circle";

  if (feedback === "row" || feedback === "none") {
    const highlighted = (pressed: boolean) =>
      feedback === "row" && (pressed || pointerState.hovered);
    const highlightStyle = {
      backgroundColor: ink.fill,
      borderCurve: "continuous",
      borderRadius: focusRadius,
    } as const;
    return (
      <Pressable
        {...rest}
        {...pointerHandlers}
        focusable={focusable}
        accessibilityState={accessibilityState}
        disabled={disabled}
        onPress={press}
        onPressIn={(event) => {
          pointerState.clearFocus();
          onPressIn?.(event);
        }}
        onPressOut={onPressOut}
        style={({ pressed }) => [
          ring,
          dimmed ? { opacity: pressedTokens.disabledOpacity } : null,
          style,
          // Highlight wins over a caller background so surface rows still react; translucent, to keep a wash
          // visible.
          !flush && highlighted(pressed) ? highlightStyle : null,
        ]}
      >
        {flush
          ? ({ pressed }) => (
              <>
                {highlighted(pressed) ? (
                  <View
                    pointerEvents="none"
                    testID="row-highlight"
                    style={[
                      highlightStyle,
                      {
                        bottom: 0,
                        left: -ROW_HIGHLIGHT_REACH,
                        position: "absolute",
                        right: -ROW_HIGHLIGHT_REACH,
                        top: 0,
                      },
                    ]}
                  />
                ) : null}
                {children}
              </>
            )
          : children}
      </Pressable>
    );
  }

  return (
    <AnimatedPressable
      {...rest}
      {...pointerHandlers}
      focusable={focusable}
      accessibilityState={accessibilityState}
      disabled={disabled}
      onPress={press}
      onPressIn={(event) => {
        pointerState.clearFocus();
        animate(1);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        animate(0);
        onPressOut?.(event);
      }}
      style={[style, ring, dimmed ? { opacity: pressedTokens.disabledOpacity } : animated]}
    >
      {children}
      {feedback === "circle" ? (
        <Animated.View
          pointerEvents="none"
          testID="press-highlight"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: pressTint, borderRadius: radius.full },
            highlight,
          ]}
        />
      ) : null}
    </AnimatedPressable>
  );
}
