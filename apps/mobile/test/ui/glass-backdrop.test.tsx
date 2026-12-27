/** H55: Android glass blurs the page behind it, and stays opaque where that is not possible. */
import { render, screen, within } from "@testing-library/react-native";
import { Platform, Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

jest.mock("expo-blur", () => {
  const { View } = jest.requireActual("react-native");
  return { BlurTargetView: View, BlurView: View };
});
jest.mock("expo-glass-effect", () => ({
  GlassView: () => null,
  isLiquidGlassAvailable: () => false,
}));

import { BACKDROP_INK, InkContext } from "@/components/form-ink";
import { BLUR_INTENSITY, GlassBackdrop, GlassBackdropContent } from "@/components/glass-backdrop";
import { GlassCircle, GlassIconButton } from "@/components/glass-icon-button";
import { WindowModal } from "@/components/window-modal";
import { colors } from "@/theme/colors";

const original = { OS: Platform.OS, Version: Platform.Version };
function platform(OS: string, Version: number) {
  Object.defineProperty(Platform, "OS", { configurable: true, value: OS });
  Object.defineProperty(Platform, "Version", { configurable: true, value: Version });
}
afterEach(() => platform(original.OS, original.Version as number));

const METRICS = {
  frame: { x: 0, y: 0, width: 400, height: 800 },
  insets: { top: 0, right: 0, bottom: 0, left: 0 },
};
const page = (tintColor?: string) => (
  <SafeAreaProvider initialMetrics={METRICS}>
    <GlassBackdrop>
      <GlassBackdropContent>
        <GlassCircle testID="inside">
          <Text>Page</Text>
        </GlassCircle>
      </GlassBackdropContent>
      <GlassCircle testID="bar" tintColor={tintColor}>
        <Text>Tab</Text>
      </GlassCircle>
    </GlassBackdrop>
  </SafeAreaProvider>
);

describe("GlassBackdrop", () => {
  it("blurs behind the bar on Android 12, never inside the blurred page", async () => {
    platform("android", 31);
    await render(page());
    expect(within(screen.getByTestId("bar")).getByTestId("glass-backdrop-fill")).toBeTruthy();
    expect(within(screen.getByTestId("inside")).queryByTestId("glass-backdrop-fill")).toBeNull();
    expect(screen.getByText("Tab")).toBeTruthy();
    expect(screen.getByText("Page")).toBeTruthy();
  });

  it.each([
    ["Android 11", "android", 30],
    ["iOS without Liquid Glass", "ios", 18],
  ])("stays opaque on %s", async (_name, os, version) => {
    platform(os, version);
    await render(page());
    expect(screen.queryByTestId("glass-backdrop-fill")).toBeNull();
    expect(screen.queryByTestId("glass-backdrop-content")).toBeNull();
    expect(screen.getByText("Page")).toBeTruthy();
  });

  it("never blurs a window opened over the page, which would loop with it", async () => {
    platform("android", 36);
    await render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <GlassBackdrop>
          <GlassCircle testID="bar" />
          <WindowModal visible>
            <GlassBackdropContent>
              <Text>Sheet</Text>
            </GlassBackdropContent>
          </WindowModal>
        </GlassBackdrop>
      </SafeAreaProvider>,
    );
    expect(screen.getByText("Sheet")).toBeTruthy();
    expect(screen.queryByTestId("glass-backdrop-content")).toBeNull();
    expect(screen.queryByTestId("glass-backdrop-fill")).toBeNull();
  });

  it("lets the wash through a round button that has nothing to blur", async () => {
    platform("android", 30);
    await render(
      <InkContext.Provider value={BACKDROP_INK}>
        <GlassIconButton accessibilityLabel="Back" icon="chevron.left" onPress={jest.fn()} />
      </InkContext.Provider>,
    );
    expect(screen.getByLabelText("Back")).toHaveStyle({ backgroundColor: colors.onBackdropCard });
  });

  it("keeps a tinted surface solid", async () => {
    platform("android", 36);
    await render(page("#d70015"));
    expect(screen.queryByTestId("glass-backdrop-fill")).toBeNull();
  });

  // R49: the worst page behind it, through expo-blur's own tint (TintStyle.kt) and then the veil.
  it.each([
    ["light", colors.glassLightVeil, { alpha: 0.78, grey: 249 }, 0, 0],
    ["dark", colors.glassDarkVeil, { alpha: 0.69, grey: 25 }, 255, 255],
  ])("keeps the %s label at 4.5:1 over any page", (_name, veil, tint, page, label) => {
    const [r = 0, g = 0, b = 0, a = 0] = (veil.match(/[\d.]+/g) ?? []).map(Number);
    const tintAlpha = tint.alpha * (BLUR_INTENSITY / 100);
    const behind = tint.grey * tintAlpha + page * (1 - tintAlpha);
    const luminance = (rgb: number[]) => {
      const [lr = 0, lg = 0, lb = 0] = rgb.map((v) => {
        const c = v / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
    };
    const surface = luminance([r, g, b].map((v) => v * a + behind * (1 - a)));
    const ink = luminance([label, label, label]);
    const ratio = (Math.max(surface, ink) + 0.05) / (Math.min(surface, ink) + 0.05);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });
});
