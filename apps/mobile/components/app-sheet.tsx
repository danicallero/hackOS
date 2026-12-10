import { type ComponentProps, type ReactNode, useRef } from "react";
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  View,
} from "react-native";
import { initialWindowMetrics, useSafeAreaInsets } from "react-native-safe-area-context";
import { ErrorToastHost } from "@/components/error-toast-host";
import { colors, radius, space } from "@/theme";

type SheetModalProps = Omit<ComponentProps<typeof Modal>, "presentationStyle" | "transparent">;

/** Gap between the status bar and the sheet's top edge (UIKit shows the page behind). */
const TOP_GAP = space.sm;

/** The drag handle that signals a bottom card can be pulled down: 36 x 5 pt, 5 pt from the top. */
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

/**
 * The app's one page sheet (H55, H59). iOS presents UIKit's `pageSheet`;
 * Android, where `pageSheet` is a plain full-screen window, draws the same
 * thing: dimmed scrim, 22 pt continuous top corners, grabber, and a top edge
 * below the status bar. Content is the sheet's own surface, so callers no
 * longer add the status-bar inset to their headers.
 */
export function SheetModal({ children, onRequestClose, ...rest }: SheetModalProps) {
  const insets = useSafeAreaInsets();
  if (Platform.OS !== "android") {
    return (
      <Modal
        allowSwipeDismissal={onRequestClose !== undefined}
        onRequestClose={onRequestClose}
        presentationStyle="pageSheet"
        {...rest}
      >
        {/* Before the children so a form inside, which mounts its own host, is the one drawn. */}
        <ErrorToastHost />
        {children}
        <SheetGrabber />
      </Modal>
    );
  }
  // A sheet opened from another sheet reads a zero top inset from that sheet's own provider.
  const top = Math.max(insets.top, initialWindowMetrics?.insets.top ?? 0) + TOP_GAP;
  return (
    <Modal
      animationType="slide"
      onRequestClose={onRequestClose}
      statusBarTranslucent
      transparent
      {...rest}
    >
      <KeyboardAvoidingView behavior="padding" style={{ backgroundColor: colors.scrim, flex: 1 }}>
        <Pressable
          accessible={false}
          onPress={onRequestClose}
          style={{ bottom: 0, left: 0, position: "absolute", right: 0, top: 0 }}
        />
        <PullDownSheet top={top} onDismiss={onRequestClose}>
          <ErrorToastHost />
          {children}
        </PullDownSheet>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Height of the sheet's header, the strip that drags it away. */
const DRAG_ZONE = 72;
const DISMISS_DISTANCE = 120;
const DISMISS_VELOCITY = 0.8;

/** H55: Android has no native sheet gesture, so pulling the header down closes the sheet. */
function PullDownSheet({
  children,
  top,
  onDismiss,
}: {
  children: ReactNode;
  top: number;
  onDismiss?: SheetModalProps["onRequestClose"];
}) {
  const offset = useRef(new Animated.Value(0)).current;
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  const settle = () =>
    Animated.spring(offset, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start();
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_event, { moveY, dx, dy }) =>
        dismiss.current !== undefined &&
        moveY - dy < top + DRAG_ZONE &&
        dy > 8 &&
        dy > Math.abs(dx),
      onPanResponderMove: (_event, { dy }) => offset.setValue(Math.max(0, dy)),
      onPanResponderRelease: (event, { dy, vy }) => {
        if (dy > DISMISS_DISTANCE || vy > DISMISS_VELOCITY) dismiss.current?.(event);
        // Springs back even then: the owner may keep the sheet open while it saves.
        settle();
      },
      onPanResponderTerminate: settle,
    }),
  ).current;
  return (
    <Animated.View
      {...pan.panHandlers}
      style={{
        backgroundColor: colors.background,
        borderCurve: "continuous",
        borderTopLeftRadius: radius.sheet,
        borderTopRightRadius: radius.sheet,
        flex: 1,
        marginTop: top,
        overflow: "hidden",
        transform: [{ translateY: offset }],
      }}
    >
      {children}
      <SheetGrabber />
    </Animated.View>
  );
}
