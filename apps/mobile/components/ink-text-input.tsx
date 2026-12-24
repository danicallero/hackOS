import { type Ref, useImperativeHandle, useRef } from "react";
import { TextInput, type TextInputProps } from "react-native";
import { useInk } from "@/components/form-ink";
import { useAutoFocusKeyboard } from "@/lib/use-autofocus-keyboard";
import { colors } from "@/theme";

export type InkTextInputRef = TextInput;

/** H55: the keyboard, the placeholder and the cursor follow the page the field is on. */
export function InkTextInput({ ref, ...props }: TextInputProps & { ref?: Ref<TextInput> }) {
  const ink = useInk();
  const input = useRef<TextInput>(null);
  useImperativeHandle(ref, () => input.current as TextInput);
  useAutoFocusKeyboard(input, props.autoFocus);
  // iOS reuses the view of a closed field. Turning a one-line field into a multiline one, or back,
  // builds a new native input without the cursor color (`RCTCopyBackedTextInput`), and React Native
  // sets that color again only when it differs from the reused view's (`RCTTextInputComponentView`).
  const washCursor = props.multiline ? colors.onBackdropMultilineCursor : colors.onBackdrop;
  return (
    <TextInput
      keyboardAppearance={ink.scheme}
      placeholderTextColor={ink.tertiaryLabel}
      selectionColor={ink.scheme ? washCursor : colors.accent}
      {...props}
      ref={input}
    />
  );
}
