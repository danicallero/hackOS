import { act, renderHook, screen } from "@testing-library/react-native";
import { StatusBar } from "expo-status-bar";
import { Keyboard, Platform, StyleSheet, Text } from "react-native";
import { BACKDROP_INK, useInk } from "@/components/form-ink";
import { WashPage } from "@/components/wash-page";
import { useEndAboveKeyboard } from "@/lib/use-keyboard-open";
import { space } from "@/theme";
import { FOLDED_DUO, paintedSpan, windowWidth } from "./painted-span";
import { renderMobile, testMetrics } from "./render";

let mockFocused = true;
jest.mock("expo-router", () => ({
  ...jest.requireActual("expo-router"),
  useIsFocused: () => mockFocused,
}));
jest.mock("expo-status-bar", () => ({ StatusBar: jest.fn(() => null) }));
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
