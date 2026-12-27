import mockCommonEn from "@hackos/shared/locales/en/common.json";
import mockhelpDeskEn from "@hackos/shared/locales/en/mobile.json";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Pressable as MockPressable, Text as MockText, View as MockView } from "react-native";
import { HelpRequestScreen } from "@/components/help-desk/request-screen";
import { HelpRequestList, NewHelpRequestScreen } from "@/components/help-desk/requests-screen";
import { ApiError } from "@/lib/api";
import { currentError } from "@/lib/error-toast";
import type { HelpRequest } from "@/lib/help-desk";
import { resetHelpListPrefs } from "@/lib/help-list-prefs";

const mockMutate = jest.fn();
const mockReplace = jest.fn();
const mockLoad = jest.fn();
const mockSetData = jest.fn();
let mockRequest: HelpRequest;
let mockCaps = ["helpdesk:request"];
let mockEdit: string | undefined;
let mockOverrides: Record<string, { data?: unknown; loading?: boolean; error?: Error | null }> = {};
const mockBack = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace, back: mockBack, push: jest.fn() }),
  useLocalSearchParams: () => ({ id: "41", edit: mockEdit }),
}));
jest.mock("expo-router/stack", () => ({ __esModule: true, default: {}, Stack: {} }));
jest.mock("@/components/glass-view", () => ({ isRealLiquidGlassAvailable: () => false }));
jest.mock("@/components/header-actions", () => ({ HeaderActions: () => null }));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/components/pressable-feedback", () => ({ PressableFeedback: () => null }));
const mockAlert = jest.fn();
const mockPrompt = jest.fn();
jest.mock("@/lib/alert", () => ({
  alert: (...args: unknown[]) => mockAlert(...args),
  promptAlert: (...args: unknown[]) => mockPrompt(...args),
  confirmDestructive: jest.fn(),
}));
jest.mock("@/components/app-menu", () => ({
  MenuView: ({
    actions,
    onPressAction,
  }: {
    actions: { id: string; title: string }[];
    onPressAction: (event: { nativeEvent: { event: string } }) => void;
  }) => (
    <MockView>
      {actions.map((action) => (
        <MockPressable
          key={action.id}
          accessibilityRole="menuitem"
          accessibilityLabel={action.title}
          onPress={() => onPressAction({ nativeEvent: { event: action.id } })}
        />
      ))}
    </MockView>
  ),
}));
jest.mock("@/components/searchable-picker", () => ({}));
jest.mock("@/lib/use-help-resource", () => ({
  useHelpResource: (path: string | null) => ({
    data: path === null ? null : mockRequest,
    loading: false,
    error: null,
    load: mockLoad,
    setData: mockSetData,
    ...(path ? mockOverrides[path] : {}),
  }),
}));
jest.mock("@/lib/use-help-draft-guard", () => ({ useHelpDraftGuard: jest.fn() }));
jest.mock("@/lib/me-context", () => ({
  useMeContext: () => ({ me: { id: 7, capabilities: mockCaps } }),
}));
jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    t: (key: string, params: Record<string, string> = {}) =>
      ((({ ...mockCommonEn, ...mockhelpDeskEn }) as Record<string, string>)[key] ?? key).replace(
        /\{(\w+)\}/g,
        (_: string, name: string) => params[name] ?? "",
      ),
  }),
}));
jest.mock("@/lib/api-mutation", () => ({
  apiMutation: (...args: unknown[]) => mockMutate(...args),
}));
jest.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    code?: string;
    details?: unknown;
    constructor(message: string, status: number, code?: string, details?: unknown) {
      super(message);
      this.status = status;
      this.code = code;
      this.details = details;
    }
  },
}));
jest.mock("@/components/RequestFeedback", () => ({
  RequestFeedback: ({ error }: { error?: Error | null }) =>
    error ? <MockText>{error.message}</MockText> : null,
}));
jest.mock("@/components/project-ui", () => ({ NavRow: () => null }));
jest.mock("@/components/status-notice", () => ({
  InfoNotice: ({ text }: { text: string }) => <MockText>{text}</MockText>,
}));
jest.mock("@/theme", () => ({
  colors: new Proxy({}, { get: () => "#000" }),
  space: new Proxy({}, { get: () => 8 }),
  radius: new Proxy({}, { get: () => 8 }),
  type: new Proxy({}, { get: () => ({}) }),
}));
jest.mock("@/components/floating-title", () => ({ useLargeTitleFade: () => ({}) }));
jest.mock("@/components/page-title", () => ({
  PageTitle: ({ title }: { title: string }) => <MockText>{title}</MockText>,
}));
jest.mock("@/components/person-avatar", () => ({
  PersonAvatar: ({ name, uri }: { name?: string; uri?: string | null }) => (
    <MockText>{`avatar:${name}:${uri ?? "none"}`}</MockText>
  ),
}));
jest.mock("@/components/help-desk/rows", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  const GroupHeader = ({
    title,
    count,
    expanded,
    onToggle,
  }: {
    title: string;
    count?: number;
    expanded?: boolean;
    onToggle?: () => void;
  }) => {
    const label = (
      <Text>
        {title}
        {count === undefined ? null : <Text>{` / ${count}`}</Text>}
      </Text>
    );
    return onToggle ? (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={count === undefined ? title : `${title}, ${count}`}
        accessibilityState={{ expanded: !!expanded }}
        onPress={onToggle}
      >
        {label}
      </Pressable>
    ) : (
      label
    );
  };
  return {
    HELP_STATUS: new Proxy(
      {},
      {
        get: (_, key) => ({
          label: "helpOpen",
          symbol: "circle",
          closed: key === "resolved" || key === "cancelled",
        }),
      },
    ),
    RequestRow: ({ request }: { request: { id: number; description?: string } }) => (
      <Text>{request.description ?? `request-${request.id}`}</Text>
    ),
    GroupHeader,
    HelpGroup: ({
      title,
      count,
      expanded = true,
      onToggle,
      children,
    }: {
      title?: string;
      count?: number;
      expanded?: boolean;
      onToggle?: () => void;
      children: React.ReactNode;
    }) => (
      <View>
        {title ? (
          <GroupHeader
            title={title}
            count={count}
            expanded={onToggle ? expanded : undefined}
            onToggle={onToggle}
          />
        ) : null}
        {expanded ? children : null}
      </View>
    ),
    StatusMark: () => null,
    StatusBadge: () => null,
    requestOwner: () => "Ada",
    REQUEST_ROW_INSET: 64,
    statusMoment: (request: { createdAt: string }) => request.createdAt,
    HelperRow: () => null,
  };
});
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
        <MockPressable
          key={value}
          accessibilityRole="tab"
          accessibilityLabel={value}
          onPress={() => onChange(index)}
        >
          <MockText>{value}</MockText>
        </MockPressable>
      ))}
    </MockView>
  ),
}));
jest.mock("@/components/native-ui", () => ({
  AndroidHeaderButton: ({
    menu = [],
    onSelect,
  }: {
    menu?: { id: string; label: string }[];
    onSelect?: (id: string) => void;
  }) => (
    <MockView>
      {menu.map((item) => (
        <MockPressable
          key={item.id}
          accessibilityRole="menuitem"
          accessibilityLabel={item.label}
          onPress={() => onSelect?.(item.id)}
        />
      ))}
    </MockView>
  ),
  EmptyState: ({
    title,
    action,
  }: {
    title: string;
    action?: { label: string; onPress: () => void };
  }) => (
    <MockView>
      <MockText>{title}</MockText>
      {action ? (
        <MockPressable
          accessibilityLabel={action.label}
          accessibilityRole="button"
          onPress={action.onPress}
        />
      ) : null}
    </MockView>
  ),
  StatusPill: ({ children }: { children: React.ReactNode }) => <MockText>{children}</MockText>,
  InfoRow: ({ label, value }: { label: string; value: string }) => (
    <MockText>{`${label}: ${value}`}</MockText>
  ),
  Section: ({ children }: { children: React.ReactNode }) => <MockView>{children}</MockView>,
  Separator: () => null,
  ActionButton: ({
    label,
    onPress,
    disabled,
    busy,
  }: {
    label: string;
    onPress: () => void;
    disabled?: boolean;
    busy?: boolean;
  }) => (
    <MockPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled || busy}
      onPress={onPress}
    >
      <MockText>{label}</MockText>
    </MockPressable>
  ),
  ToggleRow: ({
    label,
    value,
    onChange,
    disabled,
  }: {
    label: string;
    value: boolean;
    onChange: (value: boolean) => void;
    disabled?: boolean;
  }) => (
    <MockPressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      disabled={disabled}
      onPress={() => onChange(!value)}
    >
      <MockText>{label}</MockText>
    </MockPressable>
  ),
}));
jest.mock("@/components/help-desk/primitives", () => ({
  useRequestPage: () => ({ progress: null, shown: false }),
  HelpRequestPage: ({
    children,
    action,
    trailing,
  }: {
    children: React.ReactNode;
    action?: { label: string; onPress: () => void; disabled?: boolean };
    trailing?: React.ReactNode;
  }) => (
    <MockView>
      {trailing}
      {action ? (
        <MockPressable
          accessibilityRole="button"
          accessibilityLabel={action.label}
          disabled={action.disabled}
          onPress={action.onPress}
        >
          <MockText>{action.label}</MockText>
        </MockPressable>
      ) : null}
      {children}
    </MockView>
  ),
  // The real pickers open sheets; here the challenge is one tap.
  useTopicPicker: () => ({ open: () => {} }),
  useChallengePicker: ({
    onChange,
  }: {
    onChange: (challenge: { id: number; name: string }) => void;
  }) => ({ open: () => onChange({ id: 5, name: "Best API" }) }),
}));
jest.mock("@/components/form-card", () => ({
  RisingFormCard: ({ children }: { children: React.ReactNode }) => children,
  FormCard: ({
    children,
    saveLabel,
    saveDisabled,
    onSave,
  }: {
    children: React.ReactNode;
    saveLabel: string;
    saveDisabled: boolean;
    onSave: () => void;
  }) => (
    <MockView>
      <MockPressable
        accessibilityRole="button"
        accessibilityLabel={saveLabel}
        disabled={saveDisabled}
        onPress={onSave}
      />
      {children}
    </MockView>
  ),
}));
jest.mock("@/components/schedule-form-parts", () => ({
  OptionRow: ({ label, onPress }: { label: string; onPress?: () => void }) => (
    <MockPressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} />
  ),
  SwitchRow: ({
    label,
    value,
    onChange,
    disabled,
  }: {
    label: string;
    value: boolean;
    onChange: (value: boolean) => void;
    disabled?: boolean;
  }) => (
    <MockPressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      disabled={disabled}
      onPress={() => onChange(!value)}
    />
  ),
}));

