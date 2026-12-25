import "./scanner-pane-mocks";
import { act, fireEvent, screen } from "@testing-library/react-native";
import type { ComponentProps } from "react";
import { StyleSheet, Text, View } from "react-native";

let mockGlass = true;
type Measured = (x: number, y: number, width: number, height: number) => void;
const mockSetOptions = jest.fn();
const mockReplace = jest.fn();
const mockMarker = jest.fn();
const mockNavigation = { setOptions: (options: unknown) => mockSetOptions(options) };
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => require("react").useEffect(effect, [effect]),
  useIsFocused: () => true,
  useLocalSearchParams: () => ({}),
  useNavigation: () => mockNavigation,
  usePathname: () => "/scan",
  useRouter: () => ({
    canGoBack: () => false,
    push: jest.fn(),
    replace: mockReplace,
    setParams: jest.fn(),
  }),
  useRoute: () => ({ key: "page" }),
  useScrollToTop: () => {},
}));
jest.mock("expo-router/stack", () => {
  const Toolbar = Object.assign(() => null, { Button: () => null, Label: () => null });
  const Stack = { Screen: () => null, Toolbar };
  return { __esModule: true, Stack, default: Stack };
});
jest.mock("@/components/glass-view", () => ({
  GlassView: require("react-native").View,
  isRealLiquidGlassAvailable: () => mockGlass,
}));
jest.mock("react-native-screens/experimental", () => ({
  ScrollViewMarker: ({ children }: { children: unknown }) => {
    mockMarker();
    return children;
  },
}));
jest.mock("@/components/scanner-queue-button", () => ({ ScannerQueueButton: () => null }));
jest.mock("@/components/person-operations-screen", () => ({ PersonOperationsScreen: () => null }));
jest.mock("@/components/scanner-code-entry", () => ({ ScannerCodeEntry: () => null }));
jest.mock("@/components/scanner-action-button", () => ({
  ScannerActionButton: () => null,
  ScannerActionRow: () => null,
}));
jest.mock("@/lib/scanner-db", () => ({ listScannerPeople: async () => [] }));
jest.mock("@/lib/use-scanner", () => ({
  useScannerSync: () => ({ lastSync: null, serverSnapshot: { people: [] }, queue: [] }),
}));
// Without the camera and the NFC session, which only stand beside the surface.
jest.mock("@/components/QrCamera", () => ({
  QrCamera: (props: { surface: object }) => {
    const { NfcScannerSurface } = jest.requireActual("@/components/scanner-nfc-surface");
    return (
      <NfcScannerSurface
        {...props.surface}
        onCamera={() => {}}
        onValue={() => {}}
        scanningEnabled
      />
    );
  },
}));
jest.mock("@/components/scanner-stat-block", () => ({
  ScannerStatBlock: () => {
    const { View: Block } = require("react-native");
    return <Block testID="scanner-stats" />;
  },
}));
jest.mock("@/components/pane-native-stack", () => ({
  ...jest.requireActual("@/components/pane-native-stack"),
  NATIVE_PANE_STACK: true,
}));
jest.mock("@/components/pane-people-stack", () => ({
  PanePeopleStack: ({ children, enabled }: { children: unknown; enabled: boolean }) => {
    const { View: Pane } = require("react-native");
    const { PANE_BAR_INSET } = require("@/theme/screen-title");
    return <Pane style={{ paddingHorizontal: enabled ? PANE_BAR_INSET : 0 }}>{children}</Pane>;
  },
}));

import { GeneralScannerScreen } from "@/components/general-scanner-screen";
import { TitledPage } from "@/components/titled-page";
import { hiddenBarTitle } from "@/lib/screen-header-options";
import { type } from "@/theme";
import { readingColumn } from "@/theme/layout-participant";
import { paintedSpan } from "./painted-span";
import { renderMobile } from "./render";
import { setWindow } from "./scanner-pane-mocks";

/** Where the title stands on screen once the page has moved by `offset`. */
async function scrollTo(testID: string, offset: number) {
  jest
    .spyOn(
      Text.prototype as unknown as { measureInWindow: (done: Measured) => void },
      "measureInWindow",
    )
    .mockImplementation((done) => done(0, 103 - offset, 200, 41));
  await act(async () => {
    fireEvent.scroll(screen.getByTestId(testID), {
      nativeEvent: { contentOffset: { x: 0, y: offset } },
    });
  });
}

function Page(props: Partial<ComponentProps<typeof TitledPage>>) {
  return (
    <TitledPage title="Contacts" testID="scroll" {...props}>
      <View testID="row" />
    </TitledPage>
  );
}

