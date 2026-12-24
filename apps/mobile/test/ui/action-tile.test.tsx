import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { ActionTile } from "@/components/action-tile";
import { BACKDROP_INK, InkContext } from "@/components/form-ink";
import { colors, pressed } from "@/theme";

jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));

const surface = () =>
  StyleSheet.flatten(within(screen.getByRole("button")).getByTestId("tile-surface").props.style);

describe("ActionTile (H55)", () => {
  it("fills only the page's main action", async () => {
    const { rerender } = await render(
      <ActionTile icon="plus" label="tile" primary onPress={jest.fn()} />,
    );
    expect(surface().backgroundColor).toBe(colors.primaryAction);

    await rerender(<ActionTile icon="plus" label="tile" onPress={jest.fn()} />);
    expect(surface().backgroundColor).not.toBe(colors.primaryAction);
  });

  it("takes its colors from the wash under it", async () => {
    await render(
      <InkContext.Provider value={BACKDROP_INK}>
        <ActionTile icon="plus" label="tile" onPress={jest.fn()} />
      </InkContext.Provider>,
    );
    expect(surface().backgroundColor).toBe(BACKDROP_INK.card);
    expect(StyleSheet.flatten(screen.getByText("tile").props.style).color).toBe(BACKDROP_INK.label);
  });

  it("still opens when it is dimmed, and not while it is busy", async () => {
    const onPress = jest.fn();
    const { rerender } = await render(
      <ActionTile icon="plus" label="tile" dimmed onPress={onPress} />,
    );
    expect(surface().opacity).toBe(pressed.disabledOpacity);
    await fireEvent.press(screen.getByRole("button"));
    expect(onPress).toHaveBeenCalledTimes(1);

    await rerender(<ActionTile icon="plus" label="tile" busy onPress={onPress} />);
    await fireEvent.press(screen.getByRole("button"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
