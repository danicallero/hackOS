import { type ReactNode, useContext, useEffect } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  type StyleProp,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { KeyboardRoomContext } from "@/components/keyboard-scroll-view";
import { useKeyboardOpen } from "@/lib/use-keyboard-open";

interface KeyboardRoomViewProps {
  children: ReactNode;
  /** Bottom padding while the keyboard is closed. */
  rest?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * UIKit's own keyboard curve, critically damped and a little stiffer: the keyboard starts a frame
 * or two before JavaScript hears of it. It runs with Reduce Motion too, as the keyboard does.
 */
const KEYBOARD_SPRING = {
  damping: 80,
  mass: 1,
  overshootClamping: true,
  reduceMotion: ReduceMotion.Never,
  stiffness: 1600,
} as const;

function IosKeyboardRoomView({ children, rest = 0, style }: KeyboardRoomViewProps) {
  const { height } = useWindowDimensions();
  const room = useSharedValue(Math.max(0, height - (Keyboard.metrics()?.screenY ?? height)));
  useEffect(() => {
    const move = (to: number) => room.set(withSpring(to, KEYBOARD_SPRING));
    const shown = Keyboard.addListener("keyboardWillShow", ({ endCoordinates }) =>
      move(Math.max(0, height - endCoordinates.screenY)),
    );
    const hidden = Keyboard.addListener("keyboardWillHide", () => move(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [height, room]);
  const padding = useAnimatedStyle(() => ({ paddingBottom: Math.max(rest, room.get()) }));
  return <Animated.View style={[style, padding]}>{children}</Animated.View>;
}

function AndroidKeyboardRoomView({ children, rest = 0, style }: KeyboardRoomViewProps) {
  const open = useKeyboardOpen();
  return (
    <KeyboardAvoidingView behavior="padding" style={style}>
      <View style={{ flex: 1, paddingBottom: open ? 0 : rest }}>{children}</View>
    </KeyboardAvoidingView>
  );
}

/**
 * H55: a surface that reaches the bottom of the screen and gives the keyboard its room, in step
 * with it. `KeyboardAvoidingView` moves with React Native's `LayoutAnimation`, which does not run
 * in this app: on iOS the page would jump to its place before the keyboard arrives.
 */
export function KeyboardRoomView(props: KeyboardRoomViewProps) {
  const roomMade = useContext(KeyboardRoomContext);
  if (roomMade)
    return <View style={[props.style, { paddingBottom: props.rest ?? 0 }]}>{props.children}</View>;
  return Platform.OS === "ios" ? (
    <IosKeyboardRoomView {...props} />
  ) : (
    <AndroidKeyboardRoomView {...props} />
  );
}
