import { fireEvent, screen } from "@testing-library/react-native";
import { Platform, StyleSheet } from "react-native";
import * as Reanimated from "react-native-reanimated";
import { BACKDROP_INK, InkContext, PAGE_INK, switchOffTrack } from "@/components/form-ink";
import { AppSwitch } from "@/components/native-ui";
import { renderMobile } from "./render";

// Android draws UIKit's switch (IosSwitch) instead of the Material Switch.

// The stock jest Switch drops color props; expose them to assert what AppSwitch passes.
jest.mock("react-native/Libraries/Components/Switch/Switch", () => {
  const Native = require("react-native");
  return {
    __esModule: true,
    default: (props: object) => require("react").createElement(Native.View, props),
  };
});
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/components/glass-view", () => ({
  GlassView: () => null,
  isRealLiquidGlassAvailable: () => false,
}));
jest.mock("@/theme/colors", () => ({
  colors: new Proxy({}, { get: (_t, name) => `token:${String(name)}` }),
}));

const originalOs = Platform.OS;
afterEach(() => {
  Platform.OS = originalOs;
});

async function renderSwitch() {
  await renderMobile(<AppSwitch accessibilityLabel="x" value onValueChange={() => {}} />);
  return screen.getByLabelText("x");
}

describe("AppSwitch", () => {
  it("draws the UIKit-style switch on Android and reports the toggled value", async () => {
    Platform.OS = "android";
    const onValueChange = jest.fn();
    await renderMobile(
      <AppSwitch accessibilityLabel="x" value={false} onValueChange={onValueChange} />,
    );
    const control = screen.getByRole("switch");
    expect(control.props.accessibilityState).toEqual({ checked: false, disabled: false });
    await fireEvent.press(control);
    expect(onValueChange).toHaveBeenCalledWith(true);
  });

  it("draws the off track for the page it is on, on both platforms (H55)", async () => {
    expect(switchOffTrack(PAGE_INK)).toBe("token:separator");
    const offTrack = String(switchOffTrack(BACKDROP_INK));
    const onWash = (
      <InkContext.Provider value={BACKDROP_INK}>
        <AppSwitch accessibilityLabel="x" value={false} onValueChange={jest.fn()} />
      </InkContext.Provider>
    );
    Platform.OS = "ios";
    const ios = await renderMobile(onWash);
    expect(screen.getByLabelText("x").props.ios_backgroundColor).toBe(offTrack);
    await ios.unmount();
    Platform.OS = "android";
    const mix = jest.spyOn(Reanimated, "interpolateColor");
    await renderMobile(onWash);
    expect(mix).toHaveBeenCalledWith(0, [0, 1], [offTrack, "token:success"]);
  });

  it("leaves the native iOS control untouched", async () => {
    Platform.OS = "ios";
    const props = (await renderSwitch()).props;
    expect(props.trackColor).toBeUndefined();
    expect(props.thumbColor).toBeUndefined();
  });

  it("sits in the middle of any row, whatever style it is given (H55, #1974)", async () => {
    Platform.OS = "ios";
    await renderMobile(
      <>
        <AppSwitch accessibilityLabel="plain" value onValueChange={() => {}} />
        <AppSwitch accessibilityLabel="styled" style={{ marginLeft: 12 }} value />
      </>,
    );
    for (const name of ["plain", "styled"])
      expect(StyleSheet.flatten(screen.getByLabelText(name).props.style).alignSelf).toBe("center");
    expect(StyleSheet.flatten(screen.getByLabelText("styled").props.style).marginLeft).toBe(12);
  });
});
