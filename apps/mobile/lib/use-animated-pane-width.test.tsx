import { render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import Animated from "react-native-reanimated";
import { useAnimatedPaneWidth } from "@/lib/use-animated-pane-width";

let mockReduced = false;
let mockAnimatedStyleLost = false;
const mockTiming = jest.fn((_value: number, _options: unknown) => _value);

jest.mock("react-native-reanimated", () => {
  const actual = jest.requireActual("react-native-reanimated/mock");
  return {
    ...actual,
    __esModule: true,
    default: actual.default ?? actual,
    useReducedMotion: () => mockReduced,
    useAnimatedStyle: (style: () => object) => (mockAnimatedStyleLost ? {} : style()),
    withTiming: (value: number, options: unknown) => {
      mockTiming(value, options);
      return value;
    },
  };
});

function Probe({ target }: { target: number }) {
  const style = useAnimatedPaneWidth(target);
  return <Animated.View testID="pane" style={style} />;
}

const widthOf = (node: { props: Record<string, unknown> }) =>
  (StyleSheet.flatten(node.props.style as never) as { width?: number }).width;

describe("useAnimatedPaneWidth", () => {
  beforeEach(() => {
    mockReduced = false;
    mockAnimatedStyleLost = false;
    mockTiming.mockClear();
  });

  it("sits on the target at first without animating a jump from zero", async () => {
    const screen = await render(<Probe target={470} />);
    expect(widthOf(screen.getByTestId("pane"))).toBe(470);
  });

  it("animates a changed target with the base duration", async () => {
    const screen = await render(<Probe target={380} />);
    mockTiming.mockClear();
    await screen.rerender(<Probe target={470} />);
    expect(mockTiming).toHaveBeenCalledWith(470, expect.objectContaining({ duration: 250 }));
  });

  it("snaps when reduced motion is on", async () => {
    mockReduced = true;
    const screen = await render(<Probe target={380} />);
    mockTiming.mockClear();
    await screen.rerender(<Probe target={470} />);
    expect(mockTiming).not.toHaveBeenCalled();
    expect(widthOf(screen.getByTestId("pane"))).toBe(470);
  });

  // #1908: Reanimated gives React nothing for a style attached after the first render, as when a
  // foldable unfolds into two panes. The list pane collapsed when its first update was lost.
  it("keeps its width when the animated style never reaches the view", async () => {
    mockAnimatedStyleLost = true;
    const screen = await render(<Probe target={345} />);
    expect(widthOf(screen.getByTestId("pane"))).toBe(345);
  });
});
