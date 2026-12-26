jest.mock("@/lib/api", () => ({ apiFetch: jest.fn() }));
jest.mock("@/components/person-avatar", () => ({ PersonAvatar: () => null }));
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#000" }) }));

import { fireEvent, render, screen } from "@testing-library/react-native";
import { Pressable as MockPressable, Text as MockText, View as MockView } from "react-native";
import { HelpDeskScreen } from "@/components/help-desk/home-screen";
import { resetHelpListPrefs } from "@/lib/help-list-prefs";

let mockCaps: string[] = [];
let mockEligible = false;
let mockLoading = false;
let mockFailed = false;
let mockClosed = false;
let mockOwn: { id: number; status: string }[] = [];
const mockAlert = jest.fn();
jest.mock("@/lib/alert", () => ({ alert: (...args: unknown[]) => mockAlert(...args) }));
jest.mock("@/lib/use-help-schedule", () => ({
  useHelpSchedule: () => ({ closed: mockClosed, schedule: null }),
  helpClosedText: () => "closedText",
}));
jest.mock("@/components/status-notice", () => ({
  InfoNotice: ({ text }: { text: string }) => <MockText>{text}</MockText>,
}));
const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@/lib/me-context", () => ({
  useMeContext: () => ({ me: { id: 7, capabilities: mockCaps } }),
}));
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
jest.mock("@/components/RequestFeedback", () => ({ RequestFeedback: () => null }));
jest.mock("@/components/native-ui", () => ({
  Section: ({ children }: { children: React.ReactNode }) => <MockView>{children}</MockView>,
  Separator: () => null,
}));
jest.mock("@/components/project-ui", () => ({
  NavRow: ({ title, onPress }: { title: string; onPress: () => void }) => (
    <MockPressable accessibilityRole="button" onPress={onPress}>
      <MockText>{title}</MockText>
    </MockPressable>
  ),
}));
jest.mock("@/components/segmented-control", () => ({
  SegmentedControl: ({
    values,
    onChange,
  }: {
    values: string[];
    onChange: (index: number) => void;
  }) => (
    <MockView>
      {values.map((value, index) => (
        <MockPressable key={value} accessibilityRole="tab" onPress={() => onChange(index)}>
          <MockText>{value}</MockText>
        </MockPressable>
      ))}
    </MockView>
  ),
}));
jest.mock("@/components/help-desk/requests-screen", () => ({
  HelpRequestList: ({ own, sort }: { own: boolean; sort: string | null }) => (
    <MockText>{`list:${own ? "mine" : "help"}:${sort}`}</MockText>
  ),
}));
jest.mock("@/components/help-desk/primitives", () => ({
  HelpPage: ({
    children,
    action,
    menu,
    filter,
  }: {
    filter?: {
      active: boolean;
      disabled?: boolean;
      items: { id: string; selected?: boolean }[];
      onSelect: (id: string) => void;
    };
    children: React.ReactNode;
    action?: { label: string; onPress: () => void; disabled?: boolean };
    menu?: { items: { id: string; title: string; onPress: () => void }[] };
  }) => (
    <MockView>
      {menu?.items.map((item) => (
        <MockPressable
          key={item.id}
          accessibilityLabel={item.title}
          accessibilityRole="menuitem"
          onPress={item.onPress}
        >
          <MockText>{item.title}</MockText>
        </MockPressable>
      ))}
      {filter ? (
        <MockView accessibilityLabel="filter">
          <MockText>{`filter:${"disabled" in filter ? "disabled" : "enabled"}:${filter.active}`}</MockText>
          {filter.items.map((item) => (
            <MockPressable
              key={item.id}
              accessibilityLabel={item.id}
              onPress={() => filter.onSelect(item.id)}
            >
              <MockText>{item.selected ? `selected:${item.id}` : item.id}</MockText>
            </MockPressable>
          ))}
        </MockView>
      ) : null}
      {action ? (
        <MockPressable
          accessibilityRole="button"
          accessibilityLabel={action.label}
          accessibilityState={{ disabled: !!action.disabled }}
          disabled={action.disabled}
          onPress={action.onPress}
        />
      ) : null}
      {children}
    </MockView>
  ),
}));
jest.mock("@/lib/use-help-resource", () => ({
  useHelpResource: () => ({
    data:
      mockLoading || mockFailed ? null : { eligible: mockEligible, requests: mockOwn, items: [] },
    loading: mockLoading,
    error: mockFailed ? new Error("offline") : null,
    load: jest.fn(),
  }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockEligible = false;
  mockLoading = false;
  mockFailed = false;
  mockClosed = false;
  mockOwn = [];
  resetHelpListPrefs();
});

describe("Help desk tab root (H64-H67)", () => {
  it("defaults a participant to own and team requests with request actions", async () => {
    mockCaps = ["helpdesk:request"];
    await render(<HelpDeskScreen />);
    expect(screen.getByText("list:mine:newest")).toBeTruthy();
    expect(screen.queryByRole("tab")).toBeNull();
    // Request help is the trailing toolbar action, not a row of the options list.
    expect(screen.queryByText("helpRequest")).toBeNull();
    await fireEvent.press(screen.getByLabelText("helpRequest"));
    expect(mockPush).toHaveBeenCalledWith("/help-desk/new-request");
    expect(screen.queryByText("helpCoverage")).toBeNull();
  });
  it("gives the bar its final destinations before the helper profile answers (H63)", async () => {
    const destinations = () =>
      screen.queryAllByRole("menuitem").map((item) => item.props.accessibilityLabel);
    for (const [caps, expected] of [
      [["helpdesk:request"], ["helpHelpers"]],
      [
        ["helpdesk:request", "helpdesk:offer"],
        ["helpHelpers", "helpDeskMySupportProfile"],
      ],
    ]) {
      mockCaps = caps;
      mockEligible = caps.includes("helpdesk:offer");
      mockLoading = true;
      const view = await render(<HelpDeskScreen />);
      expect(destinations()).toEqual(expected);
      mockLoading = false;
      await view.rerender(<HelpDeskScreen />);
      expect(destinations()).toEqual(expected);
      mockFailed = true;
      await view.rerender(<HelpDeskScreen />);
      expect(destinations()).toEqual(expected);
      mockFailed = false;
      await view.unmount();
    }
  });
  it("drops the support profile when the server says the person is not a helper (H61)", async () => {
    mockCaps = ["helpdesk:request", "helpdesk:offer"];
    await render(<HelpDeskScreen />);
    expect(screen.getAllByRole("menuitem")).toHaveLength(1);
  });
  it("points at the request in progress instead of opening a second form (H64)", async () => {
    mockCaps = ["helpdesk:request"];
    mockOwn = [
      { id: 3, status: "resolved" },
      { id: 4, status: "claimed" },
    ];
    await render(<HelpDeskScreen />);
    await fireEvent.press(screen.getByLabelText("helpRequest"));
    expect(mockPush).not.toHaveBeenCalled();
    expect(mockAlert).toHaveBeenCalledWith("helpActiveRequest", undefined, expect.any(Array));
    mockAlert.mock.calls[0][2][1].onPress();
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/help-desk/request/[id]",
      params: { id: 4 },
    });
  });
  it("defaults a helper to the merged help view and offers the helper profile", async () => {
    mockCaps = ["helpdesk:offer"];
    mockEligible = true;
    await render(<HelpDeskScreen />);
    expect(screen.getByText("list:help:null")).toBeTruthy();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.queryByLabelText("helpRequest")).toBeNull();
    await fireEvent.press(screen.getByText("helpDeskMySupportProfile"));
    expect(mockPush).toHaveBeenCalledWith("/helper-profile");
  });
  it("lets a person with both capabilities switch between helping and their requests", async () => {
    mockCaps = ["helpdesk:request", "helpdesk:offer"];
    mockEligible = true;
    await render(<HelpDeskScreen />);
    expect(screen.getByText("list:help:null")).toBeTruthy();
    await fireEvent.press(screen.getByText("helpMine"));
    expect(screen.getByText("list:mine:newest")).toBeTruthy();
    await fireEvent.press(screen.getByText("helpViewHelp"));
    expect(screen.getByText("list:help:null")).toBeTruthy();
  });
  it("shows coverage-only users the directory and coverage without request or helper actions", async () => {
    mockCaps = ["helpdesk:coverage"];
    await render(<HelpDeskScreen />);
    expect(screen.queryByText(/^list:/)).toBeNull();
    expect(screen.queryByLabelText("helpRequest")).toBeNull();
    expect(screen.queryByText("helpDeskMySupportProfile")).toBeNull();
    await fireEvent.press(screen.getByText("helpCoverage"));
    expect(mockPush).toHaveBeenCalledWith("/(tabs)/help-desk/coverage");
  });
  it("disables Request help and says why while the help desk is closed (H64)", async () => {
    mockCaps = ["helpdesk:request"];
    mockClosed = true;
    await render(<HelpDeskScreen />);
    expect(screen.getByText("closedText")).toBeTruthy();
    expect(screen.getByLabelText("helpRequest").props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(screen.getByLabelText("helpRequest"));
    expect(mockPush).not.toHaveBeenCalled();
  });
  it("orders and filters the queue from one menu and remembers the choice for the session", async () => {
    mockCaps = ["helpdesk:request", "helpdesk:offer"];
    mockEligible = true;
    mockOwn = [{ id: 1, status: "open" }];
    const view = await render(<HelpDeskScreen />);
    expect(screen.getByText("selected:sort:null")).toBeTruthy();
    await fireEvent.press(screen.getByText("helpMine"));
    expect(screen.getByText("selected:sort:newest")).toBeTruthy();
    expect(screen.queryByLabelText("sort:null")).toBeNull();
    await fireEvent.press(screen.getByLabelText("sort:oldest"));
    expect(screen.getByText("list:mine:oldest")).toBeTruthy();
    await view.unmount();
    await render(<HelpDeskScreen />);
    await fireEvent.press(screen.getByText("helpMine"));
    expect(screen.getByText("selected:sort:oldest")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("sort:newest"));
    expect(screen.getByText("selected:sort:newest")).toBeTruthy();
  });
  it("keeps the same structure on every tab: the filter stays in the bar and the control row never changes (H64)", async () => {
    mockCaps = ["helpdesk:request", "helpdesk:offer"];
    mockEligible = true;
    mockOwn = [{ id: 1, status: "open" }];
    await render(<HelpDeskScreen />);
    const shape = () => ({
      tabs: screen.getAllByRole("tab").length,
      filter: screen.getAllByLabelText("filter").length,
      lists: screen.getAllByText(/^list:/).length,
    });
    const first = shape();
    for (const tab of screen.getAllByRole("tab")) {
      await fireEvent.press(tab);
      expect(shape()).toEqual(first);
    }
  });
  it("keeps the filter enabled and unchanged on every tab, even with nothing to list (H64)", async () => {
    mockCaps = ["helpdesk:request", "helpdesk:offer"];
    mockEligible = true;
    mockOwn = [];
    await render(<HelpDeskScreen />);
    for (const tab of screen.getAllByRole("tab")) {
      await fireEvent.press(tab);
      expect(screen.getByText("filter:enabled:false")).toBeTruthy();
    }
  });
  it("starts the help view in queue order with the queue's statuses, never cancelled or mineOnly", async () => {
    mockCaps = ["helpdesk:offer"];
    mockEligible = true;
    mockOwn = [{ id: 1, status: "open" }];
    await render(<HelpDeskScreen />);
    expect(screen.getByText("selected:sort:null")).toBeTruthy();
    expect(screen.queryByLabelText("status:cancelled")).toBeNull();
    expect(screen.queryByLabelText("mineOnly")).toBeNull();
  });
});
