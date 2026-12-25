import type { TextInputProps } from "react-native";
import { InkTextInput } from "@/components/ink-text-input";
import { type } from "@/theme";

/** React Native reads the ramp in a field too, but its types only list it for `Text`. */
const RAMP = { dynamicTypeRamp: "title1" } as const;

/** The name of a project or an activity while it is written, at the size of the page's title. */
export function TitleInput({ style, ...props }: TextInputProps) {
  return <InkTextInput {...props} {...RAMP} style={[type.title, style]} />;
}
