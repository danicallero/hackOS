import { act, fireEvent, renderHook, screen } from "@testing-library/react-native";
import { HeaderHeightContext } from "expo-router/react-navigation";
import { StatusBar } from "expo-status-bar";
import { Keyboard, Platform, StyleSheet, Text } from "react-native";
import { BACKDROP_INK, useInk } from "@/components/form-ink";
import type { HeaderAction } from "@/components/header-actions";
import { WashPage } from "@/components/wash-page";
import { SideRegionProvider, sideRegionForInsets } from "@/lib/side-region";
import { useEndAboveKeyboard } from "@/lib/use-keyboard-open";
import { space } from "@/theme";
import { FOLDED_DUO, paintedSpan, windowWidth } from "./painted-span";
import { renderMobile, testMetrics } from "./render";

let mockFocused = true;
let mockOnMac = false;
const mockSetOptions = jest.fn();
jest.mock("@/theme/apple-platform", () => ({ isIPadAppOnMac: () => mockOnMac }));
jest.mock("expo-router", () => ({
  ...jest.requireActual("expo-router"),
  useIsFocused: () => mockFocused,
  useNavigation: () => ({ canGoBack: () => true, setOptions: mockSetOptions }),
}));
jest.mock("expo-status-bar", () => ({ StatusBar: jest.fn(() => null) }));
jest.mock("@/components/header-actions", () => {
  const actual = jest.requireActual("@/components/header-actions");
  return {
    ...actual,
    HeaderActions: ({ right }: { right: HeaderAction[] }) => (
      <actual.DrawnHeaderActions actions={right} />
    ),
  };
});
jest.mock("@/components/navigation", () => ({
  useBackMenuTitle: () => {},
  useWashStackBack: () => {},
}));

function Ink({ testID }: { testID: string }) {
  return <Text testID={testID} style={{ color: useInk().label }} />;
}

it("gives its content and its dock the ink of the wash (H55)", async () => {
  await renderMobile(
    <WashPage wash="destructive" title="Page" dock={<Ink testID="dock" />}>
      <Ink testID="content" />
    </WashPage>,
  );
  for (const place of ["content", "dock"])
    expect(screen.getByTestId(place)).toHaveStyle({ color: BACKDROP_INK.label });
});

it.each([
  ["on screen", true],
  ["under another", false],
])("sets the color of the clock right for a page %s (H55)", async (_place, focused) => {
  mockFocused = focused;
  jest.mocked(StatusBar).mockClear();
  await renderMobile(
    <WashPage wash="destructive" title="Page">
      {null}
    </WashPage>,
  );
  expect(jest.mocked(StatusBar).mock.calls.length > 0).toBe(focused);
});

it.each([
  ["ios", 44],
  ["android", 56],
] as const)("starts under the whole native bar on %s (H55, #1935)", async (os, bar) => {
  jest.replaceProperty(Platform, "OS", os);
  await renderMobile(
    <WashPage wash="destructive" title="Page" testID="scroll">
      {null}
    </WashPage>,
  );
  const { paddingTop } = StyleSheet.flatten(
    screen.getByTestId("scroll").props.contentContainerStyle,
  );
  expect(paddingTop).toBe(testMetrics.insets.top + bar + space.sm);
  jest.restoreAllMocks();
});

it("starts under the bar of a folded Duo, where the open search stands (H55, #2018)", async () => {
  const { page } = FOLDED_DUO;
  const bar = 82;
  await renderMobile(
    <SideRegionProvider value={sideRegionForInsets(page)}>
      <HeaderHeightContext.Provider value={bar}>
        <WashPage wash="destructive" title="Page" testID="scroll">
          {null}
        </WashPage>
      </HeaderHeightContext.Provider>
    </SideRegionProvider>,
    { insets: { ...page, top: 0 } },
  );
  const { paddingTop } = StyleSheet.flatten(
    screen.getByTestId("scroll").props.contentContainerStyle,
  );
  expect(paddingTop).toBe(bar + space.sm);
});

