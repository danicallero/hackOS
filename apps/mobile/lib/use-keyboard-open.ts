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

/** For a page whose only typed field closes it: the end of the page is where the field is. */
export function useEndAboveKeyboard(
  scroll: RefObject<{ scrollToEnd: () => void } | null>,
): boolean {
  const typing = useKeyboardOpen();
  useEffect(() => {
    if (!typing) return;
    const shown = Keyboard.addListener("keyboardDidShow", () => scroll.current?.scrollToEnd());
    scroll.current?.scrollToEnd();
    return () => shown.remove();
  }, [scroll, typing]);
  return typing;
}
