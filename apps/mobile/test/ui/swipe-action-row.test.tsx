import { fireEvent } from "@testing-library/react-native";
import { Pressable, StyleSheet, Text } from "react-native";

jest.mock("react-native-reanimated", () => require("./reanimated-mock").reanimatedMock());
let mockDrag = 0;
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
    const rest = { value: mockDrag };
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

import {
  SWIPE_ACTION_WIDTH,
  SwipeActionRow,
  useSwipeRowActions,
} from "@/components/swipe-action-row";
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

  it("shows every trailing action when open, none over another", async () => {
    mockDrag = -2 * SWIPE_ACTION_WIDTH;
    const screen = await renderMobile(
      <SwipeActionRow
        accessibilityLabel="Row"
        trailing={[
          { icon: "pencil", label: "Edit", color: "blue", onPress: jest.fn() },
          { icon: "trash.fill", label: "Delete", color: "red", onPress: jest.fn() },
        ]}
      >
        <Text>Content</Text>
      </SwipeActionRow>,
    );
    mockDrag = 0;
    for (const label of ["Edit", "Delete"]) {
      const layer = screen.getByRole("button", { name: label }).parent;
      expect(StyleSheet.flatten(layer?.props.style).width).toBe(SWIPE_ACTION_WIDTH);
    }
  });

  it("runs the action pressed on an open row and writes its caption", async () => {
    mockDrag = -2 * SWIPE_ACTION_WIDTH;
    const edit = jest.fn();
    const remove = jest.fn();
    const screen = await renderMobile(
      <SwipeActionRow
        accessibilityLabel="Row"
        trailing={[
          { icon: "pencil", label: "Edit tag", caption: "Edit", color: "blue", onPress: edit },
          { icon: "trash.fill", label: "Delete tag", color: "red", onPress: remove },
        ]}
      >
        <Text>Content</Text>
      </SwipeActionRow>,
    );
    mockDrag = 0;
    expect(screen.getByText("Edit")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Edit tag" }));
    expect(edit).toHaveBeenCalledTimes(1);
    expect(remove).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Delete tag" }));
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("offers every trailing action to a screen reader (H55)", async () => {
    const remove = jest.fn();
    const screen = await renderMobile(
      <SwipeActionRow
        accessibilityLabel="Row"
        trailing={[
          { icon: "pencil", label: "Edit", color: "blue", onPress: jest.fn() },
          { icon: "trash.fill", label: "Delete", color: "red", onPress: remove },
        ]}
      >
        <Text>Content</Text>
      </SwipeActionRow>,
    );
    const row = screen.getByLabelText("Row");
    expect(row.props.accessible).toBe(true);
    expect(row.props.accessibilityActions.map((action: { label: string }) => action.label)).toEqual(
      ["Edit", "Delete"],
    );
    await fireEvent(row, "accessibilityAction", { nativeEvent: { actionName: "Delete" } });
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("hands the actions to the control that takes the focus (H55)", async () => {
    function Control() {
      return <Pressable accessibilityLabel="Open" {...useSwipeRowActions()} />;
    }
    const screen = await renderMobile(
      <SwipeActionRow
        interactive
        trailing={{ icon: "trash.fill", label: "Delete", color: "red", onPress: jest.fn() }}
      >
        <Control />
      </SwipeActionRow>,
    );
    expect(screen.getByLabelText("Open").props.accessibilityActions).toEqual([
      { name: "Delete", label: "Delete" },
    ]);
  });
});
