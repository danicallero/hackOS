import { BlurView } from "expo-blur";
import { StatusBar } from "expo-status-bar";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Modal, Platform, Text, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AdaptiveFrame } from "@/components/adaptive-frame";
import { GlassView, isRealLiquidGlassAvailable } from "@/components/glass-view";
import { AndroidStatusBarScrim } from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { haptic } from "@/lib/haptics";
import { useSideRegion } from "@/lib/side-region";
import { isPadIdiom } from "@/lib/tabs";
import { useSideInsets } from "@/lib/vertical-bar-edge";
import {
  ACCOUNT_WALLET_BUTTON_SIZE,
  accountWalletChrome,
  FLIGHT_CORNER_RADIUS,
  toolbarWalletRect,
  WALLET_CLOSE_MS,
  WALLET_OPEN_SPRING,
  type WalletRect,
  walletCardFrame,
  walletDragDismisses,
  walletDragScale,
} from "@/lib/wallet-reveal";
import FoldRegion from "@/modules/fold-region";
import { colors } from "@/theme/colors";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER } from "@/theme/dynamic-type";
import { SCREEN_TITLE } from "@/theme/screen-title";
import { space } from "@/theme/tokens";

const AnimatedBlurView = Animated.createAnimatedComponent(BlurView);

export type RevealController = ReturnType<typeof useReveal>;
export type AccountWalletController = RevealController;

/**
 * H28: a surface opens out of the button that asked for it and folds back into it (the wallet,
 * My queue). Attach `anchor` to that button; a native toolbar item has no view to measure, so
 * its accessibility `label` finds it and its screen passes the overlay the rect instead.
 */
export function useReveal(label: string) {
  const [open, setOpen] = useState(false);
  const [origin, setOrigin] = useState<WalletRect | null>(null);
  const anchor = useRef<View>(null);

  const show = useCallback(() => {
    void haptic("light");
    setOrigin(null);
    if (anchor.current) {
      anchor.current.measureInWindow((x, y, width, height) => {
        if (width && height) setOrigin({ x, y, width, height });
      });
    } else {
      // A native toolbar item cannot be measured from React.
      void FoldRegion?.barItemFrame?.(label)
        .then((frame) => frame && setOrigin(frame))
        .catch(() => undefined);
    }
    setOpen(true);
  }, [label]);
  const close = useCallback(() => {
    void haptic("light");
    setOpen(false);
  }, []);

  return { open, origin, anchor, show, close };
}

export function useToolbarRevealButton() {
  const side = useSideRegion();
  return (Boolean(side.edge) || isPadIdiom()) && isRealLiquidGlassAvailable();
}

/**
 * A page over the whole display, tab and navigation bars included. A card grows from the button
 * into the page while it comes into focus; closing plays it back. The page keeps its final layout
 * and is told how far down it starts, clear of the floating close circle (H28).
 */
