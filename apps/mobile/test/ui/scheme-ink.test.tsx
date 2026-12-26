import { render, screen } from "@testing-library/react-native";
import * as ReactNative from "react-native";

jest.mock("@/lib/api", () => ({ apiFetch: jest.fn() }));

let mockGlass = true;
jest.mock("@/components/glass-view", () => ({ isRealLiquidGlassAvailable: () => mockGlass }));

afterEach(() => jest.restoreAllMocks());

it("the page's ink follows the scheme while the app is open on Android (H55)", async () => {
  jest.replaceProperty(ReactNative.Platform, "OS", "android");
  const { useInk } = require("@/components/form-ink");
  const scheme = jest.spyOn(ReactNative.Appearance, "getColorScheme").mockReturnValue("light");
  function Line() {
    return <ReactNative.Text style={{ color: useInk().label }}>x</ReactNative.Text>;
  }
  await render(<Line />);
  const light = screen.getByText("x").props.style.color;
  scheme.mockReturnValue("dark");
  await screen.rerender(<Line />);
  expect(screen.getByText("x").props.style.color).not.toBe(light);
});

it("a sheet's tint is see-through only over Liquid Glass (H55)", () => {
  const { activityTint, sheetTint } = require("@/components/activity-hero");
  mockGlass = true;
  expect(activityTint("meal")).toMatch(/, 0\.6\)$/);
  mockGlass = false;
  expect(activityTint("meal")).toMatch(/, 1\)$/);
  expect(sheetTint("255, 230, 80")).toMatch(/, 1\)$/);
});
