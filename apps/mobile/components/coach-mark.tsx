import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Platform,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type View as ViewType,
} from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { FullWindowOverlay } from "react-native-screens";
import Svg, { Circle, Defs, Mask, Path, Rect } from "react-native-svg";
import type { CoachMarkName } from "@/lib/coach-mark";
import { useLocale } from "@/lib/i18n";
import { measureTarget, sameRect } from "@/lib/target-frame";
import { useCoachMarkSeen } from "@/lib/use-coach-mark-seen";
import type { WalletRect } from "@/lib/wallet-reveal";
import { colors, radius, space, type } from "@/theme";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER } from "@/theme/dynamic-type";

const ARROW_HEIGHT = 48;
const CALLOUT_WIDTH = 220;

/** UIKit reports no layout event for a bar item, so the hint asks again while it is owed. */
const FOLLOW_MS = 250;
const FADE_IN_DELAY_MS = 400;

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
  const { seen, markSeen } = useCoachMarkSeen(name, userId);
  const [frame, setFrame] = useState<WalletRect | null>(null);

  const [hidden, setHidden] = useState(false);
  const wanted = enabled && seen === false && !hidden;
  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    const follow = () =>
      measureTarget(anchor, barItemLabel, (next) => {
        if (!cancelled) setFrame((current) => (sameRect(current, next) ? current : next));
      });
    follow();
    const timer = setInterval(follow, FOLLOW_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
      setFrame(null);
    };
  }, [wanted, anchor, barItemLabel]);

  const frameShown = wanted && frame !== null;
  const shownAt = useRef<number | null>(null);
  useEffect(() => {
    shownAt.current = frameShown ? Date.now() : null;
  }, [frameShown]);

  /** A press before the hint has faded in did not answer it, so it is still owed. */
  const putAway = useCallback(() => {
    if (shownAt.current !== null && Date.now() - shownAt.current >= FADE_IN_DELAY_MS) markSeen();
  }, [markSeen]);
  /** A focus effect: another screen on top never shows it, and leaving puts it away. */
  const whileFocused = useCallback(() => {
    setHidden(false);
    return () => {
      putAway();
      setHidden(true);
    };
  }, [putAway]);

  return { frame: wanted ? frame : null, putAway, whileFocused, markSeen };
}

const SPOTLIGHT_RING = 4;
const FADE_IN_MS = 250;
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
 * Drawn over the whole window, native bars included, and never in the way: every press goes to what
 * is under it. Only a screen reader acts on the hint itself.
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
  const layer = useRef<ViewType>(null);
  const [origin, setOrigin] = useState({ x: 0, y: 0 });

  const shown = frame !== null;
  useEffect(() => {
    if (!shown) return;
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
  }, [shown, reduceMotion, text, scrim, shaft, head, callout, pulse]);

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
  const hint = (
    <View
      ref={layer}
      onLayout={() =>
        layer.current?.measureInWindow((x, y) =>
          setOrigin((current) => (current.x === x && current.y === y ? current : { x, y })),
        )
      }
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
    >
      <View
        accessible
        accessibilityViewIsModal
        accessibilityRole="button"
        accessibilityLabel={text}
        accessibilityActions={[{ name: "activate" }, { name: "dismiss", label: t("dismiss") }]}
        onAccessibilityAction={({ nativeEvent }) =>
          nativeEvent.actionName === "dismiss" ? onDismiss() : onTargetPress()
        }
        onAccessibilityTap={onTargetPress}
        onAccessibilityEscape={onDismiss}
        style={{
          height: window.height,
          left: -origin.x,
          position: "absolute",
          top: -origin.y,
          width: window.width,
        }}
        testID="coach-mark"
      >
        <Animated.View style={[{ flex: 1 }, scrimStyle]}>
          <Svg width={window.width} height={window.height}>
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
          <Animated.View
            testID="coach-mark-ring"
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
          <View style={{ left: 0, position: "absolute", top: 0 }}>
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
          <Animated.View
            testID="coach-mark-callout"
            style={[
              {
                backgroundColor: colors.surface,
                borderCurve: "continuous",
                borderRadius: radius.container,
                left: calloutLeft,
                padding: space.md,
                position: "absolute",
                top: startY + space.xs,
                width: calloutWidth,
              },
              calloutStyle,
            ]}
          >
            <Text
              maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
              style={[type.headline, { color: colors.label, textAlign: "center" }]}
            >
              {text}
            </Text>
          </Animated.View>
        </Animated.View>
      </View>
    </View>
  );
  // A native bar is drawn over the screen, so on iOS the hint goes over the window.
  return Platform.OS === "ios" ? <FullWindowOverlay>{hint}</FullWindowOverlay> : hint;
}
