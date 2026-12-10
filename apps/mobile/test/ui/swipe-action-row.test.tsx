import { StyleSheet, Text } from "react-native";

jest.mock("react-native-reanimated", () => {
  const Native = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: { View: Native.View, createAnimatedComponent: (component: unknown) => component },
    createAnimatedComponent: (component: unknown) => component,
    useAnimatedStyle: (factory: () => unknown) => factory(),
  };
});
jest.mock("react-native-gesture-handler/ReanimatedSwipeable", () => ({
  __esModule: true,
  default: ({
    children,
    renderLeftActions,
    renderRightActions,
  }: {
    children: unknown;
    renderLeftActions?: (progress: unknown, translation: { value: number }) => unknown;
    renderRightActions?: (progress: unknown, translation: { value: number }) => unknown;
  }) => {
    const Native = jest.requireActual("react-native");
    const rest = { value: 0 };
    return (
      <Native.View>
        {renderLeftActions?.(rest, rest)}
        {children}
        {renderRightActions?.(rest, rest)}
      </Native.View>
    );
  },
}));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));

import { SwipeActionRow } from "@/components/swipe-action-row";
import { renderMobile } from "./render";

describe("swipe action row (R042, R043)", () => {
  it("draws no coloured action layer at rest and names both actions for VoiceOver", async () => {
    const screen = await renderMobile(
      <SwipeActionRow
        accessibilityLabel="Row"
        leading={{ icon: "envelope", label: "Mark read", color: "blue", onPress: () => {} }}
        trailing={{ icon: "trash.fill", label: "Delete", color: "red", onPress: () => {} }}
      >
        <Text>Content</Text>
      </SwipeActionRow>,
    );

    for (const label of ["Mark read", "Delete"]) {
      const action = screen.getByRole("button", { name: label });
      const layer = action.parent;
      expect(StyleSheet.flatten(layer?.props.style).width).toBe(0);
    }
    const row = screen.getByLabelText("Row");
    expect(row.props.accessibilityActions).toEqual([
      { name: "Mark read", label: "Mark read" },
      { name: "Delete", label: "Delete" },
    ]);
  });
});
