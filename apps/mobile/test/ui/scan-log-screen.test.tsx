import { act, screen, userEvent } from "@testing-library/react-native";

const mockPush = jest.fn();
const mockSetOptions = jest.fn();
const mockFetchScanLog = jest.fn();

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({}),
  useNavigation: () => ({ getState: () => undefined, setOptions: mockSetOptions }),
  usePathname: () => "/(tabs)/others/scan-log",
  useRouter: () => ({ canGoBack: () => true, push: mockPush }),
  useRoute: () => ({ key: "log" }),
  useScrollToTop: jest.fn(),
}));
jest.mock("expo-router/stack", () => require("./toolbar-mock").stackWithToolbar());
jest.mock("@/components/native-ui", () => {
  const ReactLib = require("react");
  const Native = require("react-native");
  return {
    ActionButton: ({ label, onPress }: { label: string; onPress: () => void }) =>
      ReactLib.createElement(
        Native.Pressable,
        { accessibilityRole: "button", accessibilityLabel: label, onPress },
        ReactLib.createElement(Native.Text, null, label),
      ),
    Section: ({ title, children }: { title?: string; children: unknown }) =>
      ReactLib.createElement(
        Native.View,
        null,
        title ? ReactLib.createElement(Native.Text, null, title) : null,
        children,
      ),
    EmptyState: () => null,
    HeaderSearchRow: () => null,
    LegacyBackButton: () => null,
    Separator: () => ReactLib.createElement(Native.View),
  };
});
jest.mock("@/components/RequestFeedback", () => ({ RequestFeedback: () => null }));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    t: (key: string, values?: Record<string, string>) =>
      ({
        scanLogTitle: "Scan history",
        scanLogSearchPlaceholder: "Search history",
        scanLogToday: "Today",
        scanLogOpenProfile: "Open the person's profile",
        scanLogBadge: "Badge",
        scanLogMethodQr: "QR scan",
        scanLogUnknownActivity: "Unknown activity",
        scannerAccreditation: "Badge assigned",
        scannerPresence: "Door scan",
        scannerActivity: "Activity scan",
        typeMeal: "Meal",
        scannerIn: "Entry",
        scannerOut: "Exit",
        scanLogUnknownPerson: `Person #${values?.id ?? ""}`,
      })[key] ?? key,
  }),
}));
jest.mock("@/lib/router-tabs-inset", () => ({ useRouterTabBarBottomInset: () => 0 }));
jest.mock("@/lib/scan-log", () => ({
  fetchScanLog: (...args: unknown[]) => mockFetchScanLog(...args),
}));
jest.mock("@/theme/colors", () => ({
  colors: {
    accent: "#007aff",
    elevatedSurface: "#eeeeee",
    label: "#171717",
    secondaryLabel: "#5f6368",
    tertiaryLabel: "#8e8e93",
    transparent: "transparent",
  },
}));

import { ScanLogScreen } from "@/components/scan-log-screen";
import type { ScanLogEntry } from "@/lib/scan-log";
import { renderMobile } from "./render";

const entries: ScanLogEntry[] = [
  {
    activityCategory: "meal",
    activityId: 7,
    activityName: "Lunch",
    badgeId: null,
    detail: "Lunch",
    doorKind: null,
    doorLocation: null,
    id: 12,
    method: null,
    notes: "Correction",
    occurredAt: "2026-08-29T12:30:04.000Z",
    source: "activity",
    subjectName: "Ada",
    subjectSurname: "Lovelace",
    subjectUserId: 42,
  },
  {
    activityCategory: null,
    activityId: null,
    activityName: null,
    badgeId: null,
    detail: "in",
    doorKind: "in",
    doorLocation: null,
    id: 11,
    method: null,
    notes: null,
    occurredAt: "2026-08-29T12:00:00.000Z",
    source: "door",
    subjectName: "Ada",
    subjectSurname: "Lovelace",
    subjectUserId: 42,
  },
];

describe("scan history context", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFetchScanLog.mockResolvedValue({ items: entries, total: entries.length });
  });

  it.each([
    ["loading", () => new Promise(() => {})],
    ["failed", () => Promise.reject(new Error("offline"))],
    ["empty", () => Promise.resolve({ items: [], total: 0 })],
    ["with scans", () => Promise.resolve({ items: entries, total: entries.length })],
  ])("keeps the large title on one line while the page is %s (H55, #1974)", async (_, answer) => {
    mockFetchScanLog.mockImplementation(answer);
    await renderMobile(<ScanLogScreen />);
    expect(await screen.findByTestId("page-title")).toBeTruthy();
  });

  it("shows scan context and opens the relevant presence timeline", async () => {
    const user = userEvent.setup();
    await renderMobile(<ScanLogScreen />);

    expect(screen.getByText("Activity scan, Lunch, Meal")).toBeTruthy();
    expect(screen.getByText("Correction")).toBeTruthy();
    expect(screen.getByText("Door scan, Entry")).toBeTruthy();

    await user.press(screen.getByRole("button", { name: /Ada Lovelace, Activity scan/ }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/others/person/[id]",
      params: { focusLogId: "12", focusSource: "activity", id: "42" },
    });
  });

  it("configures the native search bar and filters the loaded history", async () => {
    await renderMobile(<ScanLogScreen />);

    const options = mockSetOptions.mock.calls.at(-1)?.[0];
    expect(options.headerSearchBarOptions.placeholder).toBe("Search history");

    await act(async () => {
      options.headerSearchBarOptions.onChangeText({ nativeEvent: { text: "Lunch" } });
    });

    expect(screen.getByText("Activity scan, Lunch, Meal")).toBeTruthy();
    expect(screen.queryByText("Door scan, Entry")).toBeNull();
  });

  it("reads the whole history while searching, and finds what a later page holds (H55)", async () => {
    const [activity, door] = entries as [ScanLogEntry, ScanLogEntry];
    const first = Array.from({ length: 50 }, (_, index) => ({ ...activity, id: 100 + index }));
    mockFetchScanLog.mockImplementation((_limit: number, offset: number) =>
      Promise.resolve({ items: offset === 0 ? first : [door], total: 51 }),
    );
    await renderMobile(<ScanLogScreen />);
    const options = mockSetOptions.mock.calls.at(-1)?.[0];

    await act(async () => {
      options.headerSearchBarOptions.onChangeText({ nativeEvent: { text: "Entry" } });
    });

    expect(await screen.findByText("Door scan, Entry")).toBeTruthy();
    expect(mockFetchScanLog).toHaveBeenCalledWith(50, 50);
  });
});
