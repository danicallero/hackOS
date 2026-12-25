import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { cloneElement } from "react";
import { StyleSheet } from "react-native";
import { FormCard } from "@/components/form-card";
import { BACKDROP_INK, InkContext } from "@/components/form-ink";
import { GlassIconButton, IconButton } from "@/components/glass-icon-button";
import { FloatingGlassButton, LegacyBackButton } from "@/components/native-ui";
import { colors, MIN_TARGET, pressed } from "@/theme";
import { renderMobile } from "./render";

const noop = () => {};
jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("react-native-reanimated/mock"),
  ...require("./reanimated-mock").reanimatedMock(),
}));
const mockSymbol = jest.fn();
let mockRealGlass = true;
jest.mock("@/components/symbol", () => ({
  SymbolView: (props: object) => {
    mockSymbol(props);
    return null;
  },
}));
jest.mock("@/components/glass-view", () => {
  const { View } = require("react-native");
  return {
    GlassView: (props: object) => <View {...props} testID="glass" />,
    isRealLiquidGlassAvailable: () => mockRealGlass,
  };
});

const glass = () => screen.getByTestId("glass").props;
const symbol = () => mockSymbol.mock.calls.at(-1)?.[0];

describe("GlassIconButton (H55)", () => {
  beforeEach(() => {
    mockSymbol.mockClear();
    mockRealGlass = true;
  });

  it("is the same circle and symbol wherever it is placed", async () => {
    const press = jest.fn();
    for (const button of [
      <GlassIconButton key="bar" icon="plus" accessibilityLabel="go" onPress={press} />,
      <FloatingGlassButton
        key="sheet"
        top={16}
        icon="xmark"
        accessibilityLabel="go"
        onPress={press}
      />,
      <LegacyBackButton key="back" onPress={press} />,
    ]) {
      const view = await renderMobile(button);
      expect(StyleSheet.flatten(glass().style)).toMatchObject({
        height: MIN_TARGET,
        width: MIN_TARGET,
      });
      expect(symbol()).toMatchObject({ size: 19, weight: "semibold" });
      await fireEvent.press(screen.getByRole("button"));
      await view.unmount();
    }
    expect(press).toHaveBeenCalledTimes(3);
  });

  it("fills the confirm button only while it can be pressed", async () => {
    const { rerender } = await renderMobile(
      <GlassIconButton prominent icon="checkmark" accessibilityLabel="Save" onPress={() => {}} />,
    );
    expect(glass().tintColor).toBe(colors.primaryAction);
    expect(symbol().tintColor).toBe(colors.primaryActionText);

    await rerender(
      <GlassIconButton
        prominent
        disabled
        icon="checkmark"
        accessibilityLabel="Save"
        onPress={() => {}}
      />,
    );
    expect(glass().tintColor).toBeUndefined();
    expect(StyleSheet.flatten(screen.getByRole("button").props.style).opacity).toBe(
      pressed.disabledOpacity,
    );
  });

  it("stays clear glass on a wash when it confirms (R040)", async () => {
    await renderMobile(
      <FormCard
        ambient={null}
        saveDisabled={false}
        saving={false}
        title="Activity"
        ink={BACKDROP_INK}
        onClose={() => {}}
        onSave={() => {}}
      >
        {null}
      </FormCard>,
    );
    const tints = screen.getAllByTestId("glass").map((node) => node.props.tintColor);
    expect(tints).toEqual([undefined, undefined]);
    expect(symbol()).toMatchObject({ name: "checkmark", tintColor: colors.onBackdrop });
  });

  it("leaves the press of real glass to the system (R040)", async () => {
    const button = (iconSize: number) => (
      <GlassIconButton
        testID="button"
        icon="plus"
        iconSize={iconSize}
        accessibilityLabel="go"
        onPress={noop}
      />
    );
    const { rerender } = await render(button(19));
    await fireEvent(screen.getByTestId("button"), "pressIn");
    await rerender(button(20));

    expect(within(screen.getByTestId("glass")).getByTestId("button")).toBeTruthy();
    expect(glass().isInteractive).toBe(true);
    expect(screen.queryByTestId("press-highlight")).toBeNull();
    for (const id of ["glass", "button"]) {
      const { opacity, transform } = StyleSheet.flatten(screen.getByTestId(id).props.style);
      expect({ opacity, transform }).toEqual({ opacity: undefined, transform: undefined });
    }
  });

  it.each([
    [
      "on glass",
      <GlassIconButton
        key="a"
        testID="button"
        icon="plus"
        accessibilityLabel="go"
        onPress={noop}
      />,
    ],
    [
      "flat",
      <GlassIconButton
        key="b"
        testID="button"
        flat
        icon="plus"
        accessibilityLabel="go"
        onPress={noop}
      />,
    ],
    [
      "bare",
      <IconButton key="c" testID="button" icon="plus" accessibilityLabel="go" onPress={noop} />,
    ],
  ])("without real glass, moves and lights the whole circle under the finger, %s", async (kind, element) => {
    mockRealGlass = false;
    const styleOf = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style);
    const { rerender } = await render(element);
    if (kind === "on glass") {
      expect(within(screen.getByTestId("button")).getByTestId("glass")).toBeTruthy();
    }
    expect(styleOf("button").transform).toEqual([{ scale: 1 }]);
    expect(styleOf("press-highlight").opacity).toBe(0);

    await fireEvent(screen.getByTestId("button"), "pressIn");
    // The Reanimated mock reads its values when it renders.
    await rerender(cloneElement(element, { iconSize: 20 }));

    expect(styleOf("button").transform).toEqual([{ scale: pressed.circleScale }]);
    expect(styleOf("press-highlight").opacity).toBe(pressed.circleHighlight);
    expect(styleOf("button").opacity).toBeUndefined();
  });

  it("takes the ink and the scheme of the wash around it", async () => {
    await renderMobile(
      <InkContext.Provider value={BACKDROP_INK}>
        <GlassIconButton icon="xmark" accessibilityLabel="Close" onPress={() => {}} />
      </InkContext.Provider>,
    );
    expect(glass().colorScheme).toBe("dark");
    expect(symbol().tintColor).toBe(colors.onBackdrop);
  });
});
