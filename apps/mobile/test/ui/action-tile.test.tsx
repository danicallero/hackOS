import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { Dimensions, StyleSheet } from "react-native";
import { ActionTile, ActionTiles } from "@/components/action-tile";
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

  it.each([
    [1, 164],
    [1.3, 201.2],
  ])("keeps four in one row while their labels fit, else two and two, at text scale %s", async (fontScale, pair) => {
    const window = Dimensions.get("window");
    Dimensions.set({ window: { ...window, fontScale } });
    try {
      await render(
        <ActionTiles>
          {["Editar", "Escáner", "Con aviso", "Info staff"].map((label) => (
            <ActionTile key={label} icon="flag" label={label} onPress={jest.fn()} />
          ))}
        </ActionTiles>,
      );
      expect(StyleSheet.flatten(screen.root?.props.style).flexWrap).toBe("wrap");
      const pairs = screen.getAllByTestId("tile-pair");
      expect(pairs.map((half) => within(half).getAllByRole("button").length)).toEqual([2, 2]);
      expect(StyleSheet.flatten(pairs[0]?.props.style).flexBasis).toBeCloseTo(pair);
    } finally {
      Dimensions.set({ window });
    }
  });

  it.each([
    [1, "row", "column", 1, { flexGrow: 1, width: 0 }],
    [2.4, "column", "row", undefined, undefined],
  ])("at text scale %s lays the tiles in a %s", async (fontScale, tiles, content, lines, share) => {
    const window = Dimensions.get("window");
    Dimensions.set({ window: { ...window, fontScale } });
    await render(
      <ActionTiles>
        <ActionTile icon="flag" label="Denunciar" onPress={jest.fn()} />
      </ActionTiles>,
    );
    // `flex` would keep the stacked size as the width of each tile (#1997).
    expect(StyleSheet.flatten(screen.getByRole("button").parent?.props.style)).toEqual(share);
    const group = StyleSheet.flatten(screen.root?.props.style);
    expect(group.flexDirection).toBe(tiles);
    expect(surface().flexDirection).toBe(content);
    expect(screen.getByText("Denunciar").props.numberOfLines).toBe(lines);
    await act(async () => Dimensions.set({ window }));
  });
});