const WINDOWS = [
  ["an iPhone", 390, 844],
  ["a windowed iPad", 565, 900],
  ["an iPad mini in portrait", 744, 1133],
  ["an iPad in portrait", 820, 1180],
  ["an iPad in landscape", 1180, 820],
  ["a wide Mac window", 2380, 1300],
] as const;

beforeEach(() => {
  mockMarker.mockClear();
  mockGlass = true;
});

describe("one title for every tab (H55)", () => {
  it.each(
    WINDOWS,
  )("starts the title and the rows on one line on %s", async (_name, width, height) => {
    await setWindow(width, height);
    const { unmount } = await renderMobile(<Page />);
    const line = paintedSpan("page-title", width).left;
    expect(paintedSpan("row", width).left).toBe(line);
    expect(line).toBe(readingColumn(width).lead);
    await unmount();

    await renderMobile(<GeneralScannerScreen />);
    expect(paintedSpan("scanner-stats", width).left).toBe(paintedSpan("page-title", width).left);
  });

  it("draws the title at Apple's large size, under the bar", async () => {
    await renderMobile(<Page />, { insets: { top: 59 } });
    const title = screen.getByRole("header", { name: "Contacts" });
    expect(StyleSheet.flatten(title.props.style)).toMatchObject(type.largeTitle);
    expect(title.props.dynamicTypeRamp).toBe("largeTitle");
    const content = StyleSheet.flatten(screen.getByTestId("scroll").props.contentContainerStyle);
    expect(content.paddingTop).toBe(59 + 56);
  });

  it("keeps the name in the native bar for Back, and out of sight", async () => {
    await renderMobile(<Page />);
    expect(mockSetOptions).toHaveBeenLastCalledWith(
      expect.objectContaining({
        headerTitle: hiddenBarTitle,
        title: "Contacts",
      }),
    );
  });

  it.each(
    WINDOWS,
  )("hands over to a small title on the same line on %s", async (_n, width, height) => {
    await setWindow(width, height);
    await renderMobile(<Page />);
    expect(screen.getAllByRole("header")).toHaveLength(1);
    expect(screen.queryByTestId("bar-title")).toBeNull();

    await scrollTo("scroll", 300);
    const headers = screen.getAllByRole("header");
    expect(headers).toHaveLength(1);
    expect(headers[0]?.props.testID).toBe("bar-title");
    expect(paintedSpan("bar-title", width).left).toBe(paintedSpan("row", width).left);

    await scrollTo("scroll", 0);
    expect(screen.getAllByRole("header")[0]?.props.testID).toBe("page-title");
  });

  it("draws the same page without glass, with no native bar", async () => {
    mockGlass = false;
    await setWindow(820, 1180);
    await renderMobile(<Page />);
    expect(mockSetOptions).toHaveBeenLastCalledWith({ headerShown: false });
    expect(paintedSpan("page-title", 820).left).toBe(paintedSpan("row", 820).left);
  });

  it("draws Back where the platform has none, and goes to the owner of a page opened on its own", async () => {
    mockGlass = false;
    await renderMobile(<Page back="/(tabs)/scan" />);
    await fireEvent.press(screen.getByRole("button", { name: "back" }));
    expect(mockReplace).toHaveBeenCalledWith("/(tabs)/scan");
  });

  it("starts a list that pins its headers below a solid bar, with the title on the same line", async () => {
    mockGlass = false;
    await renderMobile(<Page />);
    const top = () =>
      StyleSheet.flatten(screen.getByTestId("scroll").props.contentContainerStyle).paddingTop;
    const free = top();
    await screen.unmount();
    const { root } = await renderMobile(<Page pinned="band" />);
    const band = root?.queryAll((node) => StyleSheet.flatten(node.props.style)?.paddingTop > 0)[0];
    expect(top() + StyleSheet.flatten(band?.props.style).paddingTop).toBe(free);
  });

  it("counts what a list insets itself by, so its title rests where every other one does", async () => {
    await renderMobile(<Page pinned={50} />, { insets: { top: 59 } });
    const content = StyleSheet.flatten(screen.getByTestId("scroll").props.contentContainerStyle);
    expect(content.paddingTop).toBe(59 + 56 - 50);
    await scrollTo("scroll", -50);
    expect(screen.queryByTestId("bar-title")).toBeNull();
  });

  it("mounts no edge marker around a list that is not ready, which aborts the iOS app", async () => {
    await renderMobile(<TitledPage title="Schedule">{() => null}</TitledPage>);
    expect(mockMarker).not.toHaveBeenCalled();
  });
});