export function RevealOverlay({
  reveal: wallet,
  testID,
  closeLabel,
  dark = false,
  pullToClose = false,
  trailingClose = false,
  title,
  toolbar,
  accessory,
  children,
}: {
  reveal: RevealController;
  /** Prefix of the test ids: `<testID>-reveal`, `<testID>-close-frame`, `<testID>-close`. */
  testID: string;
  closeLabel: string;
  /** The page is painted dark in either appearance. */
  dark?: boolean;
  pullToClose?: boolean;
  /** A fixed title on the circles' line, leading; the page scrolls under it. */
  title?: string;
  /** Both circles trail: the accessory, then the close circle right-most. */
  trailingClose?: boolean;
  /** The native toolbar item the opening button is, when it is one. */
  toolbar?: { edge: "left" | "right"; trailing?: number };
  /** A control on the close circle's line, at the opposite edge. */
  accessory?: ReactNode;
  children: (contentTopInset: number) => ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  const screen = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const progress = useSharedValue(0);
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const [present, setPresent] = useState(false);
  const [shown, setShown] = useState(false);
  const accountToolbar = useToolbarRevealButton();
  const { open, close } = wallet;
  if (open && !present) setPresent(true);

  useEffect(() => {
    if (!present) return;
    const dismiss = () => {
      setPresent(false);
      setShown(false);
      dragX.value = 0;
      dragY.value = 0;
    };
    if (reduceMotion) {
      progress.value = 1;
      if (!open) dismiss();
    } else if (!open) {
      const timing = { duration: WALLET_CLOSE_MS, easing: Easing.inOut(Easing.cubic) };
      dragX.value = withTiming(0, timing);
      dragY.value = withTiming(0, timing);
      progress.value = withTiming(0, timing, (finished) => {
        if (finished) runOnJS(dismiss)();
      });
    } else if (shown) {
      // Waits for the modal to be on screen, or the first frames are lost.
      progress.value = withSpring(1, WALLET_OPEN_SPRING);
    }
  }, [open, present, shown, reduceMotion, progress, dragX, dragY]);

  const place = toolbar ?? (accountToolbar ? { edge: "right" as const } : null);
  const side = useSideInsets();
  const origin =
    wallet.origin ??
    toolbarWalletRect({
      screenWidth: screen.width,
      safeAreaTop: insets.top,
      side,
      edge: place?.edge ?? "right",
      trailing: place && "trailing" in place ? place.trailing : 0,
    });
  // H55: beside a trailing side column the X stands in it, where the button that opened it was.
  const closeInColumn = trailingClose && side.right > 0;
  const closeLeft = closeInColumn
    ? toolbarWalletRect({ screenWidth: screen.width, safeAreaTop: insets.top, edge: "right", side })
        .x
    : trailingClose
      ? screen.width - 16 - side.right - ACCOUNT_WALLET_BUTTON_SIZE
      : toolbarWalletRect({
          screenWidth: screen.width,
          safeAreaTop: insets.top,
          edge: "left",
          side: side.left > 0 ? side : undefined,
        }).x;
  const closeTop = origin.y + (origin.height - ACCOUNT_WALLET_BUTTON_SIZE) / 2;
  const size = { width: screen.width, height: screen.height };

  const pull = Gesture.Pan()
    .enabled(pullToClose)
    .activeOffsetY(12)
    .failOffsetY(-12)
    .failOffsetX([-20, 20])
    .onUpdate((event) => {
      dragX.value = event.translationX;
      dragY.value = Math.max(0, event.translationY);
    })
    .onEnd((event) => {
      if (walletDragDismisses(event.translationY, event.velocityY)) {
        runOnJS(close)();
        return;
      }
      dragX.value = withSpring(0, WALLET_OPEN_SPRING);
      dragY.value = withSpring(0, WALLET_OPEN_SPRING);
    });
  const dragTransform = () => {
    "worklet";
    return [
      { translateX: dragX.value },
      { translateY: dragY.value },
      { scale: walletDragScale(dragY.value, screen.height) },
    ];
  };
  const pulledStyle = useAnimatedStyle(() => ({ transform: dragTransform() }));
  const scrimStyle = useAnimatedStyle(() => ({
    opacity: 0.25 * progress.value * (1 - Math.min(1, dragY.value / screen.height)),
  }));
  const cardStyle = useAnimatedStyle(() => {
    const frame = walletCardFrame(progress.value, origin, size);
    const borderRadius = dragY.value > 0 ? FLIGHT_CORNER_RADIUS : frame.card.borderRadius;
    return { ...frame.card, borderRadius, opacity: frame.presence, transform: dragTransform() };
  });
  const stageStyle = useAnimatedStyle(() => ({
    opacity: walletCardFrame(progress.value, origin, size).stage,
  }));
  const contentStyle = useAnimatedStyle(() => {
    const { left, top, scale, opacity } = walletCardFrame(progress.value, origin, size).content;
    return { left, top, opacity, transform: [{ scale }] };
  });
  const chromeStyle = useAnimatedStyle(() => ({
    transform: [{ scale: Math.max(0.01, Math.min(1, (progress.value - 0.5) * 2)) }],
  }));
  const titleStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, Math.min(1, (progress.value - 0.6) * 2.5)),
  }));
  const blurProps = useAnimatedProps(() => ({
    intensity: walletCardFrame(progress.value, origin, size).blur,
  }));

  if (!present) return null;
  const chrome = accountWalletChrome(insets.top);
  return (
    <Modal
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={["portrait", "landscape"]}
      animationType={reduceMotion ? "fade" : "none"}
      onShow={() => setShown(true)}
      onRequestClose={close}
    >
      {/* A modal is its own native hierarchy: gestures need a root inside it. */}
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View
          pointerEvents="none"
          style={[fill, { backgroundColor: colors.passInk }, scrimStyle]}
        />
        <GestureDetector gesture={pull}>
          <Animated.View
            style={[
              {
                backgroundColor: colors.background,
                borderCurve: "continuous",
                overflow: "hidden",
                position: "absolute",
              },
              cardStyle,
            ]}
          >
            {dark ? (
              <Animated.View style={[fill, { backgroundColor: colors.stage }, stageStyle]} />
            ) : null}
            <Animated.View
              style={[
                { height: screen.height, position: "absolute", width: screen.width },
                contentStyle,
              ]}
            >
              <AdaptiveFrame background={dark ? "transparent" : undefined}>
                <View testID={`${testID}-reveal`} style={{ flex: 1 }}>
                  <StatusBar style={dark ? "light" : "auto"} />
                  {children(chrome.walletContentTop)}
                  <AndroidStatusBarScrim color={dark ? colors.stage : colors.background} />
                </View>
              </AdaptiveFrame>
            </Animated.View>
            {Platform.OS === "ios" && !reduceMotion ? (
              <AnimatedBlurView pointerEvents="none" animatedProps={blurProps} style={fill} />
            ) : null}
          </Animated.View>
        </GestureDetector>
        <Animated.View pointerEvents="box-none" style={[fill, pulledStyle]}>
          {/* Outside the fading card: liquid glass does not render under a parent's opacity. */}
          <Animated.View
            testID={`${testID}-close-frame`}
            style={[{ left: closeLeft, position: "absolute", top: closeTop }, chromeStyle]}
          >
            <WalletCircle
              testID={`${testID}-close`}
              symbol="xmark"
              label={closeLabel}
              dark={dark}
              onPress={close}
            />
          </Animated.View>
          {title ? (
            <Animated.View
              testID={`${testID}-title-frame`}
              pointerEvents="none"
              style={[
                {
                  height: ACCOUNT_WALLET_BUTTON_SIZE,
                  justifyContent: "center",
                  left: 16 + side.left,
                  position: "absolute",
                  right: 16 + side.right + 2 * ACCOUNT_WALLET_BUTTON_SIZE + 2 * space.sm,
                  top: closeTop,
                },
                titleStyle,
              ]}
            >
              <Text
                accessibilityRole="header"
                maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
                numberOfLines={1}
                style={{ color: colors.label, ...SCREEN_TITLE }}
              >
                {title}
              </Text>
            </Animated.View>
          ) : null}
          {accessory ? (
            <Animated.View
              testID={`${testID}-accessory-frame`}
              style={[
                {
                  maxWidth: "60%",
                  position: "absolute",
                  right:
                    16 +
                    side.right +
                    (trailingClose && !closeInColumn ? ACCOUNT_WALLET_BUTTON_SIZE + space.sm : 0),
                  // On one line with the close control, wherever the open button stood.
                  top: side.left > 0 || side.right > 0 ? chrome.buttonTop : closeTop,
                },
                chromeStyle,
              ]}
            >
              {accessory}
            </Animated.View>
          ) : null}
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

export function WalletCircle({
  dark = false,
  expanded,
  label,
  onPress,
  symbol,
  symbolSize = 19,
  testID,
}: {
  dark?: boolean;
  expanded?: boolean;
  label: string;
  onPress: () => void;
  symbol: SymbolViewProps["name"];
  /** A circled glyph draws well inside its point size: this lets it match the system bar's items. */
  symbolSize?: number;
  testID: string;
}) {
  const round = { borderRadius: ACCOUNT_WALLET_BUTTON_SIZE / 2 };
  return (
    <GlassView
      colorScheme={dark ? "dark" : "auto"}
      glassEffectStyle="regular"
      isInteractive
      style={{ ...round, height: ACCOUNT_WALLET_BUTTON_SIZE, width: ACCOUNT_WALLET_BUTTON_SIZE }}
    >
      <PressableFeedback
        feedback="opacity"
        testID={testID}
        accessibilityLabel={label}
        accessibilityRole="button"
        accessibilityState={expanded === undefined ? undefined : { expanded }}
        onPress={onPress}
        style={{
          ...round,
          alignItems: "center",
          cursor: "pointer",
          flex: 1,
          justifyContent: "center",
        }}
      >
        <SymbolView
          accessible={false}
          name={symbol}
          size={symbolSize}
          tintColor={dark ? colors.onStage : colors.label}
          weight="semibold"
        />
      </PressableFeedback>
    </GlassView>
  );
}

const fill = { bottom: 0, left: 0, position: "absolute", right: 0, top: 0 } as const;
