import { screen } from "@testing-library/react-native";
import { StatusBar } from "expo-status-bar";
import { Text } from "react-native";
import { BACKDROP_INK, useInk } from "@/components/form-ink";
import { WashPage } from "@/components/wash-page";
import { renderMobile } from "./render";

let mockFocused = true;
jest.mock("expo-router", () => ({
  ...jest.requireActual("expo-router"),
  useIsFocused: () => mockFocused,
}));
jest.mock("expo-status-bar", () => ({ StatusBar: jest.fn(() => null) }));
jest.mock("@/components/navigation", () => ({ useBackMenuTitle: () => {} }));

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
