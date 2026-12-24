import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

const mockSetOptions = jest.fn();
const mockListPeople = jest.fn();
const mockPush = jest.fn();
let mockFilterActive = false;
let mockFilterSelect: (id: string) => void;
jest.mock("@/components/filter-menu", () => ({
  FilterMenu: ({ onSelect, active }: { onSelect: (id: string) => void; active: boolean }) => {
    mockFilterSelect = onSelect;
    mockFilterActive = active;
    return null;
  },
}));
jest.mock("expo-router/stack", () => {
  const Toolbar = Object.assign(({ children }: { children: unknown }) => children, {
    View: ({ children }: { children: unknown }) => children,
  });
  return { __esModule: true, default: { Toolbar } };
});
let mockActivityId: string | undefined;

jest.mock("@/components/header-back-button", () => ({ EntryBackToolbar: () => null }));
jest.mock("expo-router", () => ({
  useFocusEffect: () => {},
  useLocalSearchParams: () => ({ activityId: mockActivityId }),
  useNavigation: () => ({ setOptions: mockSetOptions }),
  usePathname: () => "/scan/people",
  useRouter: () => ({ push: mockPush }),
  useScrollToTop: () => {},
}));
jest.mock("@/components/glass-view", () => ({
  GlassView: ({ children }: { children: unknown }) => children,
  isRealLiquidGlassAvailable: () => true,
}));
jest.mock("@/components/stale-data-banner", () => ({ StaleDataBanner: () => null }));
jest.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {},
  apiFetch: jest.fn(),
}));
jest.mock("@/lib/scanner-db", () => ({ listScannerPeople: () => mockListPeople() }));
jest.mock("@/lib/use-scanner", () => ({
  useScannerSync: () => ({ sync: jest.fn(), lastSync: null, serverSnapshot: null }),
  isSyncConflict: () => false,
}));
jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({ t: (key: string) => key }),
}));

jest.mock("@/theme/colors", () => ({
  colors: {
    accent: "#007aff",
    background: "#ffffff",
    label: "#171717",
    secondaryLabel: "#5f6368",
    tertiaryLabel: "#7c7c80",
    separator: "#d1d1d6",
    surface: "#ffffff",
  },
}));

import { HeaderHeightContext } from "expo-router/react-navigation";
import { PeopleDirectoryScreen } from "@/components/people-directory-screen";
import type { ScannerPerson } from "@/lib/scanner-types";
import { renderMobile } from "./render";

const BAR_HEIGHT = 100;

function person(
  userId: number,
  name: string,
  role: string | null,
  badgeId: string | null,
): ScannerPerson {
  return {
    userId,
    name,
    role,
    badgeId,
    email: `${name}@example.com`,
    surname: null,
    dni: null,
    hasCapabilities: false,
    isEnterpriseJudge: false,
    eventAccess: true,
    ticketToken: null,
    revokedBadgeIds: [],
    accepted: true,
    confirmed: true,
    intolerances: [],
    foodIntoleranceNotes: null,
    notes: null,
    lastPresenceKind: null,
    lastPresenceAt: null,
  };
}
const PEOPLE = [
  person(1, "Ada", "participant", "badge1"),
  person(2, "Grace", "mentor", "badge2"),
  person(3, "Linus", null, null),
];

async function select(id: string) {
  await act(async () => mockFilterSelect(id));
}