beforeEach(() => {
  jest.clearAllMocks();
  resetHelpListPrefs();
  mockCaps = ["helpdesk:request"];
  mockRequest = {
    id: 41,
    status: "open",
    description: "Build fails",
    location: "Desk 5",
    topics: [{ id: 1, name: "Frontend" }],
    other: false,
    queuedAt: "2027-02-20T09:00:00Z",
    queuePosition: 1,
    challenge: null,
    preferSponsor: false,
    requester: { userId: 7, displayName: "Ada" },
    routing: "matched",
    notifiedCount: 2,
    claim: null,
    createdAt: "2027-02-20T09:00:00Z",
    resolvedAt: null,
    cancelledAt: null,
    viewer: {
      canCancel: false,
      canEdit: false,
      canClaim: true,
      canRelease: false,
      canResolve: false,
      notified: true,
    },
  };
});
it("claims with the selected meeting location and blocks duplicate taps while pending (H66)", async () => {
  let finish!: (value: HelpRequest) => void;
  mockMutate.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  await render(<HelpRequestScreen />);
  await fireEvent.press(screen.getByLabelText(mockhelpDeskEn.helpMeetElsewhere));
  const buttons = mockPrompt.mock.calls[0][1] as { onPress?: (value: string) => void }[];
  await act(async () => {
    buttons[1].onPress?.("Sponsor stand");
    buttons[1].onPress?.("Sponsor stand");
  });
  expect(mockMutate).toHaveBeenCalledTimes(1);
  expect(mockMutate).toHaveBeenCalledWith("/api/helpdesk/requests/41/claim", {
    mode: "meet_at",
    meetingLocation: "Sponsor stand",
  });
  await act(async () => finish(mockRequest));
  expect(mockSetData).toHaveBeenCalledWith(mockRequest);
});
it("refreshes after a competing claim and shows the localized conflict (H66)", async () => {
  mockMutate.mockRejectedValue(
    new ApiError("Conflict", 409, "conflict", { code: "help_request_already_claimed" }),
  );
  await render(<HelpRequestScreen />);
  await fireEvent.press(screen.getByLabelText(mockhelpDeskEn.helpOnWay));
  await waitFor(() =>
    expect(currentError()?.message).toBe("Someone else has already claimed this request."),
  );
  expect(mockLoad).toHaveBeenCalled();
});
it("uses server-provided action permissions and displays team meeting instructions (H64)", async () => {
  mockRequest = {
    ...mockRequest,
    status: "claimed",
    claim: {
      helper: null,
      mode: "meet_at",
      meetingLocation: "Mentor corner",
      claimedAt: "2027-02-20T09:00:00Z",
    },
    viewer: { ...mockRequest.viewer, canClaim: false, canResolve: true },
  };
  await render(<HelpRequestScreen />);
  expect(screen.queryByLabelText(mockhelpDeskEn.helpOnWay)).toBeNull();
  expect(screen.getByText(/Meet at Mentor corner/)).toBeTruthy();
  expect(screen.getByLabelText(mockCommonEn.confirm)).toBeTruthy();
});
it("only resolves a help request after confirmation (H66)", async () => {
  mockRequest = {
    ...mockRequest,
    status: "claimed",
    viewer: { ...mockRequest.viewer, canClaim: false, canResolve: true },
  };
  mockMutate.mockResolvedValue({ ...mockRequest, status: "resolved" });
  await render(<HelpRequestScreen />);

  expect(mockMutate).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByLabelText(mockCommonEn.confirm));
  expect(mockMutate).toHaveBeenCalledWith("/api/helpdesk/requests/41/resolve", undefined);
});
it("collapses equal claimed and resolved moments and gives the meeting its own section (H64)", async () => {
  mockRequest = {
    ...mockRequest,
    status: "resolved",
    resolvedAt: "2027-02-20T09:00:00Z",
    claim: {
      helper: null,
      mode: "meet_at",
      meetingLocation: "Mentor corner",
      claimedAt: "2027-02-20T09:00:00Z",
    },
    viewer: { ...mockRequest.viewer, canClaim: false, canResolve: false },
  };
  await render(<HelpRequestScreen />);
  expect(screen.getByText("Claimed and resolved")).toBeTruthy();
  expect(screen.queryByText("Resolved", { exact: true })).toBeNull();
  expect(screen.getByText("Meeting point")).toBeTruthy();
});
it("submits a request with no topic as unspecified (H64/H65)", async () => {
  mockMutate.mockResolvedValue({ ...mockRequest, id: 42 });
  await render(<NewHelpRequestScreen />);
  await fireEvent.changeText(screen.getByLabelText("What do you need?"), "Need hardware help");
  await fireEvent.changeText(screen.getByLabelText("Where are you?"), "Desk 5");
  await fireEvent.press(screen.getByLabelText("Challenge"));
  await fireEvent.press(screen.getByLabelText("Prefer a sponsor"));
  await fireEvent.press(screen.getByLabelText("Send request"));
  await waitFor(() =>
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: "/help-desk/request/[id]",
      params: { id: 42 },
    }),
  );
  expect(mockMutate).toHaveBeenCalledWith("/api/helpdesk/requests", {
    description: "Need hardware help",
    location: "Desk 5",
    topicIds: [],
    other: true,
    challengeId: 5,
    preferSponsor: true,
  });
});

