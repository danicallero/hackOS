import type { Ref } from "react";
import { TextInput, type TextInputProps } from "react-native";
import { useInk } from "@/components/form-ink";
import { colors } from "@/theme";

export type InkTextInputRef = TextInput;

/** H55: the keyboard, the placeholder and the cursor follow the page the field is on. */
export function InkTextInput(props: TextInputProps & { ref?: Ref<TextInput> }) {
  const ink = useInk();
  return (
    <TextInput
      keyboardAppearance={ink.scheme}
      placeholderTextColor={ink.tertiaryLabel}
      selectionColor={ink.scheme ? ink.label : colors.accent}
      {...props}
    />
  );
}
