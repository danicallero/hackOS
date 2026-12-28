import { type ComponentProps, createContext, type ReactNode, useContext, useRef } from "react";
import {
  Animated,
  type ColorValue,
  type GestureResponderEvent,
  KeyboardAvoidingView,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  PanResponder,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { initialWindowMetrics, useSafeAreaInsets } from "react-native-safe-area-context";
import { ErrorToastHost } from "@/components/error-toast-host";
import { LiveBlur, useWindowBackdrop, WindowBackdrop } from "@/components/glass-backdrop";
import { KeyboardRoomContext } from "@/components/keyboard-scroll-view";
import { TapSurface } from "@/components/pressable-feedback";
import { NoticeSurface } from "@/components/status-notice";
import { useColorScheme } from "@/components/useColorScheme";
import { WindowModal } from "@/components/window-modal";
import { colors, radius, space } from "@/theme";
import { zIndex } from "@/theme/tokens";

type SheetModalProps = Omit<
  ComponentProps<typeof WindowModal>,
  "presentationStyle" | "transparent"
>;

const TOP_GAP = space.sm;

export const SheetGrabberDrawnContext = createContext(false);

export function SheetGrabber() {
  return (
    <View
      pointerEvents="none"
      style={{
        alignSelf: "center",
        backgroundColor: colors.tertiaryLabel,
        borderRadius: radius.full,
        height: 5,
        position: "absolute",
        top: 5,
        width: 36,
      }}
    />
  );
}

/** H55: iOS's sheets are glass. The page below blurs through, and the veil keeps text readable. */
export const SHEET_VEIL = 0.88;

interface SheetSurface {
  below: ReturnType<typeof useWindowBackdrop>;
  tint?: string;
}
const SheetSurfaceContext = createContext<SheetSurface | null>(null);

/** The sheet paints a ground of its own, so its content adds no other under it. */
export function useOnSheetSurface(): boolean {
  return useContext(SheetSurfaceContext) !== null;
}

/**
 * The ground of a `glass` sheet. It goes inside what the sheet's own bar blurs: expo-blur fills a
 * see-through view with the window's grey.
 */
export function SheetGround() {
  const surface = useContext(SheetSurfaceContext);
  const dark = useColorScheme() === "dark";
  if (!surface) return null;
  const { below, tint } = surface;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} testID="sheet-ground">
      {below ? <LiveBlur target={below} dark={dark || tint !== undefined} /> : null}
      <View
        style={{
          backgroundColor: tint ?? colors.background,
          flex: 1,
          opacity: below ? SHEET_VEIL : 1,
        }}
      />
    </View>
  );
}

/**
 * H55, H59: Android's `pageSheet` is a plain full-screen window. Content is the sheet's own
 * surface, so headers must not add the status-bar inset.
 */
export function SheetModal({
  children,
  fullScreen = false,
  resizable = false,
  glass = false,
  tint,
  onRequestClose,
  ...rest
}: SheetModalProps & {
  /** As iOS's form-screen. */
  fullScreen?: boolean;
  /** As iOS's sheet detents. */
  resizable?: boolean;
  /** Its content draws `SheetGround`; otherwise the sheet is opaque. */
  glass?: boolean;
  tint?: string;
}) {
  const insets = useSafeAreaInsets();
  const below = useWindowBackdrop();
  if (Platform.OS !== "android") {
    return (
      <WindowModal
        allowSwipeDismissal={onRequestClose !== undefined}
        onRequestClose={onRequestClose}
        presentationStyle="pageSheet"
        {...rest}
      >
        {/* Before the children so a form inside, which mounts its own host, is the one drawn. */}
        <ErrorToastHost />
        <NoticeSurface>{children}</NoticeSurface>
        <SheetGrabber />
      </WindowModal>
    );
  }
  // A sheet opened from another sheet reads a zero top inset from that sheet's own provider.
  const top = fullScreen
    ? 0
    : Math.max(insets.top, initialWindowMetrics?.insets.top ?? 0) + TOP_GAP;
  return (
    <WindowModal
      animationType="slide"
      onRequestClose={onRequestClose}
      statusBarTranslucent
      transparent
      {...rest}
    >
      <KeyboardAvoidingView behavior="padding" style={{ backgroundColor: colors.scrim, flex: 1 }}>
        <TapSurface
          accessible={false}
          onPress={onRequestClose}
          style={{ bottom: 0, left: 0, position: "absolute", right: 0, top: 0 }}
        />
        <PullDownSheet
          top={top}
          square={fullScreen}
          resizable={resizable}
          background={glass ? undefined : (tint ?? colors.background)}
          onDismiss={onRequestClose}
        >
          <SheetGrabberDrawnContext.Provider value={!fullScreen}>
            <KeyboardRoomContext.Provider value>
              <ErrorToastHost />
              <WindowBackdrop>
                <SheetSurfaceContext.Provider value={glass ? { below, tint } : null}>
                  <NoticeSurface>{children}</NoticeSurface>
                </SheetSurfaceContext.Provider>
              </WindowBackdrop>
            </KeyboardRoomContext.Provider>
          </SheetGrabberDrawnContext.Provider>
        </PullDownSheet>
      </KeyboardAvoidingView>
    </WindowModal>
  );
}

const DISMISS_DISTANCE = 120;
const DISMISS_VELOCITY = 0.8;

