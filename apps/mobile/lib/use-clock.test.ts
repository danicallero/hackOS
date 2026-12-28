import { act, renderHook } from "@testing-library/react-native";
import { useClock } from "./use-clock";

let mockFocused = true;
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => {
    const focused = mockFocused;
    require("react").useEffect(() => (focused ? effect() : undefined), [effect, focused]);
  },
}));

const later = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

it("stops under another page and tells the right time on the way back (H55)", async () => {
  jest.useFakeTimers({ now: 0 });
  let renders = 0;
  const { result, rerender } = await renderHook(() => {
    renders++;
    return useClock(5_000);
  });
  expect(renders).toBe(1);
  await later(5_000);
  expect(result.current).toBe(5_000);

  mockFocused = false;
  await rerender(undefined);
  const covered = renders;
  await later(60_000);
  expect([result.current, renders]).toEqual([5_000, covered]);

  mockFocused = true;
  await rerender(undefined);
  expect(result.current).toBe(65_000);
  jest.useRealTimers();
});
