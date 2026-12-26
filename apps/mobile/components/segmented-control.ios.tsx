import { Host, Picker, Text } from "@expo/ui/swift-ui";
import { frame, pickerStyle, tag } from "@expo/ui/swift-ui/modifiers";

import type { SegmentedControlProps } from "./segmented-control";

export const SEGMENTED_HEIGHT = 36;

export function SegmentedControl({
  values,
  selectedIndex,
  onChange,
  label,
  appearance,
}: SegmentedControlProps) {
  return (
    <Host
      colorScheme={appearance}
      ignoreSafeArea="all"
      style={{ height: SEGMENTED_HEIGHT, width: "100%" }}
    >
      <Picker
        label={label}
        modifiers={[
          pickerStyle("segmented"),
          frame({ height: SEGMENTED_HEIGHT, maxWidth: Infinity }),
        ]}
        selection={selectedIndex}
        onSelectionChange={onChange}
      >
        {values.map((value, index) => (
          <Text key={value} modifiers={[tag(index)]}>
            {value}
          </Text>
        ))}
      </Picker>
    </Host>
  );
}
