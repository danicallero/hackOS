import { type RefObject, useCallback, useEffect, useState } from "react";
import {
  AccessibilityInfo,
  Modal,
  useWindowDimensions,
  View,
  type View as ViewType,
} from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, Mask, Path, Rect } from "react-native-svg";
import { PressableFeedback } from "@/components/pressable-feedback";
import { type CoachMarkName, hasSeenCoachMark, markCoachMarkSeen } from "@/lib/coach-mark";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import type { WalletRect } from "@/lib/wallet-reveal";
import FoldRegion from "@/modules/fold-region";
import { colors, space, type } from "@/theme";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER } from "@/theme/dynamic-type";

const ARROW_HEIGHT = 48;
const CALLOUT_WIDTH = 220;

/**
 * Whether this device still owes the person the hint, and where its target is on screen. A native
 * navigation-bar item has no view to measure, so its accessibility label finds it instead.
 */
export function useCoachMark({
  name,
  userId,
  enabled,
  anchor,
  barItemLabel,
}: {
  name: CoachMarkName;
  userId: number | null | undefined;
  enabled: boolean;
  anchor: RefObject<ViewType | null>;
  barItemLabel: string;
}) {
  const [seen, setSeen] = useState<boolean | null>(null);
  const [frame, setFrame] = useState<WalletRect | null>(null);

  useEffect(() => {
    if (userId == null) return;
    let cancelled = false;
    void hasSeenCoachMark(name)
      .then((value) => !cancelled && setSeen(value))
      .catch(() => !cancelled && setSeen(true));
    return () => {
      cancelled = true;
    };
  }, [name, userId]);

  const [hidden, setHidden] = useState(false);
  const wanted = enabled && seen === false && !hidden;
  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    const found = (next: WalletRect | null) => {
      if (!cancelled && next?.width && next.height) setFrame(next);
    };
    if (anchor.current) {
      anchor.current.measureInWindow((x, y, width, height) => found({ x, y, width, height }));
    } else {
      void FoldRegion?.barItemFrame?.(barItemLabel)
        .then(found)
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [wanted, anchor, barItemLabel]);

  /** Hides it for this visit only; it comes back the next time the tab is shown. */
  const hide = useCallback(() => {
    setHidden(true);
    setFrame(null);
  }, []);
  const rearm = useCallback(() => setHidden(false), []);
  /** The target was used: the hint has done its job on this device until the next sign-in. */
  const markSeen = useCallback(() => {
    setSeen(true);
    setFrame(null);
    void markCoachMarkSeen(name).catch(() => undefined);
  }, [name]);

  return { frame: wanted ? frame : null, hide, rearm, markSeen };
}

const SPOTLIGHT_RING = 4;
const FADE_IN_DELAY_MS = 400;
const FADE_IN_MS = 250;
const FADE_OUT_MS = 120;
const CALLOUT_DELAY_MS = FADE_IN_DELAY_MS + FADE_IN_MS;
const SHAFT_DELAY_MS = CALLOUT_DELAY_MS + FADE_IN_MS;
const SHAFT_MS = 600;
const HEAD_MS = 200;
const HEAD_LENGTH = 23;
const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Length of a cubic Bezier by sampling, so the dash animation lands exactly on the end. */
export function bezierLength(
  [x0, y0]: [number, number],
  [x1, y1]: [number, number],
  [x2, y2]: [number, number],
  [x3, y3]: [number, number],
  steps = 24,
): number {
  let length = 0;
  let px = x0;
  let py = y0;
  for (let i = 1; i <= steps; i++) {
    const u = i / steps;
    const v = 1 - u;
    const x = v ** 3 * x0 + 3 * v * v * u * x1 + 3 * v * u * u * x2 + u ** 3 * x3;
    const y = v ** 3 * y0 + 3 * v * v * u * y1 + 3 * v * u * u * y2 + u ** 3 * y3;
    length += Math.hypot(x - px, y - py);
    px = x;
    py = y;
  }
  return length;
}

/**
 * A hint over the screen: it dims except for a circle around the target, a curved arrow points at
 * it and a short callout says what it does. Tapping the dimmed area dismisses; tapping the lit
 * target does what the target does.
 */
