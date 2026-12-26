import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AppState, Linking } from "react-native";
import OnboardingJourneyScreen from "@/components/onboarding-journey-screen";
import { ApiError } from "@/lib/api";
import { FOLDED_DUO, paintedSpan, windowWidth } from "./painted-span";

const mockBack = jest.fn();
const mockPush = jest.fn();
const mockApiFetch = jest.fn();

let mockPermission = "granted";
jest.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));
let mockDeviceSteps: string[] = ["notifications"];
jest.mock("@/lib/onboarding-device", () => ({
  readDeviceSteps: async () => mockDeviceSteps,
  markDeviceStep: jest.fn(async () => undefined),
}));
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, back: mockBack, replace: jest.fn() }),
  useFocusEffect: (effect: () => void) => require("react").useEffect(effect, [effect]),
}));
let mockMe: Record<string, unknown> = {};
jest.mock("@/lib/me-context", () => ({
  useMeContext: () => ({
    me: { id: 7, hasEventAccess: true, dietaryLocked: false, ...mockMe },
    refetch: jest.fn().mockResolvedValue(undefined),
  }),
}));
let mockColumn = 0;
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: mockColumn }),
}));
jest.mock("@/theme/layout-participant", () => ({
  useParticipantLayout: () => ({
    content: { alignSelf: "center", maxWidth: 472, paddingHorizontal: 16, width: "100%" },
    gutter: 16,
  }),
}));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#000000" }) }));
jest.mock("@/components/RequestFeedback", () => ({
  RequestFeedback: ({ error, loading }: { error?: Error | null; loading?: boolean }) =>
    loading || error
      ? require("react").createElement(
          require("react-native").Text,
          null,
          loading ? "loading" : error?.message,
        )
      : null,
}));
jest.mock("@/lib/haptics", () => require("./haptics-mock").hapticsMock());
jest.mock("@/components/native-ui", () => {
  const ReactLib = require("react");
  const Native = require("react-native");
  return {
    ActionButton: ({
      label,
      onPress,
      disabled,
    }: {
      label: string;
      onPress: () => void;
      disabled?: boolean;
    }) =>
      ReactLib.createElement(
        Native.Pressable,
        { accessibilityRole: "button", accessibilityLabel: label, disabled, onPress },
        ReactLib.createElement(Native.Text, null, label),
      ),
    FloatingGlassButton: () => null,
    Section: ({
      title,
      footer,
      children,
    }: {
      title?: string;
      footer?: string;
      children?: unknown;
    }) =>
      ReactLib.createElement(
        Native.View,
        null,
        title ? ReactLib.createElement(Native.Text, null, title) : null,
        children,
        footer ? ReactLib.createElement(Native.Text, null, footer) : null,
      ),
    Separator: () => null,
    ToggleRow: ({
      label,
      value,
      disabled,
    }: {
      label: string;
      value: boolean;
      disabled?: boolean;
    }) => ReactLib.createElement(Native.Switch, { accessibilityLabel: label, value, disabled }),
  };
});
jest.mock("@/components/rsvp-fields", () => ({ RsvpFields: () => null }));
let mockCatalogError: Error | null = null;
jest.mock("@/lib/use-food-intolerances", () => ({
  useFoodIntolerances: () => ({
    intolerances: [],
    error: mockCatalogError,
    loading: false,
    reload: jest.fn(),
  }),
}));
let mockHasPushDevice = true;
let mockPreferencesError: Error | null = null;
const mockLoadPreferences = jest.fn().mockResolvedValue(undefined);
jest.mock("@/lib/use-notification-preferences", () => ({
  useNotificationPreferences: () => ({
    prefs: mockPreferencesError
      ? null
      : {
          channels: ["in_app", "email", "push"],
          mandatoryCategories: ["queue"],
          emailOptInCategories: ["queue", "schedule", "challenge"],
          hasPushDevice: mockHasPushDevice,
          overrides: [],
        },
    channels: ["in_app", "email", "push"],
    loading: false,
    error: mockPreferencesError,
    load: mockLoadPreferences,
    enabledFor: () => true,
    toggle: jest.fn(),
    savingKey: null,
    actionError: null,
  }),
}));
const mockRegister = jest.fn().mockResolvedValue(undefined);
const mockAskPermission = jest.fn(async (_options: { prompt: boolean }) => ({
  status: mockPermission,
}));
jest.mock("@/lib/push", () => ({
  notificationPermission: (options: { prompt: boolean }) => mockAskPermission(options),
  registerForPushNotifications: (...args: unknown[]) => mockRegister(...args),
}));
jest.mock("@/components/live-activity-kinds-screen", () => ({ KindOrderList: () => null }));
jest.mock("@/components/sortable-list", () => ({
  SortableScrollLock: { Provider: ({ children }: { children: unknown }) => children },
}));
jest.mock("@/components/notification-settings-screen", () => ({ categoryTitle: (c: string) => c }));
jest.mock("@/lib/live-activities/use-live-activities-setting", () => ({
  useLiveActivitiesSetting: () => ({ available: false }),
}));
jest.mock("@/lib/live-activities/use-live-activity-kinds", () => ({
  useLiveActivityKinds: () => ({ kinds: [] }),
}));
let mockRsvps: Record<string, unknown> = {};
jest.mock("@/lib/rsvps", () => ({
  ...jest.requireActual("@/lib/rsvps"),
  useRsvps: () => ({
    data: null,
    items: [],
    draft: {},
    setDraft: jest.fn(),
    load: jest.fn(),
    ...mockRsvps,
  }),
}));

