import { act, render } from "@testing-library/react-native";
import type * as ExpoNavigationBar from "expo-navigation-bar";

const mockSetStyle = jest.fn(async (_style: string) => undefined);
const mockSetHidden = jest.fn(async (_hidden: boolean) => undefined);
jest.mock("../node_modules/expo-navigation-bar/src/ExpoNavigationBar", () => ({
  __esModule: true,
  default: {
    setStyle: (style: string) => mockSetStyle(style),
    setHidden: (hidden: boolean) => mockSetHidden(hidden),
  },
}));

const { NavigationBar } = jest.requireActual<typeof ExpoNavigationBar>(
  "../node_modules/expo-navigation-bar/src/NavigationBar.android",
);

const settled = () => act(async () => new Promise((resolve) => setImmediate(resolve)));

it("asks nothing of a window that is gone, and styles the next one again (H55, #1997)", async () => {
  const first = await render(<NavigationBar style="auto" />);
  await settled();
  expect(mockSetStyle).toHaveBeenCalledTimes(1);

  await first.unmount();
  await settled();
  expect(mockSetStyle).toHaveBeenCalledTimes(1);
  expect(mockSetHidden).not.toHaveBeenCalled();

  await render(<NavigationBar style="auto" />);
  await settled();
  expect(mockSetStyle).toHaveBeenCalledTimes(2);
  expect(mockSetHidden).not.toHaveBeenCalled();
});