it("retries with the text written after the failure (H64, #2120)", async () => {
  mockMutate.mockReset().mockRejectedValueOnce(new ApiError("down", 503));
  await render(<NewHelpRequestScreen />);
  await fireEvent.changeText(screen.getByLabelText("What do you need?"), "Need help");
  await fireEvent.changeText(screen.getByLabelText("Where are you?"), "Desk 5");
  await fireEvent.press(screen.getByLabelText("Send request"));
  await waitFor(() => expect(currentError()?.onRetry).toBeDefined());
  await fireEvent.changeText(screen.getByLabelText("Where are you?"), "Desk 9");

  mockMutate.mockResolvedValueOnce({ ...mockRequest, id: 42 });
  await act(async () => currentError()?.onRetry?.());
  expect(mockMutate).toHaveBeenLastCalledWith(
    "/api/helpdesk/requests",
    expect.objectContaining({ location: "Desk 9" }),
  );
});

it("blocks sending while the help desk is closed and says so (H64)", async () => {
  mockOverrides["/api/helpdesk/schedule"] = {
    data: { open: false, nextChangeAt: null, windows: [], configured: true },
  };
  await render(<NewHelpRequestScreen />);
  expect(screen.getByText(mockCommonEn.helpDeskClosed)).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText("What do you need?"), "Need help");
  await fireEvent.changeText(screen.getByLabelText("Where are you?"), "Desk 5");
  await fireEvent.press(screen.getByLabelText("Send request"));
  expect(mockMutate).not.toHaveBeenCalled();
  mockOverrides = {};
});