const step = (name: string, status: string) => ({
  step: name,
  status,
  required: false,
  deferredUntil: null,
  actions: status === "pending" ? ["complete", "defer", "skip", "decline"] : [],
});

beforeEach(() => {
  mockMe = { foodIntolerances: [] };
  mockRsvps = {};
  mockDeviceSteps = ["notifications"];
  mockPermission = "granted";
  mockCatalogError = null;
  mockPreferencesError = null;
  mockAskPermission.mockReset();
  mockAskPermission.mockImplementation(async () => ({ status: mockPermission }));
  mockRegister.mockReset();
  mockRegister.mockResolvedValue(undefined);
  mockBack.mockReset();
  mockPush.mockReset();
  mockApiFetch.mockReset();
  mockApiFetch.mockImplementation((path: string, init?: { method?: string }) =>
    path === "/api/me/onboarding" && !init?.method
      ? Promise.resolve({
          eventKey: "default",
          revision: 1,
          steps: [
            step("dietary", "completed"),
            step("networking", "declined"),
            step("mentor_profile", "pending"),
            step("share", "pending"),
          ],
        })
      : Promise.resolve({}),
  );
});

function onlyOpen(...names: string[]) {
  openWith(names);
}

function openWith(names: string[], companies?: { id: number; name: string }[]) {
  mockApiFetch.mockImplementation((path: string, init?: { method?: string }) =>
    path === "/api/me/onboarding" && !init?.method
      ? Promise.resolve({
          eventKey: "default",
          revision: 1,
          steps: names.map((name) => step(name, "pending")),
          companies,
        })
      : Promise.resolve({}),
  );
}

const disabled = (label: string) =>
  screen.getByLabelText(label).props.accessibilityState?.disabled === true;

function onlyNotificationsOpen() {
  mockDeviceSteps = [];
  onlyOpen("notifications");
}

