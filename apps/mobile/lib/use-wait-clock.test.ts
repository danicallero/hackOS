import { formatEta } from "@hackos/shared/queue-ladder";
import { act, renderHook } from "@testing-library/react-native";
import { setEventTimeZone } from "./event-time";
import { useWaitClock } from "./use-wait-clock";

jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => require("react").useEffect(effect, [effect]),
}));
jest.mock("./i18n", () => ({ useLocale: () => ({ language: "es" }) }));
jest.mock("./clock-options", () => ({
  ...jest.requireActual("./clock-options"),
  deviceUses24Hour: () => true,
}));

it("counts an open screen's wait down, in the event's time and not the phone's (H38, H45)", async () => {
  jest.useFakeTimers({ now: Date.parse("2027-02-20T12:00:00Z") });
  setEventTimeZone("Asia/Tokyo");
  const wait = { etaMinutes: 24, readAt: Date.now() };
  const t = (_key: string, vars?: Record<string, string>) => Object.values(vars ?? {}).join(" ");
  const { result } = await renderHook(() => useWaitClock());
  expect(formatEta(wait, result.current, t)).toBe("24 21:25");
  await act(async () => jest.advanceTimersByTime(10 * 60_000));
  expect(formatEta(wait, result.current, t)).toBe("14 21:25");
  jest.useRealTimers();
});