it("shows the requester's photo from the directory entry, else the photo route (H64)", async () => {
  await render(<HelpRequestScreen />);
  expect(screen.getByText("avatar:Ada:/api/users/7/photo")).toBeTruthy();
});

it("shows the requester once, as a person row, without a second photo beside the title (H64)", async () => {
  mockRequest = {
    ...mockRequest,
    requesterProfile: {
      userId: 7,
      displayName: "Ada",
      photoUrl: "/api/users/7/photo?v=2",
      headline: "Builder",
    },
  } as HelpRequest;
  await render(<HelpRequestScreen />);
  // The requester row is a pressable, mocked out here: no avatar may remain beside the title.
  expect(screen.queryAllByText(/^avatar:/)).toHaveLength(0);
});

describe("request title and Description (H64)", () => {
  const long = `Build fails on CI 🚀. See https://example.com/logs?id=1 for more.\n\n${"detail ".repeat(60)}`;
  it("the title is always Help request and a short text appears once, in Description", async () => {
    mockRequest = { ...mockRequest, description: "Help!" };
    await render(<HelpRequestScreen />);
    expect(screen.getByText(mockhelpDeskEn.helpRequestTitle)).toBeTruthy();
    expect(screen.getByText(mockhelpDeskEn.helpDescription)).toBeTruthy();
    expect(screen.getAllByText("Help!")).toHaveLength(1);
  });
  it("a long multi-paragraph request is shown whole, once, in Description", async () => {
    mockRequest = { ...mockRequest, description: long };
    await render(<HelpRequestScreen />);
    expect(screen.getByText(long.trim())).toBeTruthy();
    expect(screen.getAllByText(/Build fails on CI/)).toHaveLength(1);
  });
  it("a request without text has no Description section", async () => {
    mockRequest = { ...mockRequest, description: "" };
    await render(<HelpRequestScreen />);
    expect(screen.queryByText(mockhelpDeskEn.helpDescription)).toBeNull();
  });
});

