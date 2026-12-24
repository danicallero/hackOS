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
 * The result goes on the scroll view's `onLayout`: Android announces the keyboard before the page
 * has made room for it, and scrolling then stops short of the end. On iOS the page shrinks frame by
 * frame with the keyboard, so each step goes straight to the end.
 */
export function useEndAboveKeyboard(
  scroll: RefObject<{ scrollToEnd: (options?: { animated?: boolean }) => void } | null>,
): () => void {
  const typing = useKeyboardOpen();
  return () => {
    if (typing) scroll.current?.scrollToEnd({ animated: process.env.EXPO_OS !== "ios" });
  };
}
