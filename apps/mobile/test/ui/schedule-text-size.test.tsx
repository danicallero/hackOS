import "./schedule-list-mocks";
import { screen } from "@testing-library/react-native";
import { Dimensions, Settings, StyleSheet } from "react-native";

jest.mock("@/components/glass-view", () => ({
  ...jest.requireActual("@/components/glass-view"),
  isRealLiquidGlassAvailable: () => false,
}));
jest.mock("expo-router", () => ({
  useScrollToTop: () => {},
  Link: require("./mock-link").makeLink(() => {}),
  useFocusEffect: (callback: () => undefined | (() => void)) => {
    const { useEffect } = jest.requireActual("react");
    useEffect(callback, [callback]);
  },
  useNavigation: () => ({
    addListener: () => () => {},
    isFocused: () => true,
    setOptions: () => {},
  }),
  useLocalSearchParams: () => ({}),
  useRouter: () => ({ push: () => {}, setParams: () => {} }),
}));
jest.mock("expo-router/stack", () => ({
  __esModule: true,
  default: { Screen: () => null, Toolbar: Object.assign(() => null, { View: () => null }) },
}));

import ScheduleScreen from "@/app/(tabs)/schedule";
import { apiFetch } from "@/lib/api";
import { formatEventTime } from "@/lib/event-time";
import { renderMobile } from "./render";

const NAME = "Ceremonia de clausura";
const STARTS_AT = "2026-07-04T12:00:00.000Z";

type Node = ReturnType<typeof screen.getByText>;

function setTextSize(fontScale: number) {
  const metrics = { width: 390, height: 844, scale: 2, fontScale };
  Dimensions.set({ window: metrics, screen: metrics });
}

/** Whether a row box sits between the name and its list, taking width from it. */
function sharesItsLine(node: Node) {
  for (let at = node.parent; at && at.props.accessibilityRole !== "button"; at = at.parent)
    if (StyleSheet.flatten(at.props.style)?.flexDirection === "row") return true;
  return false;
}

describe("Schedule rows at each text size (H48, H55, #1914)", () => {
  beforeEach(() => {
    (apiFetch as jest.Mock).mockImplementation((path: string) =>
      Promise.resolve(
        path === "/api/public/activities"
          ? {
              items: [
                {
                  id: 1,
                  title: NAME,
                  location: "Hall",
                  audiences: [],
                  type: "ceremony",
                  startsAt: STARTS_AT,
                  endsAt: "2026-07-04T13:00:00.000Z",
                },
              ],
            }
          : { channels: ["push"], mandatoryCategories: [], overrides: [] },
      ),
    );
  });
  afterEach(() => setTextSize(1));

  it("gives the name the whole card at AX5 and keeps the time and the reminder", async () => {
    setTextSize(3.571);
    await renderMobile(<ScheduleScreen />);
    const name = await screen.findByText(NAME);

    expect(name.props.numberOfLines).toBeUndefined();
    expect(sharesItsLine(name)).toBe(false);
    const time = formatEventTime(STARTS_AT, "en", { hour: "2-digit", minute: "2-digit" });
    const labels = screen.getAllByText(time, { includeHiddenElements: true });
    expect(labels).toHaveLength(1);
    expect(labels[0].props.numberOfLines).toBeUndefined();
    expect(await screen.findByRole("button", { name: /^Reminder off/ })).toBeTruthy();
  });

  it("keeps the reminder beside the name at the standard size", async () => {
    setTextSize(1);
    await renderMobile(<ScheduleScreen />);
    const name = await screen.findByText(NAME);

    expect(name.props.numberOfLines).toBe(2);
    expect(sharesItsLine(name)).toBe(true);
  });

  it.each([1, 1.353])("reserves room for 12:30 AM at %s text size (#2002)", async (fontScale) => {
    const clock = jest
      .spyOn(Settings, "get")
      .mockImplementation((key: string) => key === "AppleICUForce12HourTime" || undefined);
    setTextSize(fontScale);
    await renderMobile(<ScheduleScreen />);
    await screen.findByText(NAME);
    const time = formatEventTime(STARTS_AT, "en", { hour: "2-digit", minute: "2-digit" });
    const [label] = screen.getAllByText(time, { includeHiddenElements: true });
    let column = label.parent;
    while (column && StyleSheet.flatten(column.props.style)?.width === undefined)
      column = column.parent;
    expect(StyleSheet.flatten(column?.props.style).width).toBeGreaterThan(63.5 * fontScale);
    clock.mockRestore();
  });
});
