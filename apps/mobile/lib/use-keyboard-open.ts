import { type RefObject, useEffect, useState } from "react";
import { Keyboard } from "react-native";

export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const ios = process.env.EXPO_OS === "ios";
    const shown = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", () =>
      setOpen(true),
    );
    const hidden = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () =>
      setOpen(false),
    );
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return open;
}

/**
 * For a page whose only typed field closes it: the end of the page is where the field is.
 * `onLayout` goes on the scroll view: Android announces the keyboard before the page has made room
 * for it, and scrolling then stops short of the end.
 */
export function useEndAboveKeyboard(scroll: RefObject<{ scrollToEnd: () => void } | null>): {
  typing: boolean;
  onLayout: () => void;
} {
  const typing = useKeyboardOpen();
  return {
    typing,
    onLayout: () => {
      if (typing) scroll.current?.scrollToEnd();
    },
  };
}