it("shows the challenge and sponsor preference on the request (H65)", async () => {
  mockRequest = { ...mockRequest, challenge: { id: 5, name: "Best API" }, preferSponsor: true };
  await render(<HelpRequestScreen />);
  expect(screen.getByLabelText("Challenge, Best API")).toBeTruthy();
  expect(screen.getByLabelText("Prefer a sponsor, Yes")).toBeTruthy();
});

it("edits an open request after confirming it moves to the end of the queue (H64)", async () => {
  mockEdit = "41";
  mockLoad.mockResolvedValue(undefined);
  mockMutate.mockResolvedValue(mockRequest);
  mockAlert.mockImplementation(
    (_title: string, _message: string, buttons: { text: string; onPress?: () => void }[]) =>
      buttons.find((button) => button.text === "Edit and move to end")?.onPress?.(),
  );
  await render(<NewHelpRequestScreen />);
  await fireEvent.changeText(screen.getByLabelText("What do you need?"), "Build still fails");
  await fireEvent.press(screen.getByLabelText("Save changes"));
  await waitFor(() =>
    expect(mockMutate).toHaveBeenCalledWith(
      "/api/helpdesk/requests/41",
      expect.objectContaining({ description: "Build still fails", challengeId: null }),
      "PATCH",
    ),
  );
  expect(mockBack).toHaveBeenCalledTimes(1);
  mockEdit = undefined;
});

