import "./scanner-pane-mocks";
import { act, fireEvent, screen, within } from "@testing-library/react-native";
import type { ComponentProps } from "react";
import { StyleSheet, Text, View } from "react-native";

let mockGlass = true;
let mockSideColumn = false;
type Measured = (x: number, y: number, width: number, height: number) => void;
const mockSetOptions = jest.fn();
const mockReplace = jest.fn();
const mockMarker = jest.fn();
const mockNavigation = {
  getState: () => undefined,
  setOptions: (options: unknown) => mockSetOptions(options),
};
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
jest.mock("expo", () => ({
  ...jest.requireActual("expo"),
  requireOptionalNativeModule: (name: string) => (name === "BarColumn" ? {} : null),
  requireNativeView: () => {
    const { View: Native } = require("react-native");
    return (props: object) => <Native testID="bar-column" {...props} />;
  },
}));
jest.mock("react-native-screens/experimental", () => ({
  ScrollViewMarker: ({ children }: { children: unknown }) => {
    mockMarker();
    return children;
  },
}));
jest.mock("@/lib/side-region", () => ({
  ...jest.requireActual("@/lib/side-region"),
  useBarInSideColumn: () => mockSideColumn,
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
import { titleFitsBar } from "@/components/page-title";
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
  mockSideColumn = false;
  layOut(1180, { width: 120 });
});

/** What the layout engine would answer: the width of the page and the natural size of the title. */
function layOut(page: number, title: { width: number; height?: number }) {
  type Host = { measure: (done: Measured) => void; props: { testID?: string } };
  for (const host of [View, Text])
    jest.spyOn(host.prototype as unknown as Host, "measure").mockImplementation(function (
      this: Host,
      done,
    ) {
      if (this.props.testID === "title-measure") done(0, 0, title.width, title.height ?? 34);
      else done(0, 0, page, 44);
    });
}

/** The four buttons of Contacts: three of its own and the search. */
const FOUR_BUTTONS: Partial<ComponentProps<typeof TitledPage>> = {
  actions: ["one", "two", "three"].map((label) => ({ icon: "star", label, onPress: () => {} })),
  search: { label: "Search", placeholder: "Search", query: "", onChange: () => {} },
};

const titleSize = () =>
  StyleSheet.flatten(screen.getByTestId("page-title").props.style).fontSize as number;
const contentTop = () =>
  StyleSheet.flatten(screen.getByTestId("scroll").props.contentContainerStyle).paddingTop;

describe("a page with no Back (H55)", () => {
  it("has its title in the row of the buttons, which stays there as the page scrolls", async () => {
    await renderMobile(<Page />, { insets: { top: 59 } });
    const title = screen.getByRole("header", { name: "Contacts" });
    expect(StyleSheet.flatten(title.props.style)).toMatchObject(type.title);
    expect(title.props.dynamicTypeRamp).toBe("title1");
    const row = StyleSheet.flatten(title.parent?.parent?.props.style);
    expect(row).toMatchObject({ height: 44, justifyContent: "center", top: 59 });
    expect(contentTop()).toBe(59 + 56);

    await scrollTo("scroll", 300);
    expect(screen.getAllByRole("header")).toHaveLength(1);
    expect(screen.getByTestId("page-title")).toBeVisible();
    expect(screen.queryByTestId("bar-title")).toBeNull();
  });

  it.each([
    ["stays in the bar on a 402 pt iPhone", 402, 137, 28],
    ["goes under it on a 375 pt one", 375, 137, 34],
    ["goes under it when the word is longer", 402, 233, 34],
  ])("with four buttons %s", async (_case, width, title, size) => {
    await setWindow(width, 874);
    layOut(width, { width: title });
    await renderMobile(<Page {...FOUR_BUTTONS} />);
    expect(titleSize()).toBe(size);
    expect(screen.getAllByRole("header")).toHaveLength(1);
  });

  it("is never cut, shrunk or kept from growing", async () => {
    for (const width of [137, 400]) {
      layOut(402, { width });
      const { unmount } = await renderMobile(<Page {...FOUR_BUTTONS} />);
      const { props } = screen.getByTestId("page-title");
      expect(props.numberOfLines).toBeUndefined();
      expect(props.adjustsFontSizeToFit).toBeUndefined();
      expect(props.maxFontSizeMultiplier).toBeUndefined();
      await unmount();
    }
  });

  it("goes under the bar when the text is taller than the buttons", async () => {
    await setWindow(1180, 820);
    layOut(1180, { width: 260, height: 70 });
    await renderMobile(<Page />);
    expect(titleSize()).toBe(34);
  });

  it("hands over to the small title once it is under the bar", async () => {
    await setWindow(375, 667);
    layOut(375, { width: 137 });
    await renderMobile(<Page {...FOUR_BUTTONS} />);
    await scrollTo("scroll", 300);
    const headers = screen.getAllByRole("header");
    expect(headers).toHaveLength(1);
    expect(headers[0]?.props.testID).toBe("bar-title");
  });

  it("does not flip while a window is resized around the width where it stops fitting", () => {
    const fits = (pageWidth: number, inBar: boolean) =>
      titleFitsBar({
        title: { width: 120, height: 34 },
        pageWidth,
        lead: 16,
        gutter: 16,
        end: 218,
        windowControls: 0,
        inBar,
      });
    const least = 16 + 120 + 8 + 218 + 16;
    expect(fits(least, true)).toBe(true);
    expect(fits(least - 1, true)).toBe(false);
    expect(fits(least + 1, false)).toBe(false);
    expect(fits(least + 6, false)).toBe(true);
  });

  it("goes under the bar where the window's controls stand on its line", () => {
    const fits = (lead: number) =>
      titleFitsBar({
        title: { width: 120, height: 34 },
        pageWidth: 1000,
        lead,
        gutter: 24,
        end: 100,
        windowControls: 84,
        inBar: true,
      });
    expect(fits(24)).toBe(false);
    expect(fits(140)).toBe(true);
  });

  it("has the whole row where iOS stands the buttons in a side column", async () => {
    mockSideColumn = true;
    await setWindow(420, 300);
    layOut(420, { width: 330 });
    await renderMobile(<Page {...FOUR_BUTTONS} />);
    expect(titleSize()).toBe(28);
  });

  it("is over the Scanner's counters, which start right under the bar", async () => {
    await setWindow(402, 874);
    layOut(402, { width: 109 });
    await renderMobile(<GeneralScannerScreen />, { insets: { top: 59 } });
    expect(titleSize()).toBe(28);
    const surface = screen.getByTestId("scanner-surface");
    expect(within(surface).queryByTestId("page-title")).toBeNull();
    expect(StyleSheet.flatten(surface.props.contentContainerStyle).paddingTop).toBe(59 + 56);
  });

  it.each([
    ["an iPad mini in landscape", 1133, 744],
    ["an iPad mini in portrait", 744, 1133],
    ["a large iPad", 1366, 1024],
  ])("ends the buttons with the rows on %s", async (_name, width, height) => {
    await setWindow(width, height);
    layOut(width, { width: 120 });
    await renderMobile(<Page {...FOUR_BUTTONS} back="/(tabs)/scan" />);
    const nativeEnd = 10;
    expect(screen.getByTestId("bar-column").props.trailingInset + nativeEnd).toBe(
      readingColumn(width).lead,
    );
  });

  it.each([
    ["on a phone", 402, 874, {}],
    ["in a list pane", 1180, 820, { pane: "native" as const }],
  ])("leaves the native bar alone %s", async (_name, width, height, props) => {
    await setWindow(width, height);
    layOut(width, { width: 120 });
    await renderMobile(<Page {...FOUR_BUTTONS} {...props} />);
    expect(screen.queryByTestId("bar-column")?.props.trailingInset ?? 0).toBe(0);
  });

  it("leaves the bar alone where iOS stands the buttons in a side column", async () => {
    mockSideColumn = true;
    await setWindow(951, 669);
    layOut(951, { width: 120 });
    await renderMobile(<Page {...FOUR_BUTTONS} />);
    expect(screen.getByTestId("bar-column").props.trailingInset).toBe(0);
  });

  it("gives a list no title to draw, so no empty header adds to the gap under the bar", async () => {
    const list = jest.fn(() => null);
    await renderMobile(<TitledPage title="Rooms">{list}</TitledPage>, { insets: { top: 59 } });
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ title: null, top: 59 + 56 }));
  });

  it("leaves the row to the search field", async () => {
    mockGlass = false;
    await renderMobile(<Page {...FOUR_BUTTONS} />);
    await fireEvent.press(screen.getByRole("button", { name: "Search" }));
    expect(screen.queryByTestId("page-title")).toBeNull();
  });
});

