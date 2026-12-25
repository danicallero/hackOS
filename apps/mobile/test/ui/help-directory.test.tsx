import { renderMobile } from "./render";

jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#000" }) }));

import { act, screen, waitFor } from "@testing-library/react-native";
import { Text as MockText } from "react-native";

const mockFetch = jest.fn();
let mockSearchBar: { onChangeText: (event: { nativeEvent: { text: string } }) => void };
jest.mock("@/components/filter-menu", () => ({ FilterMenu: () => null }));
jest.mock("@/components/app-menu", () => ({ MenuView: () => null }));
jest.mock("expo-router", () => ({
  useFocusEffect: (cb: () => unknown) => require("react").useEffect(cb, [cb]),
  useRouter: () => ({ push: jest.fn() }),
  useNavigation: () => ({
    setOptions: (options: { headerSearchBarOptions?: unknown }) => {
      mockSearchBar = options.headerSearchBarOptions as typeof mockSearchBar;
    },
  }),
  useScrollToTop: () => {},
}));
jest.mock(
  "@/components/header-actions",
  () => jest.requireActual("./header-actions-mock").mockHeaderActions,
);
jest.mock("@/lib/api", () => ({ apiFetch: (...a: unknown[]) => mockFetch(...a) }));
jest.mock("@/lib/me-context", () => ({
  useMeContext: () => ({ me: { capabilities: ["helpdesk:request"] } }),
}));
jest.mock("@/components/app-refresh-control", () => ({ usePullRefresh: () => undefined }));
jest.mock("@/components/glass-view", () => ({ isRealLiquidGlassAvailable: () => true }));
jest.mock("@/components/header-back-button", () => ({ EntryBackToolbar: () => null }));
jest.mock("@/components/native-ui", () => ({
  HeaderSearchRow: () => null,
  LegacyBackButton: () => null,
  EmptyState: ({ title }: { title: string }) => <MockText>{title}</MockText>,
  Section: () => null,
  Separator: () => null,
  StatusPill: () => null,
}));
jest.mock("@/components/RequestFeedback", () => ({
  RequestFeedback: ({ loading, error }: { loading?: boolean; error?: Error | null }) =>
    loading ? (
      <MockText>LOADING</MockText>
    ) : error ? (
      <MockText>ERROR {error.message}</MockText>
    ) : null,
}));
jest.mock("@/components/help-desk/rows", () => ({
  HelperRow: ({ helper }: { helper: { displayName: string } }) => (
    <MockText>{helper.displayName}</MockText>
  ),
  HelpGroup: ({
    title,
    count,
    children,
  }: {
    title: string;
    count: number;
    children: React.ReactNode;
  }) => (
    <>
      <MockText>{`${title}:${count}`}</MockText>
      {children}
    </>
  ),
}));
jest.mock("@/components/help-desk/avatar-stack", () => ({ AvatarStack: () => null }));
jest.mock("@/components/pressable-feedback", () => ({ PressableFeedback: () => null }));
jest.mock("@/components/project-ui", () => ({ CircleButton: () => null }));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/lib/help-topic-selection", () => ({
  seedTopicSelection: jest.fn(),
  useTopicSelection: () => ({ selected: [] }),
}));
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (k: string) => k }) }));
jest.mock("@/lib/notification-events", () => ({ subscribeToNotificationChanges: () => () => {} }));
jest.mock("@/lib/router-tabs-inset", () => ({ useRouterTabBarBottomInset: () => 0 }));
jest.mock("@/lib/server-events", () => ({
  startDomainEventStream: () => () => {},
  subscribeToServerEvent: () => () => {},
}));

import { HelpersScreen } from "@/components/help-desk/directory-screen";

afterEach(() => mockFetch.mockReset());

describe("Helpers directory states", () => {
  it("shows loading, then the empty state", async () => {
    let release: (value: unknown) => void = () => {};
    mockFetch.mockReturnValue(new Promise((resolve) => (release = resolve)));
    await renderMobile(<HelpersScreen />);
    expect(screen.getByRole("progressbar")).toBeTruthy();
    await act(async () => release({ helpers: [] }));
    await waitFor(() => expect(screen.getByText("helpNoHelpers")).toBeTruthy());
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("shows an error instead of an endless spinner when the request fails", async () => {
    mockFetch.mockRejectedValue(new Error("down"));
    await renderMobile(<HelpersScreen />);
    await waitFor(() => expect(screen.getByText("ERROR down")).toBeTruthy());
    expect(screen.queryByRole("progressbar")).toBeNull();
  });
});

const helper = (userId: number) => ({
  userId,
  displayName: `Helper ${userId}`,
  present: true,
  topics: [],
  visibleRoleName: null,
});

describe("Helpers directory pages (H63)", () => {
  it("heads the groups with server totals and searches the whole directory", async () => {
    mockFetch.mockImplementation(async (path: string) => {
      if (path.includes("availableNow")) return { helpers: [], total: 90 };
      if (path.includes("q=zoe")) return { helpers: [helper(900)], total: 1 };
      return { helpers: Array.from({ length: 50 }, (_, i) => helper(i)), total: 120 };
    });
    await renderMobile(<HelpersScreen />);
    await waitFor(() => expect(screen.getByText("helpInside:90")).toBeTruthy());
    await act(async () => mockSearchBar.onChangeText({ nativeEvent: { text: "zoe" } }));
    await waitFor(() => expect(screen.getByText("Helper 900")).toBeTruthy());
    expect(screen.queryByText("Helper 1")).toBeNull();
    expect(mockFetch.mock.calls.some(([path]) => path.includes("q=zoe&limit=50&offset=0"))).toBe(
      true,
    );
  });
});
