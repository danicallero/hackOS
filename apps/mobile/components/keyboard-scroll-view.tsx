import { type Ref, useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, Platform, ScrollView, type ScrollViewProps, View } from "react-native";

type KeyboardScrollViewProps = ScrollViewProps & { ref?: Ref<ScrollView> };

/** Points of `container` that the Android keyboard covers. */
function useAndroidKeyboardOverlap() {
  const container = useRef<View>(null);
  const keyboardTop = useRef<number | null>(null);
  const [overlap, setOverlap] = useState(0);
  const measure = useCallback(() => {
    const top = keyboardTop.current;
    if (top === null) {
      setOverlap(0);
      return;
    }
    container.current?.measureInWindow((_x, y, _width, height) =>
      setOverlap(Math.max(0, y + height - top)),
    );
  }, []);
  useEffect(() => {
    keyboardTop.current = Keyboard.metrics()?.screenY ?? null;
    measure();
    const shown = Keyboard.addListener("keyboardDidShow", (event) => {
      keyboardTop.current = event.endCoordinates.screenY;
      measure();
    });
    const hidden = Keyboard.addListener("keyboardDidHide", () => {
      keyboardTop.current = null;
      measure();
    });
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [measure]);
  return { container, measure, overlap };
}

function AndroidKeyboardScrollView({ style, ...props }: KeyboardScrollViewProps) {
  const { container, measure, overlap } = useAndroidKeyboardOverlap();
  return (
    // Android scrolls to the focused field by itself once the scroll view gets shorter, so the
    // view shrinks and its content keeps its padding.
    <View
      ref={container}
      collapsable={false}
      onLayout={measure}
      style={[{ flex: 1 }, style, { paddingBottom: overlap }]}
    >
      <ScrollView {...props} style={{ flex: 1 }} />
    </View>
  );
}

/** H55: a form's scroll view. The keyboard never covers the field being written. */
export function KeyboardScrollView(props: KeyboardScrollViewProps) {
  const shared = {
    keyboardDismissMode: "interactive",
    keyboardShouldPersistTaps: "handled",
    ...props,
  } as const;
  // iOS's form sheet only sizes a scroll view that is its first native child: no wrapper there.
  return Platform.OS === "android" ? (
    <AndroidKeyboardScrollView {...shared} />
  ) : (
    <ScrollView automaticallyAdjustKeyboardInsets {...shared} />
  );
}
