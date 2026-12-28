import { act, screen, userEvent, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { AppState } from "react-native";

function mockNothing() {
  return null;
}
function mockPassthrough({ children }: { children: ReactNode }) {
  return children;
}
function mockSubscribe() {
  return () => {};
}

const mockSession = { cookie: "" };

jest.mock("expo-font", () => ({ useFonts: () => [true, null] }));
jest.mock("expo-splash-screen", () => ({
  preventAutoHideAsync: jest.fn(async () => true),
  hideAsync: jest.fn(async () => undefined),
}));
jest.mock("expo-network", () => ({
  addNetworkStateListener: () => ({ remove: () => {} }),
  getNetworkStateAsync: async () => ({ isConnected: true }),
}));
jest.mock("expo-router", () => ({
  ErrorBoundary: mockNothing,
  useRootNavigationState: () => ({ key: "root" }),
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), setParams: jest.fn() }),
}));
jest.mock("expo-router/react-navigation", () => ({
  DarkTheme: { colors: {} },
  DefaultTheme: { colors: {} },
  ThemeProvider: mockPassthrough,
}));
jest.mock("expo-router/stack", () => {
  const { TextInput } = require("react-native");
  const Stack = ({ children }: { children: ReactNode }) => children;
  Stack.Protected = ({ guard, children }: { guard: boolean; children: ReactNode }) =>
    guard ? children : null;
  Stack.Screen = ({ name }: { name: string }) =>
    name === "(auth)" ? <TextInput testID="signed-out-field" /> : null;
  return { Stack };
});
jest.mock("@/theme/colors", () => ({
  colors: new Proxy({}, { get: () => "#000000" }),
  navigationCanvas: { light: "#f2f2f7", dark: "#000000" },
}));
jest.mock("@/components/sign-in-reveal", () => ({ SignInReveal: mockNothing }));
jest.mock("@/components/adaptive-frame", () => ({ AdaptiveFrame: mockPassthrough }));
jest.mock("@/components/app-back-gesture", () => ({ AppBackGesture: mockPassthrough }));
jest.mock("@/components/alert-host", () => ({ AlertHost: mockNothing }));
jest.mock("@/components/error-toast-host", () => ({ ErrorToastHost: mockNothing }));
jest.mock("@/components/language-sync", () => ({ LanguageSync: mockNothing }));
jest.mock("@/components/maintenance-screen", () => ({ MaintenanceScreen: mockNothing }));
jest.mock("@/components/onboarding-prompts", () => ({ OnboardingPrompts: mockNothing }));
jest.mock("@/components/pending-removal-screen", () => ({ PendingRemovalScreen: mockNothing }));
jest.mock("@/components/session-state", () => ({ SessionState: mockNothing }));
jest.mock("@/components/upgrade-required-screen", () => ({ UpgradeRequiredScreen: mockNothing }));
jest.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
  apiFetch: jest.fn(),
  getCurrentSessionCookie: () => mockSession.cookie,
}));
jest.mock("@/lib/api-mode", () => ({
  ApiModeProvider: mockPassthrough,
  useApiMode: () => ({ mode: "production", setMode: jest.fn() }),
}));
jest.mock("@/lib/auth-client", () => ({ signOut: jest.fn() }));
jest.mock("@/lib/i18n", () => ({
  LocaleProvider: mockPassthrough,
  useLocale: () => ({ t: (key: string) => key, language: "en", setLanguage: jest.fn() }),
}));
jest.mock("@/lib/live-activities/use-live-activities", () => ({ useLiveActivities: jest.fn() }));
jest.mock("@/lib/maintenance", () => ({ useMaintenancePhase: () => null }));
jest.mock("@/lib/nfc-reader", () => ({ setNfcShield: jest.fn() }));
jest.mock("@/lib/notification-permission-gate", () => ({
  useNotificationPermissionGate: () => "unknown",
}));
jest.mock("@/components/notification-taps", () => ({
  NotificationTaps: () => null,
  useNotificationTap: () => ({ tapped: null, onOpened: () => {} }),
}));
jest.mock("@/lib/offline-cache", () => ({
  clearCachedValue: async () => undefined,
  clearCachedValues: async () => undefined,
  readCachedValue: async () => null,
  writeCachedValue: async () => undefined,
}));
jest.mock("@/lib/push", () => ({ registerForPushNotifications: jest.fn() }));
jest.mock("@/lib/router-tabs-inset", () => ({ useRouterTabBarInsets: () => ({}) }));
jest.mock("@/lib/schedule", () => ({ refreshScheduleCache: jest.fn() }));
jest.mock("@/lib/schedule-background-task", () => ({ useScheduleBackgroundRefresh: jest.fn() }));
jest.mock("@/lib/server-events", () => ({
  setServerEventIdentity: jest.fn(),
  startDomainEventStream: mockSubscribe,
  startPersonalEventStream: mockSubscribe,
  subscribeToServerEvent: mockSubscribe,
}));
jest.mock("@/lib/storage-usage", () => ({ retryPendingRosterWipe: async () => undefined }));
jest.mock("@/lib/upgrade-required", () => ({ useUpgradeRequired: () => false }));
jest.mock("@/lib/use-local-reminders", () => ({ useLocalReminders: jest.fn() }));
jest.mock("@/lib/wallet-cache", () => ({ warmWalletCache: jest.fn() }));
jest.mock("@/theme/screen-orientation", () => ({ useOrientationPolicy: jest.fn() }));

