import { act, render } from "@testing-library/react-native";
import { Text } from "react-native";

type DragEvent = { translationY?: number; velocityY?: number };
type Handler = (event: DragEvent) => void;
const mockDrag: Record<"onStart" | "onUpdate" | "onEnd", Handler> = {
  onStart: () => {},
  onUpdate: () => {},
  onEnd: () => {},
};
jest.mock("react-native-gesture-handler", () => {
  const { View } = require("react-native");
  const pan = {
    activeOffsetY: () => pan,
    onStart: (handler: Handler) => Object.assign(mockDrag, { onStart: handler }) && pan,
    onUpdate: (handler: Handler) => Object.assign(mockDrag, { onUpdate: handler }) && pan,
    onEnd: (handler: Handler) => Object.assign(mockDrag, { onEnd: handler }) && pan,
  };
  return {
    Gesture: { Pan: () => pan },
    GestureDetector: ({ children }: { children: unknown }) => children,
    GestureHandlerRootView: View,
  };
});

const mockSprings: { to: number; done?: (finished: boolean) => void }[] = [];
jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("react-native-reanimated"),
  __esModule: true,
  default: jest.requireActual("react-native-reanimated").default,
  runOnJS: (callback: unknown) => callback,
  withSpring: (to: number, _config: unknown, done?: (finished: boolean) => void) => {
    mockSprings.push({ to, done });
    return to;
  },
}));

import { RisingCard } from "@/components/rising-card";

const card = (closing: boolean, onClosed: () => void) => (
  <RisingCard closing={closing} onClosed={() => onClosed()} onDismiss={() => {}}>
    <Text>card</Text>
  </RisingCard>
);

describe("RisingCard (H55, H59, #1948)", () => {
  beforeEach(() => {
    mockSprings.length = 0;
  });

  it("keeps closing when a finger lands on it on its way out", async () => {
    const view = await render(card(false, () => {}));
    await view.rerender(card(true, () => {}));
    const springs = mockSprings.length;
    expect(mockSprings.at(-1)?.to).toBeGreaterThan(0);

    await act(async () => {
      mockDrag.onStart({});
      mockDrag.onUpdate({ translationY: 40 });
      mockDrag.onEnd({ velocityY: 0 });
    });
    expect(mockSprings).toHaveLength(springs);
  });

  it("does not start its spring again on every render of the page inside", async () => {
    const view = await render(card(false, () => {}));
    const springs = mockSprings.length;
    await view.rerender(card(false, () => {}));
    expect(mockSprings).toHaveLength(springs);
  });

  it("leaves the route once", async () => {
    const onClosed = jest.fn();
    const view = await render(card(true, onClosed));
    await act(async () => mockSprings.at(-1)?.done?.(true));
    await view.rerender(card(true, onClosed));
    await act(async () => mockSprings.at(-1)?.done?.(true));
    expect(onClosed).toHaveBeenCalledTimes(1);
  });
});
