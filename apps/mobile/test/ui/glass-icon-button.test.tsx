import { fireEvent, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { FormCard } from "@/components/form-card";
import { BACKDROP_INK, InkContext } from "@/components/form-ink";
import { GlassIconButton } from "@/components/glass-icon-button";
import { FloatingGlassButton, LegacyBackButton } from "@/components/native-ui";
import { colors, MIN_TARGET, pressed } from "@/theme";
import { renderMobile } from "./render";

const mockSymbol = jest.fn();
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
    isRealLiquidGlassAvailable: () => true,
  };
});

const glass = () => screen.getByTestId("glass").props;
const symbol = () => mockSymbol.mock.calls.at(-1)?.[0];

describe("GlassIconButton (H55)", () => {
  beforeEach(() => mockSymbol.mockClear());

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

  it("is white on a wash when it confirms, as the filled text button is", async () => {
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
    expect(tints).toEqual([undefined, colors.onBackdrop]);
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
