import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import OnboardingJourneyScreen from "@/components/onboarding-journey-screen";

// The native journey: only steps still awaiting an answer, one at a time, each answer persisted.

const mockBack = jest.fn();
const mockApiFetch = jest.fn();

jest.mock("expo-notifications", () => ({
  getPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
}));
jest.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {
    status = 0;
  },
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));
let mockDeviceSteps: string[] = ["notifications"];
jest.mock("@/lib/onboarding-device", () => ({
  readDeviceSteps: async () => mockDeviceSteps,
  markDeviceStep: jest.fn(async () => undefined),
}));
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: mockBack, replace: jest.fn() }),
  useFocusEffect: (effect: () => void) => require("react").useEffect(effect, [effect]),
}));
jest.mock("@/lib/me-context", () => ({
  useMeContext: () => ({
    me: { id: 7, hasEventAccess: true, dietaryLocked: false },
    refetch: jest.fn().mockResolvedValue(undefined),
  }),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@/theme/layout-participant", () => ({
  useParticipantLayout: () => ({ content: {}, gutter: 16 }),
}));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#000000" }) }));
jest.mock("@/components/RequestFeedback", () => ({ RequestFeedback: () => null }));
jest.mock("@/lib/haptics", () => ({ haptic: jest.fn() }));
jest.mock("@/components/native-ui", () => {
  const ReactLib = require("react");
  const Native = require("react-native");
  const _wrap = ({ children }: { children?: unknown }) =>
    ReactLib.createElement(Native.View, null, children);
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
    ToggleRow: () => null,
  };
});
jest.mock("@/components/rsvp-fields", () => ({ RsvpFields: () => null }));
jest.mock("@/lib/use-food-intolerances", () => ({
  useFoodIntolerances: () => ({ intolerances: [], error: null, loading: false, reload: jest.fn() }),
}));
let mockHasPushDevice = true;
jest.mock("@/lib/use-notification-preferences", () => ({
  useNotificationPreferences: () => ({
    prefs: {
      channels: ["in_app", "email", "push"],
      mandatoryCategories: ["queue"],
      emailOptInCategories: ["queue", "schedule", "challenge"],
      hasPushDevice: mockHasPushDevice,
      overrides: [],
    },
    channels: ["in_app", "email", "push"],
    loading: false,
    error: null,
    load: jest.fn().mockResolvedValue(undefined),
    enabledFor: () => true,
    toggle: jest.fn(),
    savingKey: null,
    actionError: null,
  }),
}));
jest.mock("@/lib/push", () => ({
  registerForPushNotifications: jest.fn().mockResolvedValue(undefined),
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
jest.mock("@/lib/rsvps", () => ({
  useRsvps: () => ({ data: null, items: [], draft: {}, setDraft: jest.fn(), load: jest.fn() }),
}));

const step = (name: string, status: string) => ({
  step: name,
  status,
  required: false,
  deferredUntil: null,
  actions: status === "pending" ? ["complete", "defer", "skip", "decline"] : [],
});

beforeEach(() => {
  mockDeviceSteps = ["notifications"];
  mockBack.mockReset();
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

function onlyNotificationsOpen() {
  mockDeviceSteps = [];
  mockApiFetch.mockImplementation((path: string, init?: { method?: string }) =>
    path === "/api/me/onboarding" && !init?.method
      ? Promise.resolve({
          eventKey: "default",
          revision: 1,
          steps: [step("notifications", "pending")],
        })
      : Promise.resolve({}),
  );
}

describe("OnboardingJourneyScreen", () => {
  it("lists only what is still open, never what was completed or declined", async () => {
    await render(<OnboardingJourneyScreen />);
    expect(await screen.findByText("Mentor profile")).toBeTruthy();
    expect(screen.queryByText("Food and allergies")).toBeNull();
    expect(screen.queryByText("Public profile")).toBeNull();
    expect(screen.queryByText("Share that you're coming")).toBeNull();
  });

  it("records No thanks as a skip and leaves when nothing else is open", async () => {
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    await fireEvent.press(await screen.findByLabelText("No thanks"));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockApiFetch).toHaveBeenCalledWith(
      "/api/me/onboarding/mentor_profile",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ action: "skip" }) }),
    );
  });

  it("does not decide a step twice after going back to it", async () => {
    mockHasPushDevice = false;
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    await fireEvent.press(await screen.findByLabelText("No thanks"));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    await fireEvent.press(screen.getByLabelText("No thanks"));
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
    expect(screen.queryByLabelText("I'm not a tech profile")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Start"));
    expect(await screen.findByLabelText("Yes, I want to help")).toBeTruthy();
    expect(screen.queryByLabelText("No thanks")).toBeNull();
    expect(screen.queryByLabelText("I'm not a tech profile")).toBeNull();
  });

  it("puts a step off with Later", async () => {
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    await fireEvent.press(await screen.findByLabelText("Remind me later"));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    const call = mockApiFetch.mock.calls.find(
      ([path]) => path === "/api/me/onboarding/mentor_profile",
    );
    expect(JSON.parse(call?.[1].body).action).toBe("defer");
  });

  it("asks what this phone shows before the email choices when the app is registered", async () => {
    mockHasPushDevice = true;
    onlyNotificationsOpen();
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    expect(await screen.findByText("Push notifications")).toBeTruthy();
    expect(screen.queryByText("You can change these any time in Account.")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Continue"));
    expect(await screen.findByText("You can change these any time in Account.")).toBeTruthy();
  });

  it("goes straight to email without a registered phone", async () => {
    mockHasPushDevice = false;
    onlyNotificationsOpen();
    await render(<OnboardingJourneyScreen />);
    await fireEvent.press(await screen.findByLabelText("Start"));
    expect(await screen.findByText("You can change these any time in Account.")).toBeTruthy();
    expect(screen.queryByText("Push notifications")).toBeNull();
  });
});
