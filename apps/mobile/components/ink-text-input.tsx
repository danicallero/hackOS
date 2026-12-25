import { type Ref, useImperativeHandle, useRef } from "react";
import { Platform, StyleSheet, TextInput, type TextInputProps } from "react-native";
import { useInk } from "@/components/form-ink";
import { useAutoFocusKeyboard } from "@/lib/use-autofocus-keyboard";
import { colors, type } from "@/theme";

/** The height iOS gives a line of its system font, as a share of the size. */
const SYSTEM_LINE = 1.193;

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
  // A reused iOS field also keeps the line height it had, and its text sits as low as in the closed
  // one, unless the new field states its own.
  const { fontSize = type.body.fontSize, lineHeight } = StyleSheet.flatten(props.style) ?? {};
  const line =
    Platform.OS === "ios" && lineHeight === undefined
      ? { lineHeight: fontSize * SYSTEM_LINE }
      : null;
  return (
    <TextInput
      keyboardAppearance={ink.scheme}
      placeholderTextColor={ink.tertiaryLabel}
      selectionColor={ink.scheme ? washCursor : colors.accent}
      {...props}
      ref={input}
      style={[props.style, line]}
    />
  );
}
