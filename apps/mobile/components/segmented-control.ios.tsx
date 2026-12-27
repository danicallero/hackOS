import { Host, Picker, Text } from "@expo/ui/swift-ui";
import { frame, padding, pickerStyle, tag } from "@expo/ui/swift-ui/modifiers";

import type { SegmentedControlProps } from "./segmented-control";

const FRAME_HEIGHT = 36;
/** What SwiftUI draws, centred in its frame. For a button that stands beside it. */
export const SEGMENTED_HEIGHT = 32;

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
      style={{ height: FRAME_HEIGHT, width: "100%" }}
    >
      <Picker
        label={label}
        modifiers={[
          pickerStyle("segmented"),
          // SwiftUI measures the picker 1 pt shorter than it draws it, so centring leaves it low.
          padding({ top: (FRAME_HEIGHT - SEGMENTED_HEIGHT) / 2 }),
          frame({ alignment: "top", height: FRAME_HEIGHT, maxWidth: Infinity }),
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