import RootLayout from "@/app/_layout";
import { ApiError, apiFetch } from "@/lib/api";
import { notifySignOut } from "@/lib/sign-out-events";
import { renderMobile } from "./render";

const profile = { id: 7, hasEventAccess: true, capabilities: [], language: "en" };
const unauthorized = new ApiError("no session", 401);
const noConnection = new TypeError("Network request failed");
let profileRequest: () => Promise<unknown>;
let appStateListeners: Set<(state: string) => void>;

async function returnToForeground() {
  await act(async () => {
    for (const state of ["inactive", "active"]) {
      for (const listener of appStateListeners) listener(state);
    }
  });
}

async function typeInto(text: string) {
  const field = await screen.findByTestId("signed-out-field");
  await userEvent.setup().type(field, text);
  return field;
}

/** The same host instance, not an equal one: a remounted native field is an empty field. */
function expectSameField(field: unknown) {
  expect(screen.queryByTestId("signed-out-field")).toBe(field);
}

beforeEach(() => {
  mockSession.cookie = "";
  appStateListeners = new Set();
  (AppState as { currentState: string }).currentState = "active";
  jest.spyOn(AppState, "addEventListener").mockImplementation((_event, listener) => {
    appStateListeners.add(listener as (state: string) => void);
    return { remove: () => appStateListeners.delete(listener as (state: string) => void) };
  });
  jest
    .mocked(apiFetch)
    .mockImplementation((path) =>
      path === "/api/me" ? profileRequest() : Promise.resolve({ editions: [] }),
    );
});
afterEach(() => jest.restoreAllMocks());

/** Sign-in, forgotten password and reset password all live in the `(auth)` route (H4, H55). */
describe("signed-out forms keep what was typed", () => {
  it("while the first return to the app after signing out checks the session", async () => {
    mockSession.cookie = "session=a";
    profileRequest = async () => profile;
    await renderMobile(<RootLayout />);
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith("/api/me/editions"));
    mockSession.cookie = "";
    await act(async () => void notifySignOut());

    const field = await typeInto("someone@example.com");
    let answer!: (error: Error) => void;
    profileRequest = () => new Promise((_resolve, reject) => (answer = reject));
    await returnToForeground();
    expectSameField(field);

    await act(async () => answer(unauthorized));
    expectSameField(field);
  });

  it("when the session the server ended cannot be checked again", async () => {
    mockSession.cookie = "session=ended";
    profileRequest = () => Promise.reject(unauthorized);
    await renderMobile(<RootLayout />);

    const field = await typeInto("someone@example.com");
    profileRequest = () => Promise.reject(noConnection);
    await returnToForeground();
    expectSameField(field);

    profileRequest = () => Promise.reject(unauthorized);
    await returnToForeground();
    expectSameField(field);
  });

  it("never opens sign-in while a session nobody disproved is checked again", async () => {
    mockSession.cookie = "session=a";
    profileRequest = () => Promise.reject(noConnection);
    await renderMobile(<RootLayout />);
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith("/api/me", expect.anything()));

    let answer!: (error: Error) => void;
    profileRequest = () => new Promise((_resolve, reject) => (answer = reject));
    await returnToForeground();
    expect(screen.queryByTestId("signed-out-field")).toBeNull();

    await act(async () => answer(unauthorized));
    expect(screen.getByTestId("signed-out-field")).toBeTruthy();
  });
});
