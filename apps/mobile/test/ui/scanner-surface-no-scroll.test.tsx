import { act, fireEvent, screen, within } from "@testing-library/react-native";
import { Dimensions, ScrollView, StyleSheet } from "react-native";

jest.mock("expo-router", () => ({ useIsFocused: () => true }));
jest.mock("@/theme/colors", () => ({
  colors: new Proxy({}, { get: (_target, key) => (key === "__esModule" ? false : "black") }),
}));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/components/scanner-code-entry", () => ({ ScannerCodeEntry: () => null }));
jest.mock("@/components/top-edge-blur", () => {
  const { View } = require("react-native");
  return {
    TopEdgeBlur: ({ height, painted }: { height: number; painted?: boolean }) => (
      <View testID={painted ? "painted-edge" : "blurred-edge"} style={{ height }} />
    ),
  };
});
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
jest.mock("@/lib/router-tabs-inset", () => ({ useRouterTabBarBottomInset: () => 0 }));
jest.mock("@/components/scanner-action-button", () => {
  const { Text } = require("react-native");
  const ScannerActionButton = (props: { label: string; size?: string; onPress?: () => void }) => (
    <Text onPress={props.onPress}>{`${props.label}:${props.size}`}</Text>
  );
  return {
    ScannerActionButton,
    ScannerActionRow: (props: { actions: { label: string }[]; size?: string }) =>
      props.actions.map(({ label }) => (
        <ScannerActionButton key={label} label={label} size={props.size} />
      )),
  };
});

import { SafeAreaProvider } from "react-native-safe-area-context";
import { PAGE_TOP_GAP } from "@/components/page-title";
import { NfcScannerSurface } from "@/components/scanner-nfc-surface";
import { readingColumn } from "@/theme/layout-participant";
import { renderMobile, testMetrics } from "./render";

async function resize(height: number) {
  await act(async () => {
    fireEvent(screen.getByTestId("scanner-surface"), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 440, height } },
    });
  });
}

async function setFontScale(fontScale: number) {
  const window = Dimensions.get("window");
  await act(async () => {
    Dimensions.set({ window: { ...window, fontScale }, screen: { ...window, fontScale } });
  });
}

const ACTIONS = ["scannerViewPeople", "scannerCamera", "scannerEnterManually"];

describe("scanner surface (H22-H26)", () => {
  beforeEach(() => setFontScale(1));
  afterEach(() => setFontScale(1));

  it("does not scroll at standard text sizes and keeps every action when the pane is short", async () => {
    await renderMobile(
      <NfcScannerSurface
        title="Scanner"
        column={readingColumn(440)}
        onCamera={() => {}}
        onOpenPeople={() => {}}
        onValue={() => {}}
        scanningEnabled
      />,
    );
    expect(JSON.stringify(screen.toJSON())).not.toContain("RCTScrollView");

    await resize(800);
    expect(screen.getByText("scannerCamera:large")).toBeTruthy();
    expect(screen.getByText("scannerEnterManually:large")).toBeTruthy();

    await resize(330);
    for (const label of ["scannerViewPeople", "scannerCamera", "scannerEnterCode"]) {
      expect(screen.getByText(`${label}:compact`)).toBeTruthy();
    }
    expect(JSON.stringify(screen.toJSON())).not.toContain("RCTScrollView");
  });

  // React Native's multipliers for iOS's five accessibility text sizes.
  it.each([
    1.786, 2.143, 2.643, 3.143, 3.571,
  ])("scrolls to every action and to the NFC button at text size %s (#1906)", async (fontScale) => {
    await setFontScale(fontScale);
    await renderMobile(
      <NfcScannerSurface
        title="Scanner"
        column={readingColumn(440)}
        onCamera={() => {}}
        onNfc={() => {}}
        onOpenPeople={() => {}}
        onValue={() => {}}
        scanningEnabled
      />,
    );
    await resize(330);

    const surface = screen.getByTestId("scanner-surface");
    expect(surface.type).toBe("RCTScrollView");
    expect(StyleSheet.flatten(surface.props.contentContainerStyle)).toMatchObject({
      flexGrow: 1,
      paddingTop: testMetrics.insets.top + PAGE_TOP_GAP,
    });
    for (const label of ACTIONS) {
      expect(within(surface).getByText(`${label}:large`)).toBeTruthy();
    }
    expect(within(surface).getByTestId("scanner-nfc-toggle")).toBeTruthy();
    expect(within(surface).getByText("scannerNfcIdle")).toBeTruthy();
  });

  it("brings a failed scan into view, and clears it when a new capture starts (#1906)", async () => {
    await setFontScale(3.571);
    const onDismissError = jest.fn();
    const surface = (error: string | null) => (
      <NfcScannerSurface
        title="Scanner"
        column={readingColumn(440)}
        error={error}
        onCamera={() => {}}
        onDismissError={onDismissError}
        onValue={() => {}}
        scanningEnabled
      />
    );
    const view = await renderMobile(surface(null));
    const scrollTo = jest.fn();
    jest
      .spyOn(ScrollView.prototype as unknown as ScrollView, "scrollTo")
      .mockImplementation(scrollTo);
    await view.rerender(
      <SafeAreaProvider initialMetrics={testMetrics}>{surface("Unknown badge")}</SafeAreaProvider>,
    );
    await act(async () => {
      fireEvent(screen.getByTestId("scanner-error"), "layout", {
        nativeEvent: { layout: { x: 0, y: 640, width: 440, height: 90 } },
      });
    });
    expect(screen.getByText("Unknown badge")).toBeTruthy();
    expect(scrollTo).toHaveBeenCalledWith({ y: 640, animated: true });

    await fireEvent.press(screen.getByText("scannerEnterManually:large"));
    expect(onDismissError).toHaveBeenCalledTimes(1);
  });
});