describe("editing a help request while its data is unavailable", () => {
  beforeEach(() => {
    mockEdit = "41";
    mockMutate.mockReset();
    mockLoad.mockReset();
  });
  afterEach(() => {
    mockEdit = undefined;
    mockOverrides = {};
  });

  it("offers retry instead of a blank form when the saved request failed to load", async () => {
    mockOverrides = {
      "/api/helpdesk/requests/41": { data: null, error: new Error("Couldn't load") },
    };
    await render(<NewHelpRequestScreen />);
    expect(screen.getByText("Couldn't load")).toBeTruthy();
    expect(screen.queryByLabelText("What do you need?")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Save changes"));
    expect(mockMutate).not.toHaveBeenCalled();
  });

  it("shows no form while the saved request is still loading", async () => {
    mockOverrides = { "/api/helpdesk/requests/41": { data: null, loading: true } };
    await render(<NewHelpRequestScreen />);
    expect(screen.queryByLabelText("What do you need?")).toBeNull();
  });

  it("does not send an unchanged edit that would only lose the queue position", async () => {
    await render(<NewHelpRequestScreen />);
    await fireEvent.press(screen.getByLabelText("Save changes"));
    expect(mockAlert).not.toHaveBeenCalled();
    expect(mockMutate).not.toHaveBeenCalled();
  });
});

describe("HelpRequestList states", () => {
  const resource = (requests: unknown[] | null, error: Error | null = null) =>
    ({
      data: requests ? { requests } : null,
      error,
      loading: false,
      load: jest.fn(),
      setData: jest.fn(),
    }) as never;

  it("says there are no requests when the server returned none", async () => {
    await render(<HelpRequestList own resource={resource([])} />);
    expect(screen.getByText("No help requests")).toBeTruthy();
  });

  it("tells a status filter that hid everything apart from an empty queue, and clears it", async () => {
    const onClear = jest.fn();
    await render(
      <HelpRequestList
        own
        filters={{ statuses: ["resolved"], challengeIds: [] }}
        onClearFilters={onClear}
        resource={resource([{ id: 1, status: "open" }])}
      />,
    );
    expect(screen.queryByText("No help requests")).toBeNull();
    expect(screen.getByText("No results")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Clear filters" }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it("offers to ask for help from an empty list of one's own requests, and only there (H64)", async () => {
    const onRequest = jest.fn();
    const { rerender } = await render(
      <HelpRequestList own resource={resource([])} onRequest={onRequest} />,
    );
    const button = () => screen.queryAllByRole("button");
    expect(button()).toHaveLength(1);
    await fireEvent.press(button()[0]);
    expect(onRequest).toHaveBeenCalledTimes(1);
    await rerender(<HelpRequestList own={false} resource={resource([])} onRequest={onRequest} />);
    expect(button()).toHaveLength(0);
    await rerender(<HelpRequestList own resource={resource([])} />);
    expect(button()).toHaveLength(0);
  });

  it("separates viewer claims, other helpers' claims, open queue and closed requests", async () => {
    await render(
      <HelpRequestList
        own={false}
        resource={resource([
          { id: 1, status: "claimed", description: "Mine", claim: { helper: { userId: 7 } } },
          { id: 2, status: "claimed", description: "Theirs", claim: { helper: { userId: 8 } } },
          { id: 3, status: "open", description: "Waiting" },
          { id: 4, status: "resolved", description: "Done", claim: { helper: { userId: 8 } } },
        ])}
      />,
    );
    expect(screen.getByRole("button", { name: "Claimed by you, 1" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Claimed, 1" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Available, 1" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Closed, 1" })).toBeTruthy();
    expect(screen.getByText("Mine")).toBeTruthy();
    expect(screen.getByText("Theirs")).toBeTruthy();
    expect(screen.getByText("Waiting")).toBeTruthy();
    expect(screen.getByText("Done")).toBeTruthy();
  });

  it("collapses and expands Claimed without hiding viewer claims or open requests, and persists across refreshes", async () => {
    const items = [
      { id: 1, status: "claimed", description: "Mine", claim: { helper: { userId: 7 } } },
      { id: 2, status: "claimed", description: "Theirs", claim: { helper: { userId: 8 } } },
      { id: 3, status: "open", description: "Waiting" },
    ];
    const view = await render(<HelpRequestList own={false} resource={resource(items)} />);
    const claimedHeader = screen.getByRole("button", { name: "Claimed, 1" });
    expect(claimedHeader.props.accessibilityState).toEqual({ expanded: true });

    await fireEvent.press(claimedHeader);

    expect(screen.getByRole("button", { name: "Claimed, 1" }).props.accessibilityState).toEqual({
      expanded: false,
    });
    expect(screen.getByText("Claimed / 1")).toBeTruthy();
    expect(screen.queryByText("Theirs")).toBeNull();
    expect(screen.getByText("Mine")).toBeTruthy();
    expect(screen.getByText("Waiting")).toBeTruthy();

    await view.unmount();
    await render(<HelpRequestList own={false} resource={resource(items)} />);
    expect(screen.getByRole("button", { name: "Claimed, 1" }).props.accessibilityState).toEqual({
      expanded: false,
    });
    expect(screen.queryByText("Theirs")).toBeNull();
    expect(screen.getByText("Mine")).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "Claimed, 1" }));
    expect(screen.getByRole("button", { name: "Claimed, 1" }).props.accessibilityState).toEqual({
      expanded: true,
    });
    expect(screen.getByText("Theirs")).toBeTruthy();
  });

  it("groups by challenge, alphabetically with unassigned last, instead of by state", async () => {
    await render(
      <HelpRequestList
        own={false}
        groupBy="challenge"
        resource={resource([
          { id: 1, status: "open", challenge: null },
          { id: 2, status: "resolved", challenge: { id: 2, name: "Zeta" } },
          { id: 3, status: "claimed", challenge: { id: 1, name: "Alpha" } },
        ])}
      />,
    );
    const titles = ["Alpha", "Zeta", "Unspecified"].map((title) =>
      screen.getByRole("button", { name: new RegExp(`^${title},`) }),
    );
    expect(titles).toHaveLength(3);
    expect(screen.queryByText("Claimed by you")).toBeNull();
    expect(screen.queryByText("Claimed")).toBeNull();
  });

  it("never reports an empty queue when the first load failed", async () => {
    await render(<HelpRequestList own resource={resource(null, new Error("Offline"))} />);
    expect(screen.getByText("Offline")).toBeTruthy();
    expect(screen.queryByText("No help requests")).toBeNull();
  });
});