describe("one title for every page (H55)", () => {
  it.each(
    WINDOWS,
  )("starts the title and the rows on one line on %s", async (_name, width, height) => {
    await setWindow(width, height);
    for (const back of [undefined, "/(tabs)/scan" as const]) {
      const { unmount } = await renderMobile(<Page back={back} />);
      const line = paintedSpan("page-title", width).left;
      expect(paintedSpan("row", width).left).toBe(line);
      expect(line).toBe(readingColumn(width).lead);
      await unmount();
    }

    await renderMobile(<GeneralScannerScreen />);
    expect(paintedSpan("scanner-stats", width).left).toBe(paintedSpan("page-title", width).left);
  });

  it("draws the title of a pushed page at Apple's large size, under the bar", async () => {
    await renderMobile(<Page back="/(tabs)/scan" />, { insets: { top: 59 } });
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
  )("hands over to a small title on a pushed page on %s", async (_n, width, height) => {
    await setWindow(width, height);
    await renderMobile(<Page back="/(tabs)/scan" />);
    expect(screen.getAllByRole("header")).toHaveLength(1);
    expect(screen.queryByTestId("bar-title")).toBeNull();

    await scrollTo("scroll", 300);
    const headers = screen.getAllByRole("header");
    expect(headers).toHaveLength(1);
    expect(headers[0]?.props.testID).toBe("bar-title");
    // Clear of Back, which stands at the leading edge of the bar.
    expect(paintedSpan("bar-title", width).left).toBe(Math.max(84, paintedSpan("row", width).left));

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