describe("OnboardingJourneyScreen", () => {
  it("lists only what is still open, never what was completed or declined", async () => {
    await render(<OnboardingJourneyScreen />);
    expect(await screen.findByText("Mentor profile")).toBeTruthy();
    expect(screen.queryByText("Food and allergies")).toBeNull();
    expect(screen.queryByText("Public profile")).toBeNull();
    expect(screen.queryByText("Share that you're coming")).toBeNull();
  });

  it("draws its symbol under the Duo's side column (H55, #1916)", async () => {
    const { page, width } = FOLDED_DUO;
    mockColumn = page.right;
    const restore = windowWidth(width);
    await render(<OnboardingJourneyScreen />);
    await screen.findByText("Mentor profile");
    mockColumn = 0;
    expect(paintedSpan("onboarding-step", width, page).right).toBe(width);
    expect(paintedSpan("onboarding-title", width, page).right).toBe(width - page.right - 16);
    await act(async () => restore());
  });

  it("records turning mentoring down and leaves when nothing else is open", async () => {
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    await fireEvent.press(await screen.findByLabelText("I won't be a mentor"));
    await fireEvent.press(screen.getByLabelText("Continue"));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockApiFetch).toHaveBeenCalledWith(
      "/api/me/onboarding/mentor_profile",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ action: "decline" }) }),
    );
  });

  it("does not decide a step twice after going back to it", async () => {
    mockHasPushDevice = false;
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    await fireEvent.press(await screen.findByLabelText("I won't be a mentor"));
    await fireEvent.press(screen.getByLabelText("Continue"));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    await fireEvent.press(screen.getByLabelText("Continue"));
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(2));
    expect(
      mockApiFetch.mock.calls.filter(([path]) => path === "/api/me/onboarding/mentor_profile"),
    ).toHaveLength(1);
  });

  it("offers no way out of mentoring to someone who may not opt out (H61)", async () => {
    mockApiFetch.mockImplementation((path: string, init?: { method?: string }) =>
      path === "/api/me/onboarding" && !init?.method
        ? Promise.resolve({
            eventKey: "default",
            revision: 1,
            steps: [{ ...step("mentor_profile", "pending"), actions: ["complete", "defer"] }],
          })
        : Promise.resolve({}),
    );
    await render(<OnboardingJourneyScreen />);
    expect(await screen.findByLabelText("Remind me later")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Start"));
    expect(await screen.findByLabelText("Yes, I want to help")).toBeTruthy();
    expect(screen.queryByLabelText("I won't be a mentor")).toBeNull();
  });

  it("finishes mentoring by publishing the mentor profile the server asks for (H61)", async () => {
    const api = mockApiFetch.getMockImplementation();
    mockApiFetch.mockImplementation((path: string, init?: { method?: string }) => {
      if (path === "/api/me/helper-profile") return Promise.resolve({ published: true });
      if (path === "/api/me/mentor-profile")
        return Promise.resolve({ eligible: true, published: Boolean(init?.method) });
      return api?.(path, init);
    });
    const view = await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    await fireEvent.press(await screen.findByLabelText("Yes, I want to help"));
    await fireEvent.press(screen.getByLabelText("Continue"));
    await view.rerender(<OnboardingJourneyScreen />);
    await waitFor(() => expect(mockBack).toHaveBeenCalled(), { timeout: 4000 });
    expect(
      mockApiFetch.mock.calls
        .filter(([, init]) => init?.method)
        .map(([path, init]) => [path, JSON.parse(init.body)]),
    ).toEqual([
      ["/api/me/mentor-profile", { published: true }],
      ["/api/me/onboarding/mentor_profile", { action: "complete" }],
    ]);
  });

  it("puts a step off with Later", async () => {
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    await fireEvent.press(await screen.findByLabelText("Remind me later"));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    const call = mockApiFetch.mock.calls.find(
      ([path]) => path === "/api/me/onboarding/mentor_profile",
    );
    expect(JSON.parse(call?.[1].body)).toEqual({ action: "defer" });
  });

  it("leaves turning mentoring down to its own step", async () => {
    await render(<OnboardingJourneyScreen />);
    expect(await screen.findByLabelText("Start")).toBeTruthy();
    expect(screen.queryByLabelText("I won't be a mentor")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Start"));
    expect(await screen.findByLabelText("I won't be a mentor")).toBeTruthy();
  });

  it.each([
    "dietary",
    "networking",
    "mentor_profile",
    "rsvp",
    "notifications",
  ])("offers Remind me later as the only exit, never Skip, in %s", async (name) => {
    if (name === "notifications") onlyNotificationsOpen();
    else onlyOpen(name);
    await render(<OnboardingJourneyScreen />);
    expect(await screen.findByLabelText("Remind me later")).toBeTruthy();
    await fireEvent.press(await screen.findByLabelText("Start"));
    expect(await screen.findByLabelText("Remind me later")).toBeTruthy();
    expect(screen.queryByLabelText("Skip")).toBeNull();
  });

  it("keeps Continue disabled on a choice step until one answer is chosen", async () => {
    onlyOpen("networking");
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    expect(await screen.findByLabelText("Continue")).toBeTruthy();
    expect(disabled("Continue")).toBe(true);
    await fireEvent.press(screen.getByLabelText("Set up my profile"));
    expect(screen.getByLabelText("Set up my profile").props.accessibilityState.checked).toBe(true);
    expect(disabled("Continue")).toBe(false);
    await fireEvent.press(screen.getByLabelText("Continue"));
    expect(mockPush).toHaveBeenCalledWith("/networking-profile");
    expect(mockApiFetch.mock.calls.map(([path]) => path)).not.toContain(
      "/api/me/onboarding/networking",
    );
  });

  function mockProfile(shared: () => boolean) {
    onlyOpen("networking");
    const api = mockApiFetch.getMockImplementation();
    mockApiFetch.mockImplementation((path: string, init?: { method?: string }) =>
      path === "/api/me/public-profile"
        ? Promise.resolve({
            socials: [],
            cv: null,
            preview: { socials: [] },
            directoryVisible: shared(),
          })
        : api?.(path, init),
    );
  }
  const sent = () =>
    mockApiFetch.mock.calls
      .filter(([, init]) => init?.method)
      .map(([path, init]) => [init.method, path, JSON.parse(init.body)]);

  it("hides the profile, then records that the person opts out (H55)", async () => {
    // A profile already shared is not asked about, so it was shared while this step was open.
    let sharedOnWeb = false;
    mockProfile(() => sharedOnWeb);
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    await fireEvent.press(await screen.findByLabelText("Opt out"));
    sharedOnWeb = true;
    await fireEvent.press(screen.getByLabelText("Continue"));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(sent()).toEqual([
      [
        "PUT",
        "/api/me/public-profile",
        expect.objectContaining({ completeOnboarding: true, directoryVisible: false }),
      ],
      ["PUT", "/api/me/onboarding/networking", { action: "decline" }],
    ]);
  });

  async function openEditorAndReturn(shared: boolean) {
    mockProfile(() => shared && mockPush.mock.calls.length > 0);
    const view = await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    await fireEvent.press(await screen.findByLabelText("Set up my profile"));
    await fireEvent.press(screen.getByLabelText("Continue"));
    await view.rerender(<OnboardingJourneyScreen />);
  }
  const checked = (label: string) => screen.getByLabelText(label).props.accessibilityState.checked;

  it("goes on by itself when the profile comes back shared", async () => {
    await openEditorAndReturn(true);
    await waitFor(() => expect(mockBack).toHaveBeenCalled(), { timeout: 4000 });
    expect(mockApiFetch).toHaveBeenCalledWith(
      "/api/me/onboarding/networking",
      expect.objectContaining({ body: expect.stringContaining("complete") }),
    );
  });

  it("comes back unshared with not taking part chosen, and lets it be changed", async () => {
    await openEditorAndReturn(false);
    await waitFor(() => expect(checked("Opt out")).toBe(true), { timeout: 4000 });
    expect(disabled("Continue")).toBe(false);
    await fireEvent.press(screen.getByLabelText("Set up my profile"));
    await act(() => new Promise((resolve) => setTimeout(resolve, 900)));
    expect(checked("Set up my profile")).toBe(true);
  });

  it("keeps Continue disabled on food until it is answered", async () => {
    onlyOpen("dietary");
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    expect(await screen.findByLabelText("Continue")).toBeTruthy();
    expect(disabled("Continue")).toBe(true);
  });

  it("saves the food answer before the step is done (H4)", async () => {
    mockMe = { foodIntolerances: [3] };
    onlyOpen("dietary");
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    await fireEvent.changeText(await screen.findByLabelText("Dietary notes"), " No nuts ");
    await fireEvent.press(screen.getByLabelText("Continue"));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(sent()).toEqual([
      ["PATCH", "/api/me", { foodIntolerances: [3], foodIntoleranceNotes: "No nuts" }],
      ["PUT", "/api/me/onboarding/dietary", { action: "complete" }],
    ]);
  });

  it("keeps the food step open when the answer could not be saved (H4)", async () => {
    mockMe = { foodIntolerances: [3] };
    onlyOpen("dietary");
    const api = mockApiFetch.getMockImplementation();
    mockApiFetch.mockImplementation((path: string, init?: { method?: string }) =>
      path === "/api/me" ? Promise.reject(new ApiError("not saved", 500)) : api?.(path, init),
    );
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    await fireEvent.press(await screen.findByLabelText("Continue"));
    expect(await screen.findByText("not saved")).toBeTruthy();
    expect(sent().map(([, path]) => path)).toEqual(["/api/me"]);
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("names no role or company and closes on the last step, without a hand-off (H73)", async () => {
    mockMe = { foodIntolerances: [], attendanceKind: "sponsor", isSponsorRep: true };
    openWith(["mentor_profile"], [{ id: 13, name: "Orbital Labs" }]);
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    expect(screen.queryByText(/joining/)).toBeNull();
    expect(await screen.findByText("Mentoring is not judging")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("I won't be a mentor"));
    await fireEvent.press(screen.getByLabelText("Continue"));
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("asks what this phone shows before the email choices when the app is registered", async () => {
    mockHasPushDevice = true;
    onlyNotificationsOpen();
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    expect(await screen.findByLabelText("announcements")).toBeTruthy();
    expect(screen.queryByText("You can change these any time in Account.")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Continue"));
    expect(await screen.findByText("You can change these any time in Account.")).toBeTruthy();
  });

  it("goes straight to email without a registered phone", async () => {
    mockHasPushDevice = false;
    onlyNotificationsOpen();
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    expect(await screen.findByText(/queue calls reach you by email/)).toBeTruthy();
    expect(screen.queryByLabelText("announcements")).toBeNull();
  });

  it("judges the emails on preferences read after this phone was registered", async () => {
    mockHasPushDevice = true;
    mockLoadPreferences.mockClear();
    mockRegister.mockReset();
    let registered: () => void = () => undefined;
    mockRegister.mockReturnValue(
      new Promise<void>((resolve) => {
        registered = resolve;
      }),
    );
    onlyNotificationsOpen();
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    await waitFor(() => expect(mockAskPermission).toHaveBeenCalledWith({ prompt: true }));
    await waitFor(() => expect(mockRegister).toHaveBeenCalledWith(7));
    expect(screen.queryByLabelText("Continue")).toBeNull();
    const before = mockLoadPreferences.mock.calls.length;
    registered();
    expect(await screen.findByLabelText("announcements")).toBeTruthy();
    expect(mockLoadPreferences.mock.calls.length).toBeGreaterThan(before);
    mockRegister.mockResolvedValue(undefined);
  });

  it("goes on with the emails when the phone never finishes registering (#1965)", async () => {
    mockHasPushDevice = false;
    mockRegister.mockReturnValue(new Promise(() => undefined));
    onlyNotificationsOpen();
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    expect(await screen.findByText("loading")).toBeTruthy();
    expect(screen.queryByLabelText("Continue")).toBeNull();
    expect(await screen.findByLabelText("Continue", {}, { timeout: 6500 })).toBeTruthy();
    expect(disabled("Retry")).toBe(false);
    await fireEvent.press(screen.getByLabelText("Retry"));
    expect(disabled("Retry")).toBe(true);
  }, 10_000);

  it("goes on when the phone cannot say whether notifications are allowed (#1965)", async () => {
    mockAskPermission.mockRejectedValue(new Error("no answer"));
    onlyNotificationsOpen();
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    expect(await screen.findByLabelText("Continue")).toBeTruthy();
  });

  it.each([
    [
      "notifications",
      () => {
        mockPreferencesError = new Error("refused");
      },
    ],
    [
      "rsvp",
      () => {
        mockRsvps = { error: new Error("refused"), loading: false };
      },
    ],
  ])("lets a person out of %s when it cannot load and may not be put off (#1965)", async (name, fail) => {
    fail();
    if (name === "notifications") mockDeviceSteps = [];
    mockApiFetch.mockImplementation((path: string, init?: { method?: string }) =>
      path === "/api/me/onboarding" && !init?.method
        ? Promise.resolve({
            eventKey: "default",
            revision: 1,
            steps: [{ ...step(name, "pending"), actions: ["complete"] }],
          })
        : Promise.resolve({}),
    );
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    expect(await screen.findByText("refused")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Remind me later"));
    expect(mockBack).toHaveBeenCalled();
  });

  it("says when the food list could not be read (#1965)", async () => {
    mockCatalogError = new Error("no food list");
    onlyOpen("dietary");
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    expect(await screen.findByText("no food list")).toBeTruthy();
  });

  it("keeps queue emails on when notifications were refused, whatever else is registered", async () => {
    mockHasPushDevice = true;
    mockPermission = "denied";
    onlyNotificationsOpen();
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    const queue = await screen.findByLabelText("Queue calls");
    expect(queue.props.value).toBe(true);
    expect(queue.props.disabled).toBe(true);
    expect(screen.queryByLabelText("announcements")).toBeNull();
    expect(screen.getByText(/queue calls reach you by email/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Continue"));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    const saved = mockApiFetch.mock.calls.find(
      ([path]) => path === "/api/me/notification-preferences/onboarding",
    );
    expect(JSON.parse(saved?.[1].body).preferences).toContainEqual({
      category: "queue",
      channel: "email",
      enabled: true,
    });
  });

  it("goes through the phone's own choices once notifications are allowed in the settings", async () => {
    const openSettings = jest.spyOn(Linking, "openSettings").mockResolvedValue();
    const listen = jest.spyOn(AppState, "addEventListener");
    mockHasPushDevice = true;
    mockPermission = "denied";
    onlyNotificationsOpen();
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    await fireEvent.press(await screen.findByLabelText("Open Settings"));
    expect(openSettings).toHaveBeenCalledTimes(1);
    mockPermission = "granted";
    await act(async () => {
      for (const [, changed] of listen.mock.calls) changed("active");
    });
    await fireEvent.press(await screen.findByLabelText("Continue"));
    const queue = await screen.findByLabelText("Queue calls");
    expect(queue.props.value).toBe(false);
    expect(queue.props.disabled).toBeFalsy();
    openSettings.mockRestore();
    listen.mockRestore();
  });

  it("asks this phone about notifications already answered elsewhere without deciding twice", async () => {
    mockHasPushDevice = true;
    mockDeviceSteps = [];
    mockApiFetch.mockImplementation((path: string, init?: { method?: string }) =>
      path === "/api/me/onboarding" && !init?.method
        ? Promise.resolve({
            eventKey: "default",
            revision: 1,
            steps: [step("notifications", "completed")],
          })
        : Promise.resolve({}),
    );
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    expect(await screen.findByLabelText("announcements")).toBeTruthy();
    // The server no longer lets this step be put off: Continue is the only way on.
    expect(screen.queryByLabelText("Remind me later")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Continue"));
    expect((await screen.findByLabelText("Queue calls")).props.disabled).toBeFalsy();
    await fireEvent.press(screen.getByLabelText("Continue"));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockApiFetch.mock.calls.map(([path]) => path)).not.toContain(
      "/api/me/onboarding/notifications",
    );
  });

  it("says what each answer about the public profile means", async () => {
    onlyOpen("networking");
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    expect(await screen.findByLabelText("Set up my profile")).toBeTruthy();
    expect(
      screen.getByText(
        "Nobody sees your profile, and the project gallery doesn't show your name. You can turn it on later in Account.",
      ),
    ).toBeTruthy();
  });

  it("explains why attendance is asked", async () => {
    onlyOpen("rsvp");
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    expect(await screen.findByText(/It helps us plan seats and food/)).toBeTruthy();
  });

  it("lets the food details be changed from their review while they are open", async () => {
    mockMe = {
      foodIntolerances: [],
      dietaryConfirmedAt: "2026-10-10T10:00:00.000Z",
      foodIntoleranceNotes: "No nuts",
    };
    onlyOpen();
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    expect(await screen.findByText("No nuts")).toBeTruthy();
    expect(screen.queryByText(/tell the organization/)).toBeNull();
    await fireEvent.press(screen.getByLabelText("Change"));
    expect((await screen.findByLabelText("Dietary notes")).props.value).toBe("No nuts");
  });

  it("sends locked food details to the organization instead of offering a change", async () => {
    mockMe = {
      foodIntolerances: [],
      dietaryLocked: true,
      dietaryConfirmedAt: "2026-10-10T10:00:00.000Z",
      foodIntoleranceNotes: "No nuts",
    };
    onlyOpen();
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    expect(await screen.findByText(/tell the organization/)).toBeTruthy();
    expect(screen.queryByLabelText("Change")).toBeNull();
  });

  it("stays on the activities and says why when their answers are rejected", async () => {
    const items = [{ activityId: 1, answer: null, locked: false }];
    const rejected = new ApiError("Changes to this RSVP are closed", 409);
    mockRsvps = {
      data: { items },
      items,
      draft: { 1: "yes" },
      changed: true,
      save: jest.fn().mockRejectedValue(rejected),
    };
    onlyOpen("rsvp");
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    await fireEvent.press(await screen.findByLabelText("Continue"));
    const dock = within(await screen.findByTestId("floating-dock"));
    expect(await dock.findByText(rejected.message)).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
    expect(mockApiFetch).not.toHaveBeenCalledWith("/api/me/onboarding/rsvp", expect.anything());
  });

  it.each([
    ["was already decided on another device", 409],
    ["was switched off meanwhile (#1965)", 404],
  ])("moves on when the step %s", async (_, status) => {
    mockApiFetch.mockImplementation((_path: string, init?: { method?: string }) =>
      init?.method
        ? Promise.reject(new ApiError("refused", status))
        : Promise.resolve({
            eventKey: "default",
            revision: 1,
            steps: [step("mentor_profile", "pending")],
          }),
    );
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    await fireEvent.press(await screen.findByLabelText("I won't be a mentor"));
    await fireEvent.press(screen.getByLabelText("Continue"));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
  });

  it("keeps Continue disabled until every open activity has an answer", async () => {
    const items = [
      { activityId: 1, answer: "yes", locked: false },
      { activityId: 2, answer: null, locked: false },
      { activityId: 3, answer: null, locked: true },
    ];
    const save = jest.fn().mockResolvedValue(undefined);
    mockRsvps = { data: { items }, items, changed: true, save };
    onlyOpen("rsvp");
    const view = await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    expect(await screen.findByLabelText("Continue")).toBeTruthy();
    expect(disabled("Continue")).toBe(true);
    await fireEvent.press(screen.getByLabelText("Continue"));
    expect(save).not.toHaveBeenCalled();

    mockRsvps = { ...mockRsvps, draft: { 2: "unsure" } };
    await view.rerender(<OnboardingJourneyScreen />);
    await fireEvent.press(screen.getByLabelText("Continue"));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(mockApiFetch).toHaveBeenCalledWith(
        "/api/me/onboarding/rsvp",
        expect.objectContaining({ body: JSON.stringify({ action: "complete" }) }),
      ),
    );
  });
});