const COLLAPSED_TOP = 0.42;
/** Height of the handle strip a resizable sheet always grabs, above its header controls. */
const HANDLE_ZONE = 32;

type SheetScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
const SheetScrollContext = createContext<SheetScroll | null>(null);

/**
 * Scroll props for a list inside a resizable sheet: scrolling it while the sheet rests at half
 * height first grows the sheet to full height, as iOS's `sheetExpandsWhenScrolledToEdge`.
 * Android's native scroll view claims the touch before any parent responder can, so the sheet
 * follows the list's offset instead of intercepting the gesture.
 */
export function useSheetScroll() {
  const onScroll = useContext(SheetScrollContext);
  return onScroll ? { onScroll, scrollEventThrottle: 16 } : {};
}

/**
 * H55: Android has no native sheet gesture. The handle strip (and, on a whole-screen card, the
 * status-bar strip above its controls) drags the sheet: it is its own view over the content,
 * because a native ScrollView underneath would otherwise take the touch. A resizable sheet rests
 * at half height, drags up to full height and down to dismiss; its bottom stays on the screen's
 * edge, so a Confirm button or search field stays anchored there.
 */
function PullDownSheet({
  children,
  top,
  square,
  resizable,
  background,
  onDismiss,
}: {
  children: ReactNode;
  top: number;
  square: boolean;
  resizable: boolean;
  background?: ColorValue;
  onDismiss?: SheetModalProps["onRequestClose"];
}) {
  const windowHeight = useWindowDimensions().height;
  const insets = useSafeAreaInsets();
  const collapsedTop = Math.max(top, windowHeight * COLLAPSED_TOP);
  const offset = useRef(new Animated.Value(0)).current;
  const margin = useRef(new Animated.Value(resizable ? collapsedTop : top)).current;
  const marginNow = useRef(resizable ? collapsedTop : top);
  const gestureStart = useRef(marginNow.current);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  const edges = useRef({ top, collapsedTop });
  edges.current = { top, collapsedTop };
  const settle = () =>
    Animated.spring(offset, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start();
  const snapTo = (toValue: number) => {
    marginNow.current = toValue;
    Animated.spring(margin, { toValue, useNativeDriver: false, bounciness: 0 }).start();
  };
  const drag = {
    onPanResponderGrant: () => {
      gestureStart.current = marginNow.current;
    },
    onPanResponderMove: (_event: unknown, { dy }: { dy: number }) => {
      if (resizable) margin.setValue(Math.max(edges.current.top, gestureStart.current + dy));
      else offset.setValue(Math.max(0, dy));
    },
    onPanResponderRelease: (
      event: GestureResponderEvent,
      { dy, vy }: { dy: number; vy: number },
    ) => {
      if (!resizable) {
        if (dy > DISMISS_DISTANCE || vy > DISMISS_VELOCITY) {
          dismiss.current?.(event);
          // Springing back now would lift the sheet before the modal slides it out; the owner
          // may still keep it open (saving), so it returns only after the exit animation.
          setTimeout(settle, 450);
          return;
        }
        settle();
        return;
      }
      const { top: expanded, collapsedTop: collapsed } = edges.current;
      const at = Math.max(expanded, gestureStart.current + dy);
      // Dragged past the half-height anchor, or flung down hard from anywhere, it is dismissed.
      const pastCollapsed = at > collapsed + DISMISS_DISTANCE;
      const flungDown = dy > 0 && vy > DISMISS_VELOCITY * 2;
      const wasCollapsed = gestureStart.current >= collapsed - 1;
      if (
        pastCollapsed ||
        flungDown ||
        (wasCollapsed && (dy > DISMISS_DISTANCE || vy > DISMISS_VELOCITY))
      ) {
        dismiss.current?.(event);
        setTimeout(() => snapTo(collapsed), 450);
      } else if (dy < -24 || vy < -0.5 || (vy < 0.5 && at < (expanded + collapsed) / 2)) {
        snapTo(expanded);
      } else snapTo(collapsed);
    },
    onPanResponderTerminate: () => (resizable ? snapTo(marginNow.current) : settle()),
  };
  const handlePan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      ...drag,
    }),
  ).current;
  const onSheetScroll = useRef<SheetScroll>((event) => {
    if (marginNow.current > edges.current.top + 1 && event.nativeEvent.contentOffset.y > 2) {
      snapTo(edges.current.top);
    }
  }).current;
  return (
    <SheetScrollContext.Provider value={resizable ? onSheetScroll : null}>
      <Animated.View
        style={{
          backgroundColor: background,
          borderCurve: "continuous",
          borderTopLeftRadius: square ? 0 : radius.sheet,
          borderTopRightRadius: square ? 0 : radius.sheet,
          flex: 1,
          marginTop: resizable ? margin : top,
          overflow: "hidden",
          // The native-driven offset and the JS-driven margin cannot share one animated node.
          ...(resizable ? null : { transform: [{ translateY: offset }] }),
        }}
      >
        {children}
        {square ? null : <SheetGrabber />}
        <View
          {...handlePan.panHandlers}
          collapsable={false}
          style={{
            height: square ? insets.top + 18 : HANDLE_ZONE,
            left: 0,
            position: "absolute",
            right: 0,
            top: 0,
            zIndex: zIndex.overlay,
          }}
        />
      </Animated.View>
    </SheetScrollContext.Provider>
  );
}