export function CoachMark({
  frame,
  text,
  onDismiss,
  onTargetPress,
}: {
  frame: WalletRect | null;
  text: string;
  onDismiss: () => void;
  onTargetPress: () => void;
}) {
  const { t } = useLocale();
  const window = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const scrim = useSharedValue(0);
  const shaft = useSharedValue(0);
  const head = useSharedValue(0);
  const callout = useSharedValue(0);
  const pulse = useSharedValue(0);

  useEffect(() => {
    if (!frame) return;
    AccessibilityInfo.announceForAccessibility(text);
    if (reduceMotion) {
      scrim.value = 1;
      shaft.value = 1;
      head.value = 1;
      callout.value = 1;
      return;
    }
    scrim.value = withDelay(FADE_IN_DELAY_MS, withTiming(1, { duration: FADE_IN_MS }));
    callout.value = withDelay(CALLOUT_DELAY_MS, withTiming(1, { duration: FADE_IN_MS }));
    // The shaft is drawn from the callout towards the button, then the head is stroked in.
    shaft.value = withDelay(
      SHAFT_DELAY_MS,
      withTiming(1, { duration: SHAFT_MS, easing: Easing.out(Easing.cubic) }),
    );
    head.value = withDelay(SHAFT_DELAY_MS + SHAFT_MS, withTiming(1, { duration: HEAD_MS }));
    pulse.value = withDelay(
      FADE_IN_DELAY_MS + FADE_IN_MS,
      withRepeat(withTiming(1, { duration: 1100 }), -1, true),
    );
    return () => {
      cancelAnimation(pulse);
      scrim.value = 0;
      shaft.value = 0;
      head.value = 0;
      callout.value = 0;
      pulse.value = 0;
    };
  }, [frame, reduceMotion, text, scrim, shaft, head, callout, pulse]);

  const scrimStyle = useAnimatedStyle(() => ({ opacity: scrim.value }));
  const ringStyle = useAnimatedStyle(() => ({
    opacity: 1 - pulse.value * 0.5,
    transform: [{ scale: 1 + pulse.value * 0.12 }],
  }));
  const shaftLength = useSharedValue(1);
  const shaftProps = useAnimatedProps(() => ({
    strokeDashoffset: shaftLength.value * (1 - shaft.value),
  }));
  const headProps = useAnimatedProps(() => ({
    strokeDashoffset: HEAD_LENGTH * (1 - head.value),
  }));
  const calloutStyle = useAnimatedStyle(() => ({ opacity: callout.value }));

  if (!frame) return null;
  const diameter = Math.max(frame.width, frame.height) + SPOTLIGHT_RING * 2;
  const centerX = frame.x + frame.width / 2;
  const centerY = frame.y + frame.height / 2;
  const spot = { x: centerX - diameter / 2, y: centerY - diameter / 2 };
  const below = spot.y + diameter;
  const calloutWidth = Math.min(CALLOUT_WIDTH, window.width - space.lg * 2);
  const calloutLeft = Math.max(
    space.lg,
    Math.min(centerX - calloutWidth / 2, window.width - calloutWidth - space.lg),
  );
  const arrowTop = below + space.xs;
  const startX = calloutLeft + calloutWidth / 2;
  const startY = arrowTop + ARROW_HEIGHT;
  const tipY = arrowTop + 2;
  const shaftControls = [
    [startX, arrowTop + ARROW_HEIGHT / 3],
    [centerX, arrowTop + ARROW_HEIGHT / 1.5],
  ] as const;
  const length = bezierLength(
    [startX, startY],
    [...shaftControls[0]],
    [...shaftControls[1]],
    [centerX, tipY],
  );
  shaftLength.value = length;
  const fadeOut = (then: () => void) => {
    void haptic("light");
    if (reduceMotion) return then();
    scrim.value = withTiming(0, { duration: FADE_OUT_MS }, (finished) => {
      if (finished) runOnJS(then)();
    });
  };

  return (
    <Modal transparent animationType="none" visible onRequestClose={onDismiss}>
      <View
        accessibilityViewIsModal
        accessibilityActions={[{ name: "dismiss", label: t("dismiss") }]}
        onAccessibilityAction={onDismiss}
        style={{ flex: 1 }}
        testID="coach-mark"
      >
        <Animated.View style={[{ flex: 1 }, scrimStyle]}>
          <Svg width={window.width} height={window.height} pointerEvents="none">
            <Defs>
              <Mask id="spotlight">
                <Rect width={window.width} height={window.height} fill="white" />
                <Circle cx={centerX} cy={centerY} r={diameter / 2} fill="black" />
              </Mask>
            </Defs>
            <Rect
              width={window.width}
              height={window.height}
              fill={colors.coachScrim}
              mask="url(#spotlight)"
            />
          </Svg>
          <PressableFeedback
            feedback="none"
            testID="coach-mark-scrim"
            accessible={false}
            importantForAccessibility="no"
            onPress={() => fadeOut(onDismiss)}
            style={{ bottom: 0, left: 0, position: "absolute", right: 0, top: 0 }}
          />
          <Animated.View
            pointerEvents="none"
            style={[
              {
                borderColor: colors.accentText,
                borderRadius: diameter / 2,
                borderWidth: 2,
                height: diameter,
                left: spot.x,
                position: "absolute",
                top: spot.y,
                width: diameter,
              },
              ringStyle,
            ]}
          />
          <PressableFeedback
            feedback="none"
            testID="coach-mark-target"
            accessibilityRole="button"
            accessibilityLabel={text}
            onPress={onTargetPress}
            style={{
              borderRadius: diameter / 2,
              height: diameter,
              left: spot.x,
              position: "absolute",
              top: spot.y,
              width: diameter,
            }}
          />
          <View pointerEvents="none" style={{ left: 0, position: "absolute", top: 0 }}>
            <Svg width={window.width} height={startY + space.xs}>
              <AnimatedPath
                testID="coach-mark-shaft"
                d={`M ${startX} ${startY} C ${shaftControls[0][0]} ${shaftControls[0][1]}, ${shaftControls[1][0]} ${shaftControls[1][1]}, ${centerX} ${tipY}`}
                fill="none"
                stroke={colors.accentText}
                strokeDasharray={[length, length]}
                strokeLinecap="round"
                strokeWidth={2.5}
                animatedProps={shaftProps}
              />
              <AnimatedPath
                testID="coach-mark-head"
                d={`M ${centerX - 7} ${tipY + 9} L ${centerX} ${tipY} L ${centerX + 7} ${tipY + 9}`}
                fill="none"
                stroke={colors.accentText}
                strokeDasharray={[HEAD_LENGTH, HEAD_LENGTH]}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2.5}
                animatedProps={headProps}
              />
            </Svg>
          </View>
          <Animated.Text
            accessibilityLiveRegion="polite"
            maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
            pointerEvents="none"
            style={[
              type.headline,
              {
                color: colors.accentText,
                left: calloutLeft,
                position: "absolute",
                textAlign: "center",
                top: startY + space.xs,
                width: calloutWidth,
              },
              calloutStyle,
            ]}
          >
            {text}
          </Animated.Text>
        </Animated.View>
      </View>
    </Modal>
  );
}
