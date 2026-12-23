import { waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

const mockUser = { id: 7, hasEventAccess: true, capabilities: [], language: "en" };
function mockPending() {
  return new Promise(() => {});
}
function mockNothing() {
  return null;
}
function mockPassthrough({ children }: { children: ReactNode }) {
  return children;
}
function mockSubscribe() {
  return () => {};
}

jest.mock("expo-font", () => ({ useFonts: () => [true, null] }));
jest.mock("expo-splash-screen", () => ({
  preventAutoHideAsync: jest.fn(async () => true),
  hideAsync: jest.fn(async () => undefined),
}));
jest.mock("expo-router", () => ({
  ErrorBoundary: mockNothing,
  useLocalSearchParams: () => ({}),
  usePathname: () => "/",
  useRootNavigationState: () => ({ key: "root" }),
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), setParams: jest.fn() }),
}));
jest.mock("expo-router/react-navigation", () => ({
  DarkTheme: { colors: {} },
  DefaultTheme: { colors: {} },
  ThemeProvider: mockNothing,
}));
jest.mock("expo-router/stack", () => ({ Stack: mockNothing }));
jest.mock("expo-application", () => ({ nativeApplicationVersion: "1.0.4" }));

jest.mock("@/theme/colors", () => ({
  colors: new Proxy({}, { get: () => "#000000" }),
  navigationCanvas: { light: "#f2f2f7", dark: "#000000" },
}));

jest.mock("@/components/sign-in-reveal", () => ({
  SignInReveal: mockNothing,
  startSignInReveal: jest.fn(),
  endSignInReveal: jest.fn(),
  markFirstScreenReady: jest.fn(),
}));
jest.mock("@/components/adaptive-frame", () => ({ AdaptiveFrame: mockPassthrough }));
jest.mock("@/components/app-back-gesture", () => ({ AppBackGesture: mockPassthrough }));
jest.mock("@/components/alert-host", () => ({ AlertHost: mockNothing }));
jest.mock("@/components/error-toast-host", () => ({ ErrorToastHost: mockNothing }));
jest.mock("@/components/maintenance-screen", () => ({ MaintenanceScreen: mockNothing }));
jest.mock("@/components/pending-removal-screen", () => ({ PendingRemovalScreen: mockNothing }));
jest.mock("@/components/RequestFeedback", () => ({ RequestFeedback: mockNothing }));
jest.mock("@/components/session-state", () => ({ SessionState: mockNothing }));
jest.mock("@/components/upgrade-required-screen", () => ({ UpgradeRequiredScreen: mockNothing }));

jest.mock("@/lib/api", () => ({ apiFetch: jest.fn() }));
jest.mock("@/lib/api-mode", () => ({
  ApiModeProvider: mockPassthrough,
  useApiMode: () => ({ mode: "production", setMode: jest.fn() }),
}));
jest.mock("@/lib/auth-client", () => ({ signIn: { email: jest.fn() }, signOut: jest.fn() }));
jest.mock("@/lib/env", () => ({ EVENT_WEBSITE_DISPLAY: "event.example" }));
jest.mock("@/lib/company-tag-link", () => ({
  collectCompanyTagHref: jest.fn(),
  takePendingCompanyTag: () => mockPending(),
}));
jest.mock("@/lib/i18n", () => ({
  isSupportedLanguage: () => false,
  LocaleProvider: mockPassthrough,
  useLocale: () => ({ t: (key: string) => key, language: "en", setLanguage: jest.fn() }),
}));
jest.mock("@/lib/live-activities/use-live-activities", () => ({ useLiveActivities: jest.fn() }));
jest.mock("@/lib/maintenance", () => ({ useMaintenancePhase: () => null }));
jest.mock("@/lib/me-context", () => ({
  MeProvider: mockPassthrough,
  useMeActions: () => ({ refetch: jest.fn() }),
  useMeContext: () => ({
    me: mockUser,
    authenticated: true,
    loading: false,
    error: null,
    offline: false,
    viewedEdition: null,
    offlineEntryAvailable: false,
    enterOffline: jest.fn(),
    refetch: jest.fn(),
  }),
}));
jest.mock("@/lib/nfc-reader", () => ({ setNfcShield: jest.fn() }));
jest.mock("@/lib/notification-permission-gate", () => ({
  setNotificationPermissionGate: jest.fn(),
  useNotificationPermissionGate: () => "asks",
}));
jest.mock("@/lib/notifications-setup", () => ({ setupNotificationListeners: mockSubscribe }));
jest.mock("@/lib/onboarding-journey", () => ({
  journeySteps: () => [],
  ONBOARDING_PATH: "/onboarding",
  readLocalOnboarding: () => mockPending(),
  readOnboarding: () => mockPending(),
  shouldPresentOnboarding: () => false,
}));
jest.mock("@/lib/push", () => ({ registerForPushNotifications: jest.fn() }));
jest.mock("@/lib/router-tabs-inset", () => ({ useRouterTabBarInsets: () => ({}) }));
jest.mock("@/lib/schedule", () => ({ refreshScheduleCache: () => mockPending() }));
jest.mock("@/lib/schedule-background-task", () => ({ useScheduleBackgroundRefresh: jest.fn() }));
jest.mock("@/theme/screen-orientation", () => ({ useOrientationPolicy: jest.fn() }));
jest.mock("@/lib/server-events", () => ({
  startPersonalEventStream: mockSubscribe,
  subscribeToServerEvent: mockSubscribe,
}));
jest.mock("@/lib/upgrade-required", () => ({ useUpgradeRequired: () => false }));
jest.mock("@/lib/use-helper-preparation-access", () => ({
  useHelperPreparationAccess: () => ({ pending: false, eligible: false, error: null }),
}));
jest.mock("@/lib/use-local-reminders", () => ({ useLocalReminders: jest.fn() }));
jest.mock("@/lib/wallet-cache", () => ({ warmWalletCache: () => mockPending() }));

import * as SplashScreen from "expo-splash-screen";
import RootLayout from "@/app/_layout";
import SignInScreen from "@/app/(auth)/sign-in";
import { apiFetch } from "@/lib/api";
import { registerForPushNotifications } from "@/lib/push";
import { renderMobile } from "./render";

describe("background failures are reported", () => {
  let warn: jest.SpyInstance;

  beforeEach(() => {
    warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => warn.mockRestore());

  it("logs a failed push token registration (H50)", async () => {
    const failure = new Error("token endpoint down");
    jest.mocked(registerForPushNotifications).mockRejectedValue(failure);

    await renderMobile(<RootLayout />);

    await waitFor(() =>
      expect(warn).toHaveBeenCalledWith("Push token registration failed", failure),
    );
  });

  it("logs a splash screen that cannot be hidden", async () => {
    const failure = new Error("no native splash screen");
    jest.mocked(SplashScreen.hideAsync).mockRejectedValueOnce(failure);

    await renderMobile(<RootLayout />);

    await waitFor(() =>
      expect(warn).toHaveBeenCalledWith("Could not hide the splash screen", failure),
    );
  });

  it("logs unavailable event branding and keeps sign-in usable (H4)", async () => {
    const failure = new Error("offline");
    jest.mocked(apiFetch).mockRejectedValue(failure);

    const view = await renderMobile(<SignInScreen />);

    await waitFor(() =>
      expect(warn).toHaveBeenCalledWith("Sign-in event branding failed to load", failure),
    );
    expect(view.getByText("signInButton")).toBeTruthy();
  });
});
