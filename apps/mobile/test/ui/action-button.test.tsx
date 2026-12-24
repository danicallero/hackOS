import { screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { BACKDROP_INK, InkContext } from "@/components/form-ink";
import { ActionButton } from "@/components/native-ui";
import { colors, MIN_TARGET, pressed, radius } from "@/theme";
import { renderMobile } from "./render";

jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/components/glass-view", () => {
  const { View } = require("react-native");
  return {
    GlassView: (props: object) => <View {...props} testID="glass" />,
    isRealLiquidGlassAvailable: () => true,
  };
});

const press = () => {};
const buttonStyle = () => StyleSheet.flatten(screen.getByRole("button").props.style);
const labelColor = (label: string) => StyleSheet.flatten(screen.getByText(label).props.style).color;

describe("ActionButton (H55)", () => {
  it.each([
    "plain",
    "quiet",
    "filled",
  ] as const)("draws %s as a capsule of one height", async (variant) => {
    await renderMobile(<ActionButton label="Save" variant={variant} onPress={press} />);
    expect(buttonStyle()).toMatchObject({ borderRadius: radius.full, minHeight: 50 });
  });

  it("keeps its full color while busy and fades when disabled", async () => {
    const { rerender } = await renderMobile(
      <ActionButton label="Save" variant="filled" busy disabled onPress={press} />,
    );
    expect(screen.getByRole("button").props.accessibilityState).toMatchObject({
      busy: true,
      disabled: true,
    });
    expect(buttonStyle().opacity ?? 1).toBe(1);

    await rerender(<ActionButton label="Save" variant="filled" disabled onPress={press} />);
    expect(buttonStyle().opacity).toBe(pressed.disabledOpacity);
  });

  it("is a light pill on a wash and keeps a destructive label red on it", async () => {
    const { rerender } = await renderMobile(
      <InkContext.Provider value={BACKDROP_INK}>
        <ActionButton label="Save" variant="filled" onPress={press} />
      </InkContext.Provider>,
    );
    expect(buttonStyle().backgroundColor).toBe(colors.onBackdrop);
    expect(labelColor("Save")).toBe(colors.onBackdropInverse);

    await rerender(
      <InkContext.Provider value={BACKDROP_INK}>
        <ActionButton label="Delete" variant="filled" destructive onPress={press} />
      </InkContext.Provider>,
    );
    expect(labelColor("Delete")).toBe(colors.destructiveFill);
  });

  it("tints its glass only while it can be pressed", async () => {
    const { rerender } = await renderMobile(
      <ActionButton glass label="Link" variant="filled" onPress={press} />,
    );
    expect(screen.getByTestId("glass").props.tintColor).toBe(colors.primaryAction);
    expect(buttonStyle().backgroundColor).toBeUndefined();

    await rerender(<ActionButton glass label="Link" variant="filled" disabled onPress={press} />);
    expect(screen.getByTestId("glass").props.tintColor).toBeUndefined();
    expect(labelColor("Link")).toBe(colors.label);
  });

  it("keeps the touch target in its compact size", async () => {
    await renderMobile(<ActionButton label="Add" size="compact" onPress={press} />);
    expect(buttonStyle().minHeight).toBe(MIN_TARGET);
  });
});