it("scrolls to its field once the page has made room for the keyboard, not before (H55)", async () => {
  const listeners: Record<string, () => void> = {};
  const listen = jest.spyOn(Keyboard, "addListener").mockImplementation((name, listener) => {
    listeners[name] = listener as () => void;
    return { remove: jest.fn() } as never;
  });
  const scrollToEnd = jest.fn();
  const { result } = await renderHook(() => useEndAboveKeyboard({ current: { scrollToEnd } }));
  result.current();
  await act(() => (listeners.keyboardWillShow ?? listeners.keyboardDidShow)?.());
  expect(scrollToEnd).not.toHaveBeenCalled();
  result.current();
  expect(scrollToEnd).toHaveBeenCalledTimes(1);
  listen.mockRestore();
});

it("listens to the layout of its scroll view (H55)", async () => {
  await renderMobile(
    <WashPage wash="destructive" title="Page" testID="page">
      {null}
    </WashPage>,
  );
  expect(screen.getByTestId("page").props.onLayout).toEqual(expect.any(Function));
});

describe("a page that searches (#1997)", () => {
  const search = { label: "Search", placeholder: "Find", query: "", onChange: jest.fn() };
  const page = (
    <WashPage wash="destructive" title="Page" testID="page" search={search}>
      {null}
    </WashPage>
  );
  beforeEach(() => {
    mockSetOptions.mockClear();
    search.onChange.mockClear();
  });
  afterEach(() => {
    mockOnMac = false;
    jest.restoreAllMocks();
  });

  it("does not run to its end when the keyboard opens", async () => {
    await renderMobile(page);
    expect(screen.getByTestId("page").props.onLayout).toBeUndefined();
  });

  it("puts the keyboard away with the field on Android", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    const dismiss = jest.spyOn(Keyboard, "dismiss");
    await renderMobile(page);
    await act(async () => fireEvent.press(screen.getByRole("button", { name: "Search" })));
    await act(async () => fireEvent.press(screen.getByRole("button", { name: "Cancel" })));
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(screen.queryByPlaceholderText("Find")).toBeNull();
  });

  it("opens a field of its own on a Mac, where UIKit's search crashes (H47)", async () => {
    mockOnMac = true;
    await renderMobile(page);
    await act(async () => fireEvent.press(screen.getByRole("button", { name: "Search" })));
    await act(async () => fireEvent.changeText(screen.getByPlaceholderText("Find"), "rust"));
    expect(search.onChange).toHaveBeenLastCalledWith("rust");
    await act(async () => fireEvent.press(screen.getByRole("button", { name: "Cancel" })));
    expect(search.onChange).toHaveBeenLastCalledWith("");
    expect(screen.queryByPlaceholderText("Find")).toBeNull();
    for (const [options] of mockSetOptions.mock.calls)
      expect(options).not.toHaveProperty("headerSearchBarOptions");
  });
});

it("draws its symbol under the Duo's side column and keeps its content beside it (H55, #1916)", async () => {
  const { page, width } = FOLDED_DUO;
  const restore = windowWidth(width);
  await renderMobile(
    <WashPage wash="destructive" title="Page" testID="scroll">
      <Text testID="content" />
    </WashPage>,
    { insets: page },
  );
  expect(paintedSpan("scroll", width, page)).toEqual({ left: 0, right: width });
  expect(paintedSpan("content", width, page)).toEqual({
    left: space.lg,
    right: width - page.right - space.lg,
  });
  await act(async () => restore());
});

it("fades what passes under Back into its own wash, never into a blur alone (H55)", async () => {
  await renderMobile(
    <WashPage wash="destructive" title="Page">
      <Text>Row</Text>
    </WashPage>,
  );
  expect(screen.getByTestId("edge-backdrop")).toBeTruthy();
  expect(JSON.stringify(screen.toJSON())).not.toContain('"intensity"');
});