describe("people directory role filters", () => {
  beforeEach(() => {
    mockActivityId = undefined;
    mockSetOptions.mockClear();
    mockListPeople.mockReset().mockResolvedValue(PEOPLE);
  });

  it("combines roles, toggles individual choices and restores unassigned people with All", async () => {
    await renderMobile(<PeopleDirectoryScreen />);
    await waitFor(() => expect(screen.getByText("Ada")).toBeTruthy());
    await select("role:participant");
    expect(screen.queryByText("Grace")).toBeNull();
    expect(screen.queryByText("Linus")).toBeNull();
    await select("role:mentor");
    expect(screen.getByText("Grace")).toBeTruthy();
    expect(screen.getByText("Ada")).toBeTruthy();
    await select("role:participant");
    expect(screen.queryByText("Ada")).toBeNull();
    await select("all");
    expect(screen.getByText("Linus")).toBeTruthy();
    expect(mockFilterActive).toBe(false);
  });

  it("accepts only one person tap before navigation", async () => {
    await renderMobile(<PeopleDirectoryScreen />);
    const ada = await screen.findByRole("button", { name: /^Ada,/ });
    const grace = screen.getByRole("button", { name: /^Grace,/ });

    await fireEvent(ada, "onButtonPress", { nativeEvent: {} });
    await fireEvent(ada, "onButtonPress", { nativeEvent: {} });
    await fireEvent(grace, "onButtonPress", { nativeEvent: {} });

    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/scan/person/[id]",
      params: { id: "1" },
    });
  });

  it("leaves the title to the system's bar and puts the scrolled role under it (H22, H55)", async () => {
    await renderMobile(
      <HeaderHeightContext.Provider value={BAR_HEIGHT}>
        <PeopleDirectoryScreen />
      </HeaderHeightContext.Provider>,
    );
    await waitFor(() => expect(screen.getByText("Ada")).toBeTruthy());
    const options = () => mockSetOptions.mock.calls.at(-1)?.[0];
    expect(screen.queryByText("scannerPeople")).toBeNull();
    expect(options()).toMatchObject({ headerLargeTitle: true, title: "scannerPeople" });

    await select("group:role");
    expect(options().headerTitle).toBeUndefined();
    const rowHeight = 50;
    const rows = [/^mentor/, "Grace", /^participant/, "Ada"];
    for (const [index, row] of rows.entries())
      await fireEvent(screen.getAllByText(row)[0]!, "layout", {
        nativeEvent: { layout: { x: 0, y: index * rowHeight, width: 300, height: rowHeight } },
      });
    const scrollTo = (y: number) =>
      fireEvent.scroll(screen.getByTestId("people-list"), {
        nativeEvent: {
          contentOffset: { x: 0, y },
          contentSize: { width: 300, height: 1000 },
          layoutMeasurement: { width: 300, height: 600 },
        },
      });
    // The bar covers the mentors, so the role is the one of the first row under it.
    await scrollTo(2 * rowHeight - BAR_HEIGHT + 1);
    const bar = await renderMobile(options().headerTitle());
    expect(bar.getByText("scannerPeople")).toBeTruthy();
    expect(bar.getByText(/^participant \/ 1$/i)).toBeTruthy();
  });

  it("has exactly one title in the pane's native stack: the bar's large title", async () => {
    await renderMobile(<PeopleDirectoryScreen embedded nativeHeader backLabel="scannerBack" />);
    await waitFor(() => expect(screen.getByText("Ada")).toBeTruthy());
    // No list-header or band title: the native bar owns it and collapses it on scroll.
    expect(screen.queryAllByText("scannerPeople")).toHaveLength(0);
    expect(mockSetOptions).toHaveBeenCalledWith(
      expect.objectContaining({ headerLargeTitle: true, title: "scannerPeople" }),
    );
  });

  it("returns the list as the screen's root with automatic insets in the native pane stack", async () => {
    const view = await renderMobile(
      <PeopleDirectoryScreen embedded nativeHeader backLabel="scannerBack" />,
    );
    await waitFor(() => expect(screen.getByText("Ada")).toBeTruthy());
    // renderMobile wraps in providers; the first scroll view must be the screen root's child.
    const insets: unknown[] = [];
    const walk = (node: unknown) => {
      if (!node || typeof node !== "object") return;
      const { props, children } = node as {
        props?: Record<string, unknown>;
        children?: unknown[];
      };
      if (props && "contentInsetAdjustmentBehavior" in props) {
        insets.push(props.contentInsetAdjustmentBehavior);
      }
      for (const child of children ?? []) walk(child);
    };
    walk(view.toJSON());
    expect(insets).toEqual(["automatic"]);
  });

  it("preserves the activity badge restriction and search within selected roles", async () => {
    mockActivityId = "7";
    await renderMobile(<PeopleDirectoryScreen />);
    await waitFor(() => expect(screen.getByText("Ada")).toBeTruthy());
    expect(screen.queryByText("Linus")).toBeNull();
    await select("role:participant");
    await select("role:mentor");
    await act(async () =>
      mockSetOptions.mock.calls.at(-1)?.[0].headerSearchBarOptions.onChangeText({
        nativeEvent: { text: "grace@example.com" },
      }),
    );
    expect(screen.getByText("Grace")).toBeTruthy();
    expect(screen.queryByText("Ada")).toBeNull();
  });

  it("shows everyone again when the native search is cancelled with its X", async () => {
    mockActivityId = "7";
    await renderMobile(<PeopleDirectoryScreen />);
    await waitFor(() => expect(screen.getByText("Ada")).toBeTruthy());
    const search = () => mockSetOptions.mock.calls.at(-1)?.[0].headerSearchBarOptions;
    await act(async () => search().onChangeText({ nativeEvent: { text: "grace@example.com" } }));
    expect(screen.queryByText("Ada")).toBeNull();
    // UIKit reports the cancel press without an empty text change.
    await act(async () => search().onCancelButtonPress());
    expect(screen.getByText("Ada")).toBeTruthy();
    expect(screen.getByText("Grace")).toBeTruthy();
  });
});
