import { BlurView } from "expo-blur";
import Stack from "expo-router/stack";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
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
import { SymbolView } from "@/components/symbol";
import WalletScreen from "@/components/wallet-screen";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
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
import { radius, type } from "@/theme/tokens";

const AnimatedBlurView = Animated.createAnimatedComponent(BlurView);

export type AccountWalletController = ReturnType<typeof useAccountWallet>;

/**
 * H28: the wallet opens out of the button that asked for it and folds back into it.
 * Attach `anchor` to that button; a native toolbar item has no view to measure, so
 * its screen passes `WalletReveal` the rect instead.
 */
export function useAccountWallet() {
  const [open, setOpen] = useState(false);
  const [origin, setOrigin] = useState<WalletRect | null>(null);
  const anchor = useRef<View>(null);
  const { t } = useLocale();
  const label = t("tabWallet");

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

/** The wallet glyph button; render it inside the Account scroll content. */
export function AccountWalletButton({ wallet }: { wallet: AccountWalletController }) {
  const chrome = accountWalletChrome(useSafeAreaInsets().top, Platform.OS);
  const { t } = useLocale();
  // Beside a side column the in-page circle cannot join the system's vertical bar;
  // a native toolbar item can (the Diary's wallet button is the same item).
  if (useToolbarWalletButton()) {
    return (
      <Stack.Toolbar placement={isPadIdiom() ? "right" : "left"}>
        <Stack.Toolbar.Button
          icon="wallet.pass"
          accessibilityLabel={t("tabWallet")}
          onPress={wallet.show}
        />
      </Stack.Toolbar>
    );
  }
  return (
    <View
      ref={wallet.anchor}
      collapsable={false}
      style={{ left: 16, position: "absolute", top: chrome.scrollButtonTop, zIndex: 31 }}
    >
      <WalletCircle
        testID="account-wallet-button"
        symbol="wallet.pass"
        label={t("tabWallet")}
        expanded={wallet.open}
        onPress={wallet.show}
      />
    </View>
  );
}

function useToolbarWalletButton() {
  const side = useSideRegion();
  return (Boolean(side.edge) || isPadIdiom()) && isRealLiquidGlassAvailable();
}

/**
 * The wallet over the whole display, tab and navigation bars included. A card grows
 * from the button into the wallet while it comes into focus; closing plays it back.
 */
export function WalletReveal({
  wallet,
  initialPurpose,
  toolbar,
}: {
  wallet: AccountWalletController;
  initialPurpose?: "ticket" | "badge";
  /** The native toolbar item the wallet button is, when it is one. */
  toolbar?: { edge: "left" | "right"; trailing?: number };
}) {
  const reduceMotion = useReducedMotion();
  const screen = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { t } = useLocale();
  const { me } = useMeContext();
  const progress = useSharedValue(0);
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const [present, setPresent] = useState(false);
  const [shown, setShown] = useState(false);
  const accountToolbar = useToolbarWalletButton();
  const [dark, setDark] = useState(false);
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

  const place =
    toolbar ??
    (accountToolbar ? { edge: isPadIdiom() ? ("right" as const) : ("left" as const) } : null);
  const side = useSideInsets();
  const origin =
    wallet.origin ??
    toolbarWalletRect({
      screenWidth: screen.width,
      safeAreaTop: insets.top,
      side,
      edge: place?.edge ?? "left",
      trailing: place && "trailing" in place ? place.trailing : 0,
    });
  const closeLeft = toolbarWalletRect({
    screenWidth: screen.width,
    safeAreaTop: insets.top,
    edge: "left",
    side: side.left > 0 ? side : undefined,
  }).x;
  const closeTop = origin.y + (origin.height - ACCOUNT_WALLET_BUTTON_SIZE) / 2;
  const size = { width: screen.width, height: screen.height };

  // Only on the stage: the ordinary wallet page scrolls and pulls to refresh.
  const pull = Gesture.Pan()
    .enabled(dark)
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
  const blurProps = useAnimatedProps(() => ({
    intensity: walletCardFrame(progress.value, origin, size).blur,
  }));

  if (!present) return null;
  const chrome = accountWalletChrome(insets.top, Platform.OS);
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
                <View testID="wallet-reveal" style={{ flex: 1 }}>
                  <StatusBar style={dark ? "light" : "auto"} />
                  <WalletScreen
                    onStage={setDark}
                    contentTopInset={chrome.walletContentTop}
                    insetAdjustment="never"
                    initialPurpose={initialPurpose}
                  />
                  <AndroidStatusBarScrim />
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
            testID="wallet-close-frame"
            style={[{ left: closeLeft, position: "absolute", top: closeTop }, chromeStyle]}
          >
            <WalletCircle
              testID="wallet-close"
              symbol="xmark"
              label={t("close")}
              dark={dark}
              onPress={close}
            />
          </Animated.View>
          {dark && me ? (
            <Animated.View
              style={[
                {
                  maxWidth: "60%",
                  position: "absolute",
                  right: 16 + side.right,
                  // On one line with the close control, wherever the open button stood.
                  top: side.left > 0 || side.right > 0 ? chrome.buttonTop : closeTop,
                },
                chromeStyle,
              ]}
            >
              <GlassView
                colorScheme="dark"
                glassEffectStyle="regular"
                style={{
                  borderRadius: radius.full,
                  height: ACCOUNT_WALLET_BUTTON_SIZE,
                  justifyContent: "center",
                  paddingHorizontal: 18,
                }}
              >
                <Text
                  numberOfLines={1}
                  accessibilityLabel={`${t("walletHolderRole")}: ${me.visibleRoleName ?? t("roleUnassigned")}`}
                  maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
                  style={{
                    color: colors.onStage,
                    fontSize: type.subhead.fontSize,
                    fontWeight: "600",
                  }}
                >
                  {me.visibleRoleName ?? t("roleUnassigned")}
                </Text>
              </GlassView>
            </Animated.View>
          ) : null}
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

function WalletCircle({
  dark = false,
  expanded,
  label,
  onPress,
  symbol,
  testID,
}: {
  dark?: boolean;
  expanded?: boolean;
  label: string;
  onPress: () => void;
  symbol: "wallet.pass" | "xmark";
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
          size={19}
          tintColor={dark ? colors.onStage : colors.label}
          weight="semibold"
        />
      </PressableFeedback>
    </GlassView>
  );
}

const fill = { bottom: 0, left: 0, position: "absolute", right: 0, top: 0 } as const;
