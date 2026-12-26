import { type RefObject, useEffect, useState } from "react";
import { findNodeHandle, Keyboard, Platform, type TextInput, UIManager } from "react-native";

const ASK_EVERY_MS = 50;
const ASK_FOR_MS = 1500;

/**
 * H55: Android drops a request for the keyboard while the window is not taking input yet, which is
 * when a field that opens with a `Modal` asks for it: the field gets the cursor and no keyboard.
 * Nothing tells JS when the window is ready, so the field asks again until the keyboard is up.
 */
export function useAutoFocusKeyboard(input: RefObject<TextInput | null>, autoFocus = false) {
  const [asks] = useState(autoFocus && Platform.OS === "android");
  useEffect(() => {
    if (!asks) return;
    const started = Date.now();
    let hadFocus = false;
    const timer = setInterval(() => {
      const field = input.current;
      const focused = field?.isFocused() ?? false;
      if (Date.now() - started > ASK_FOR_MS || (hadFocus && !focused)) return clearInterval(timer);
      // JS hears about the focus a little after the field has it.
      if (!field || !focused) return;
      hadFocus = true;
      // `focus()` does nothing on a field that already has the cursor.
      UIManager.dispatchViewManagerCommand(findNodeHandle(field), "focus", []);
    }, ASK_EVERY_MS);
    const shown = Keyboard.addListener("keyboardDidShow", () => clearInterval(timer));
    return () => {
      clearInterval(timer);
      shown.remove();
    };
  }, [asks, input]);
}
