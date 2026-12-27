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
const ONLY_FADES = { springs: 0, fades: [ReduceMotion.Never] };
const motion = () => ({
  springs: jest.mocked(withSpring).mock.calls.length,
  fades: [...new Set(jest.mocked(withTiming).mock.calls.map(([, config]) => config?.reduceMotion))],
});

beforeEach(() => jest.clearAllMocks());

describe("controls under Reduce Motion (H55)", () => {
  it("fades a pressed control and does not move it", async () => {
    await render(<PressableFeedback accessibilityRole="button" feedback="scale" />);
    await fireEvent(screen.getByRole("button"), "pressIn");
    expect(motion()).toEqual(ONLY_FADES);
  });

  it("fades the switch's color and does not slide its thumb", async () => {
    await render(<IosSwitch value accessibilityLabel="x" />);
    expect(motion()).toEqual(ONLY_FADES);
  });
});
