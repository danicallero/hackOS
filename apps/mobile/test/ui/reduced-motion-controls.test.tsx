import { fireEvent, render, screen } from "@testing-library/react-native";
import { ReduceMotion, withSpring, withTiming } from "react-native-reanimated";
import { IosSwitch } from "@/components/ios-switch";
import { PressableFeedback } from "@/components/pressable-feedback";

jest.mock("@/lib/haptics", () => require("./haptics-mock").hapticsMock());
jest.mock("react-native-reanimated", () => {
  const mock = require("./reanimated-mock").reanimatedMock();
  return {
    ...mock,
    interpolateColor: (_value: number, _range: number[], [first]: string[]) => first,
    useReducedMotion: () => true,
    withSpring: jest.fn(mock.withSpring),
    withTiming: jest.fn(mock.withTiming),
  };
});

/** Reanimated skips a fade under Reduce Motion unless it is told otherwise. */
const expectOnlyFades = () => {
  expect(withSpring).not.toHaveBeenCalled();
  expect(withTiming).toHaveBeenCalled();
  for (const [, config] of jest.mocked(withTiming).mock.calls)
    expect(config?.reduceMotion).toBe(ReduceMotion.Never);
};

beforeEach(() => jest.clearAllMocks());

describe("controls under Reduce Motion (H55)", () => {
  it("fades a pressed control and does not move it", async () => {
    await render(<PressableFeedback accessibilityRole="button" feedback="scale" />);
    await fireEvent(screen.getByRole("button"), "pressIn");
    expectOnlyFades();
  });

  it("fades the switch's color and does not slide its thumb", async () => {
    await render(<IosSwitch value accessibilityLabel="x" />);
    expectOnlyFades();
  });
});
