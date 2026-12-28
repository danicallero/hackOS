import { CAPABILITIES } from "@hackos/shared/capabilities";
import { act, fireEvent, screen, userEvent, waitFor, within } from "@testing-library/react-native";
import { Alert, Dimensions, Linking, ScrollView, StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

const testMetrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockSetParams = jest.fn();
let mockSearchParams: Record<string, string | undefined> = {};
const mockFocusEffect = jest.fn();
const mockApiFetch = jest.fn();
const mockRequestAccountRemovalPin = jest.fn();
const mockFetchAccountRemovalEligibility = jest.fn();
const mockMeContext = {
  me: {
    id: 1,
    email: "person@example.com",
    emailVerified: true,
    name: "Ada",
    surname: "Lovelace",
    image: null,
    dni: null,
    badgeId: null,
    language: "en",
    foodIntolerances: [],
    foodIntoleranceNotes: null,
    shirtSize: null,
    notes: null,
    accountState: "active" as const,
    removal: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    visibleRoleName: "participant" as const,
    hasEventAccess: true,
    hasQueueItems: false,
    capabilities: [] as string[],
  },
  loading: false,
  error: null,
  refetch: jest.fn().mockResolvedValue(undefined),
};

const mockAlert = jest.fn(
  (_title: string, _body?: string, buttons?: Array<{ style?: string; onPress?: () => void }>) =>
    buttons?.find((button) => button.style === "destructive")?.onPress?.(),
);
jest.mock("@/lib/alert", () => ({
  alert: (...args: Parameters<typeof mockAlert>) => mockAlert(...args),
}));

jest.mock("@/components/app-menu", () => ({
  ...jest.requireActual("@/components/app-menu"),
  MenuView: ({ children }: { children: unknown }) => children,
}));
jest.mock("expo-router", () => ({
  useIsFocused: () => true,
  useNavigation: () => ({ setOptions: jest.fn() }),
  useFocusEffect: (callback: () => void) => {
    mockFocusEffect(callback);
    const ReactLib = require("react");
    ReactLib.useEffect(callback, []);
  },
  useLocalSearchParams: () => mockSearchParams,
  useRouter: () => ({ push: mockPush, replace: mockReplace, setParams: mockSetParams }),
  useScrollToTop: jest.fn(),
  Stack: (() => {
    const Toolbar = ({ children }: { children: unknown }) => children;
    Toolbar.View = ({ children }: { children: unknown }) => children;
    Toolbar.Button = () => null;
    return { Screen: () => null, Toolbar };
  })(),
}));
let mockLiquidGlass = false;
jest.mock("@/components/glass-view", () => ({
  ...jest.requireActual("@/components/glass-view"),
  isRealLiquidGlassAvailable: () => mockLiquidGlass,
}));
jest.mock("expo-router/stack", () => {
  const Toolbar = ({ children }: { children: unknown }) => children;
  Toolbar.Button = () => null;
  return {
    __esModule: true,
    default: { Screen: () => null, Toolbar },
    Stack: { Screen: () => null },
  };
});
jest.mock("@/components/native-ui", () => require("./native-ui-mocks").nativeUi);
jest.mock("@/components/RequestFeedback", () => {
  const ReactLib = require("react");
  const Native = require("react-native");
  return {
    RequestFeedback: ({
      error,
      loading,
      message,
      onRetry,
    }: {
      error?: Error | null;
      loading?: boolean;
      message?: string;
      onRetry?: () => void;
    }) =>
      loading
        ? ReactLib.createElement(Native.Text, null, "Loading")
        : error
          ? ReactLib.createElement(
              Native.View,
              { accessibilityRole: "alert" },
              ReactLib.createElement(Native.Text, null, message ?? error.message),
              onRetry
                ? ReactLib.createElement(
                    Native.Pressable,
                    { accessibilityRole: "button", accessibilityLabel: "Retry", onPress: onRetry },
                    ReactLib.createElement(Native.Text, null, "Retry"),
                  )
                : null,
            )
          : null,
  };
});
jest.mock("@/lib/api", () => {
  class MockApiError extends Error {
    status: number;
    code?: string;
    details?: unknown;

    constructor(message: string, status: number, code?: string, details?: unknown) {
      super(message);
      this.name = "ApiError";
      this.status = status;
      this.code = code;
      this.details = details;
    }
  }
  return {
    ApiError: MockApiError,
    apiFetch: (...args: unknown[]) => mockApiFetch(...args),
    getCurrentSessionCookie: () => "",
  };
});
jest.mock("@/lib/auth-client", () => ({
  forceLocalSignOut: jest.fn(),
  signOut: jest.fn().mockResolvedValue({ error: null }),
}));
jest.mock("@/lib/env", () => ({
  API_URL: "https://api.example.test",
  EVENT_WEBSITE_URL: "https://event.example",
}));
jest.mock("@/lib/haptics", () => require("./haptics-mock").hapticsMock());
jest.mock("@/lib/i18n", () => {
  const translate = (key: string, values?: Record<string, string>) =>
    ({
      accountAccredited: "Accredited",
      accountContact: "Contact",
      accountDeleteSection: "Delete account",
      accountDeleteOutcomeDelete: "Full deletion",
      accountDeleteOutcomeDeleteBody: "Nothing is kept.",
      accountDeleteOutcomeAnonymize: "Closure with anonymization",
      accountDeleteOutcomeAnonymizeBody: "Anonymous audit data stays.",
      accountDeleteIntegrityWarning: "Staff will reconcile records.",
      accountDeleteParticipationConsequence: "Your HackUDC participation ends at once.",
      accountDeleteDocumentationConsequence:
        "No named participation or ECTS certificates afterwards.",
      accountDeleteRetainedDisclosure: "See what data may be retained",
      accountDeleteRetainedDisclosureHide: "Hide retained data",
      accountDeleteVenueExitWarning:
        "You're recorded as inside the HackUDC venue. GPUL event staff must record your exit before hackOS can finish deleting your account.",
      accountDeleteContinue: "Continue to delete account",
      accountDeleteAction: "Delete my account permanently",
      accountDeleteConfirmAlertTitle: "Delete your account?",
      accountDeleteLead: "You'll lose your account and everything in it.",
      accountDeleteLeadActive: "You'll lose your account, your ticket and your place at HackUDC.",
      accountDeleteIrreversible: "This can't be undone.",
      accountDeleteWhatYouLose: "What you lose",
      accountDeleteWhatHappens: "What happens",
      accountDeleteLoseTicket: "Your ticket and your badge.",
      accountDeleteLoseContacts: "Your contacts and your notes on them.",
      accountDeleteStepPassword: "You confirm with your password.",
      accountDeleteStepCode: "You confirm with a code we email you.",
      accountDeleteStepSignOut: "You're signed out on every device at once.",
      accountDeleteStepErase: "Your profile, photo, CV and personal details are erased.",
      accountDeleteConfirmTitle: "Confirm account deletion",
      accountDeleteCodeTitle: "Enter the code",
      accountDeleteVerificationBody: "We sent a 6-digit code to your email.",
      accountDeleteNoVerificationBody:
        "Your account is ready to be deleted. Confirm below to continue.",
      accountDeleteVerificationCodeLabel: "Security code",
      accountDeleteResendCode: "Resend code",
      accountDeleteResendIn: `Resend code in ${values?.seconds ?? ""} s`,
      accountDeleteWarning: "This can't be undone.",
      accountRetainedAge: "Age",
      accountRetainedGender: "Gender",
      accountRetainedUniversity: "University",
      accountRetainedDegree: "Degree",
      accountRetainedGraduationYear: "Graduation year",
      accountRetainedOriginCity: "Origin city",
      accountRetainedPresenceTime: "Verified venue-presence time",
      accountEventDetails: "Event details",
      accountStaff: "Staff",
      accountStatistics: "Statistics",
      accountApp: "App",
      accountAccount: "Account",
      statisticsStaffOnly: "Statistics are available to staff accounts only.",
      accountFoodIntolerances: "Food intolerances",
      accountNetworkingProfile: "Edit networking profile",
      accountLegalTitle: "Legal",
      accountLanguage: "Language",
      accountName: "Name",
      accountNoneDeclared: "None declared",
      accountNotAccredited: "Not accredited",
      accountNotSet: "Not set",
      accountMyApplications: "My applications",
      accountPrivacyPolicy: "Privacy policy",
      accountRemovalLoadError: "Couldn't load the account-deletion options.",
      accountRemovalPinExpired: "This security code expired.",
      accountRemovalPinInvalid: "Enter the 6-digit security code.",
      accountRemovalPinRequestError: "We couldn't send a security code. Try again.",
      accountRemovalPinRequired: "Request a new security code.",
      accountRemovalPinStaticDescription: "Test verification code",
      accountRemovalPasswordDescription:
        "Enter your current password to confirm that you want to permanently delete your account.",
      currentPasswordIncorrect: "The current password is incorrect.",
      accountRemovalPasswordLabel: "Current password",
      currentPasswordRequired: "Enter your current password.",
      accountRemovalPending: "Your account deletion request was accepted.",
      accountRemovalPendingTitle: "Exit needed to finish account deletion",
      accountRemovalPendingExit:
        "Your account deletion request was accepted, but you must leave the HackUDC venue.",
      accountShirtSize: "Shirt size",
      termsAndConditions: "Terms and conditions",
      cancel: "Cancel",
      confirm: "Confirm",
      roleParticipant: "Participant",
      sessionTitle: "Session",
      signOut: "Sign out",
      signOutError: "Couldn't sign out.",
      signOutConfirmTitle: "Sign out",
      backToSignIn: "Back to sign in",
      storageTitle: "Storage",
      storageDataTitle: "App storage",
      ticketLabel: "Ticket",
      close: "Close",
    })[key] ?? key;
  return { useLocale: () => ({ language: "en", t: translate }) };
});
jest.mock("@/components/wallet-screen", () => {
  const ReactLib = require("react");
  const Native = require("react-native");
  return ({ contentTopInset }: { contentTopInset: number }) =>
    ReactLib.createElement(Native.Text, { testID: "wallet-screen" }, String(contentTopInset));
});
jest.mock("@/lib/me-context", () => ({ useMeContext: () => mockMeContext }));
jest.mock("@/lib/removal-progress", () => ({
  clearAccountRemovalProgress: jest.fn().mockResolvedValue(undefined),
  saveAccountRemovalProgress: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("@/lib/router-tabs-inset", () => ({
  useRouterTabBarBottomInset: () => 0,
  useRouterTabBarScrollBottomInset: () => 0,
}));
jest.mock("@/lib/self-service", () => ({
  ...jest.requireActual("@/lib/self-service"),
  fetchAccountRemovalEligibility: (...args: unknown[]) =>
    mockFetchAccountRemovalEligibility(...args),
  requestAccountRemovalPin: (...args: unknown[]) => mockRequestAccountRemovalPin(...args),
}));
jest.mock("@/lib/scanner-db", () => ({
  wipeAttendanceRoster: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("@/lib/storage-usage", () => ({ clearAccountData: jest.fn() }));
jest.mock("@/lib/use-android-top-inset", () => ({ useAndroidTopInset: () => 0 }));
jest.mock("@/theme/colors", () => ({
  colors: {
    accent: "#007aff",
    accentText: "#ffffff",
    background: "#f5f5f7",
    destructive: "#d70015",
    destructiveSurface: "#fff0f0",
    elevatedSurface: "#eeeeee",
    label: "#171717",
    onDestructiveSurface: "#d70015",
    secondaryLabel: "#5f6368",
    separator: "#d1d1d6",
    success: "#248a3d",
    tertiaryLabel: "#8e8e93",
    warning: "#c25d00",
  },
}));

import AccountScreen from "@/components/account-screen";
import DeleteAccountScreen from "@/components/delete-account-screen";
import { ApiError } from "@/lib/api";
import { forceLocalSignOut, signOut } from "@/lib/auth-client";
import { saveAccountRemovalProgress } from "@/lib/removal-progress";
import { SideRegionProvider } from "@/lib/side-region";
import { clearAccountData } from "@/lib/storage-usage";
import { SurfaceInsetsContext } from "@/lib/vertical-bar-edge";
import { renderMobile } from "./render";

async function layOutAccount(rowY = 900) {
  await act(async () => {
    fireEvent(screen.getByTestId("account-scroll"), "layout", {
      nativeEvent: { layout: { width: 390, height: 600 } },
    });
    fireEvent(screen.getByTestId("account-scroll-content"), "layout", {
      nativeEvent: { layout: { width: 390, height: 3000 } },
    });
    fireEvent(screen.getByTestId("account-notifications"), "layout", {
      nativeEvent: { layout: { y: rowY } },
    });
  });
}

function highlightTarget(rowY = 900) {
  const { paddingTop } = StyleSheet.flatten(
    screen.getByTestId("account-scroll-content").props.style,
  );
  return paddingTop + rowY - 200;
}

describe("account removal UI flow", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockMeContext.me.capabilities = [];
    mockSearchParams = {};
    mockApiFetch.mockResolvedValue({ intolerances: [] });
    mockFetchAccountRemovalEligibility.mockResolvedValue({
      action: "delete",
      reasonCode: "fresh_account",
      accessRevoked: true,
      operationalHistoryRetained: false,
      activeEventConsequences: false,
      requiresVenueExit: false,
      integrityWarning: false,
      securityPinRequired: true,
      reauthenticationRequired: false,
    });
    mockRequestAccountRemovalPin.mockResolvedValue({
      status: "sent",
      expiresAt: new Date(Date.now() + 10 * 60 * 1_000).toISOString(),
    });
  });

  it("keeps deletion to two screens and shows verification errors as a toast", async () => {
    const user = userEvent.setup();
    await renderMobile(<DeleteAccountScreen />);

    await waitFor(() => expect(mockFetchAccountRemovalEligibility).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Full deletion")).toBeTruthy();
    expect(screen.getByText(/You'll lose your account and everything in it/)).toBeTruthy();
    expect(screen.getByText(/This can't be undone\./)).toBeTruthy();
    expect(screen.getByText(/You confirm with a code we email you/)).toBeTruthy();
    expect(screen.queryByText("Your ticket and your badge.")).toBeNull();
    expect(screen.queryByText(/Step \d of \d/)).toBeNull();
    // A fresh account keeps nothing: no retained data, and no consequence that does not hold.
    expect(screen.queryByRole("button", { name: "See what data may be retained" })).toBeNull();
    expect(screen.queryByText("Your HackUDC participation ends at once.")).toBeNull();

    await user.press(screen.getByRole("button", { name: "Continue to delete account" }));
    await waitFor(() => expect(mockRequestAccountRemovalPin).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Enter the code")).toBeTruthy();
    expect(screen.getByText("We sent a 6-digit code to your email.")).toBeTruthy();
    expect(screen.getByLabelText("Security code")).toHaveProp("keyboardAppearance", "dark");
    expect(screen.getByRole("button", { name: /Resend code in/ })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();

    mockApiFetch.mockRejectedValueOnce(
      new ApiError("The verification code is incorrect.", 400, "removal_pin_invalid"),
    );
    await user.type(screen.getByLabelText("Security code"), "123456");
    await user.press(screen.getByRole("button", { name: "Delete my account permanently" }));
    expect(mockAlert).toHaveBeenCalledWith(
      "Delete your account?",
      "This can't be undone.",
      expect.any(Array),
    );

    await waitFor(() => expect(screen.getByText("Enter the 6-digit security code.")).toBeTruthy());
    expect(screen.getByLabelText("Security code")).toBeTruthy();

    await act(async () => {
      (mockFocusEffect.mock.calls[0]?.[0] as (() => void) | undefined)?.();
    });
    expect(screen.getByText("Full deletion")).toBeTruthy();
    await user.press(screen.getByRole("button", { name: "Continue to delete account" }));
    await waitFor(() => expect(mockRequestAccountRemovalPin).toHaveBeenCalledTimes(2));
  });

  async function confirmRemoval(action: "delete" | "anonymize", answer: () => Promise<unknown>) {
    const eligibility = await mockFetchAccountRemovalEligibility();
    mockFetchAccountRemovalEligibility.mockResolvedValue({ ...eligibility, action });
    mockApiFetch.mockImplementation((path: string) =>
      path === "/api/me" || path === "/api/me/anonymize"
        ? answer()
        : Promise.resolve({ intolerances: [] }),
    );
    const user = userEvent.setup();
    await renderMobile(<DeleteAccountScreen />);
    await user.press(await screen.findByRole("button", { name: /^Continue to/ }));
    await user.type(await screen.findByLabelText("Security code"), "123456");
    await user.press(screen.getByRole("button", { name: /permanently|anonymi[sz]e/i }));
  }
  const removalRequests = () =>
    mockApiFetch.mock.calls
      .filter(([, init]) => init?.method)
      .map(([path, init]) => [init.method, path, JSON.parse(init.body)]);

  it.each([
    ["delete", "DELETE", "/api/me", { securityPin: "123456" }],
    ["anonymize", "POST", "/api/me/anonymize", { confirm: true, securityPin: "123456" }],
  ] as const)("asks the server to %s, then clears this phone and signs out (H54)", async (action, method, path, body) => {
    await confirmRemoval(action, () => Promise.resolve({ status: "completed" }));

    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
    expect(removalRequests()).toEqual([[method, path, body]]);
    expect(clearAccountData).toHaveBeenCalledWith(1);
  });

  it("clears this phone when the server fails after it may have closed the account (H54)", async () => {
    await confirmRemoval("delete", () => Promise.reject(new ApiError("", 503)));

    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
    expect(clearAccountData).toHaveBeenCalledWith(1);
    expect(saveAccountRemovalProgress).toHaveBeenCalledWith({
      action: "delete",
      status: "processing",
    });
  });

  it("keeps the session and the data when the server refuses the removal (H54)", async () => {
    await confirmRemoval("delete", () => Promise.reject(new ApiError("", 409)));

    await waitFor(() => expect(removalRequests()).toHaveLength(1));
    await act(async () => undefined);
    expect(clearAccountData).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("states anonymization and only the consequences that hold for the account (H54)", async () => {
    mockFetchAccountRemovalEligibility.mockResolvedValue({
      action: "anonymize",
      reasonCode: "operational_history",
      accessRevoked: true,
      operationalHistoryRetained: true,
      activeEventConsequences: true,
      requiresVenueExit: true,
      integrityWarning: false,
      securityPinRequired: true,
      reauthenticationRequired: false,
    });
    const user = userEvent.setup();
    await renderMobile(<DeleteAccountScreen />);

    expect(await screen.findByText("Closure with anonymization")).toBeTruthy();
    expect(
      screen.getByText(/You'll lose your account, your ticket and your place at HackUDC/),
    ).toBeTruthy();
    expect(screen.getByText("Your ticket and your badge.")).toBeTruthy();
    expect(screen.getByText("Your HackUDC participation ends at once.")).toBeTruthy();
    expect(
      screen.getByText("No named participation or ECTS certificates afterwards."),
    ).toBeTruthy();
    expect(screen.getByText(/You're recorded as inside the HackUDC venue/)).toBeTruthy();
    expect(screen.queryByText("Staff will reconcile records.")).toBeNull();

    await user.press(screen.getByRole("button", { name: "See what data may be retained" }));
    expect(screen.getByText("Age")).toBeTruthy();
    expect(screen.getByText("Verified venue-presence time")).toBeTruthy();
  });

  it("asks for the password where the account must sign in again (H54)", async () => {
    mockFetchAccountRemovalEligibility.mockResolvedValue({
      action: "delete",
      reasonCode: "fresh_account",
      accessRevoked: true,
      operationalHistoryRetained: false,
      activeEventConsequences: false,
      requiresVenueExit: false,
      integrityWarning: true,
      securityPinRequired: false,
      reauthenticationRequired: true,
    });
    const user = userEvent.setup();
    await renderMobile(<DeleteAccountScreen />);

    expect(await screen.findByText("Staff will reconcile records.")).toBeTruthy();
    expect(screen.getByText(/You confirm with your password/)).toBeTruthy();
    await user.press(screen.getByRole("button", { name: "Continue to delete account" }));
    expect(await screen.findByLabelText("Current password")).toBeTruthy();
  });

  it("keeps secondary actions compact and refreshes when the photo opens", async () => {
    const user = userEvent.setup();
    await renderMobile(<AccountScreen />);

    expect(screen.getByText("App")).toBeTruthy();
    expect(screen.getByText("Account")).toBeTruthy();
    expect(screen.getByText("Legal")).toBeTruthy();
    expect(screen.getByText("Shirt size")).toBeTruthy();
    expect(screen.queryByText("Staff")).toBeNull();
    expect(screen.getByRole("button", { name: "Storage" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete account" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();

    await layOutAccount();
    await act(async () => {
      fireEvent(screen.getByTestId("account-avatar"), "accessibilityAction", {
        nativeEvent: { actionName: "enlarge" },
      });
    });
    await waitFor(() => expect(mockMeContext.refetch).toHaveBeenCalledTimes(1));

    // #934, #935: always available, whatever the event window.
    await user.press(screen.getByRole("button", { name: "Edit networking profile" }));
    expect(mockPush).toHaveBeenCalledWith("/networking-profile");

    await user.press(screen.getByRole("button", { name: "Storage" }));
    expect(mockPush).toHaveBeenCalledWith("/others/storage");
    await user.press(screen.getByRole("button", { name: "Legal" }));
    expect(mockPush).toHaveBeenCalledWith("/others/legal");
    await user.press(screen.getByRole("button", { name: "Delete account" }));
    expect(mockPush).toHaveBeenCalledWith("/others/delete-account");
  });

  it("draws the Ticket button over the page, outside its scrolling content (H28, H55)", async () => {
    await renderMobile(<AccountScreen />);
    const button = screen.getByTestId("account-wallet-button");
    expect(within(button).getByText("Ticket")).toBeTruthy();
    expect(
      within(screen.getByTestId("account-scroll")).queryByTestId("account-wallet-button"),
    ).toBeNull();
  });

  it("opens the wallet from the header button, over the whole screen (H28)", async () => {
    const user = userEvent.setup();
    await renderMobile(<AccountScreen />);

    expect(screen.queryByTestId("wallet-screen")).toBeNull();

    await user.press(screen.getByRole("button", { name: "Ticket" }));
    // Below the safe area, the 8 pt gap and the 44 pt close button.
    expect(screen.getByTestId("wallet-screen")).toHaveTextContent("99");
    const close = screen.getByRole("button", { name: "Close" });
    expect(close).toBe(screen.getByTestId("wallet-close"));
    // Where the trailing ticket button stood: 16 pt in from the right edge.
    expect(screen.getByTestId("wallet-close-frame")).toHaveStyle({
      left: Dimensions.get("window").width - 16 - 44,
    });
    expect(mockPush).not.toHaveBeenCalled();

    await user.press(close);
    await waitFor(() => expect(screen.queryByTestId("wallet-screen")).toBeNull());
    expect(screen.getByRole("button", { name: "Ticket" })).toBeTruthy();
  });

  it("puts the Wallet overlay close control where the open item sits in a left Duo side column", async () => {
    const user = userEvent.setup();
    await renderMobile(
      <SurfaceInsetsContext.Provider value={{ left: 84, right: 0 }}>
        <AccountScreen />
      </SurfaceInsetsContext.Provider>,
    );

    await user.press(screen.getByRole("button", { name: "Ticket" }));

    expect(screen.getByTestId("wallet-close-frame")).toHaveStyle({ left: 14 });
  });

  it("closes the wallet on Android system back before leaving Account (H28)", async () => {
    const user = userEvent.setup();
    await renderMobile(<AccountScreen />);

    await user.press(screen.getByRole("button", { name: "Ticket" }));
    await fireEvent(screen.getByTestId("wallet-reveal"), "requestClose");
    await waitFor(() => expect(screen.queryByTestId("wallet-screen")).toBeNull());
  });

  it("consumes the alerts highlight param once: scroll to Notifications, flash, clear", async () => {
    // The jest ScrollView has no native view behind it; observe its ref method.
    jest.useFakeTimers();
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => {});
    mockSearchParams = { highlight: "notifications", highlightAt: "1" };
    await renderMobile(<AccountScreen />);
    await layOutAccount();

    expect(mockSetParams).toHaveBeenCalledTimes(1);
    expect(mockSetParams).toHaveBeenCalledWith({
      highlight: undefined,
      highlightAt: undefined,
    });
    // Account jumps to the top first; no animated scroll before the transition settles.
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenLastCalledWith({ animated: false, y: 0 });
    await act(async () => {
      jest.advanceTimersByTime(300);
    });
    expect(scrollTo).toHaveBeenCalledTimes(1);
    await act(async () => {
      jest.advanceTimersByTime(200);
    });
    expect(scrollTo).toHaveBeenCalledTimes(2);
    expect(scrollTo).toHaveBeenLastCalledWith({ animated: true, y: highlightTarget() });
    expect(screen.getByTestId("account-notifications-highlight")).toBeTruthy();

    // Later layout passes before the router drops the param must not replay it.
    await layOutAccount(920);
    expect(mockSetParams).toHaveBeenCalledTimes(1);
    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    expect(scrollTo).toHaveBeenCalledTimes(2);
    scrollTo.mockRestore();
    jest.useRealTimers();
  });

  it("leaves Android's pull to the titles' own pose, never adding it twice (H55, #1997)", async () => {
    await renderMobile(<AccountScreen />);
    expect(
      StyleSheet.flatten(screen.getByTestId("account-scroll-titles").props.style),
    ).not.toHaveProperty("transform");
  });

  it("returns to the top on a tab re-press", async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => {});
    await renderMobile(<AccountScreen />);
    await layOutAccount();
    const { useScrollToTop } = require("expo-router");
    const topRef = (useScrollToTop as jest.Mock).mock.calls.at(-1)[0];
    topRef.current.scrollToTop();
    expect(scrollTo).toHaveBeenLastCalledWith({ animated: true, y: 0 });
    scrollTo.mockRestore();
  });

  it("replays the scroll from the top on every gear tap (new nonce)", async () => {
    jest.useFakeTimers();
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => {});
    mockSearchParams = { highlight: "notifications", highlightAt: "1" };
    const view = await renderMobile(<AccountScreen />);
    await layOutAccount();
    await act(async () => {
      jest.advanceTimersByTime(500);
    });
    expect(scrollTo).toHaveBeenCalledTimes(2);

    // The router cleared the params; a later tap arrives with a fresh nonce.
    const rerender = () =>
      view.rerender(
        <GestureHandlerRootView>
          <SafeAreaProvider initialMetrics={testMetrics}>
            <AccountScreen />
          </SafeAreaProvider>
        </GestureHandlerRootView>,
      );
    mockSearchParams = {};
    await act(async () => rerender());
    mockSearchParams = { highlight: "notifications", highlightAt: "2" };
    scrollTo.mockClear();
    await act(async () => rerender());
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenLastCalledWith({ animated: false, y: 0 });
    await act(async () => {
      jest.advanceTimersByTime(500);
    });
    expect(scrollTo).toHaveBeenCalledTimes(2);
    expect(scrollTo).toHaveBeenLastCalledWith({ animated: true, y: highlightTarget() });
    expect(mockSetParams).toHaveBeenCalledTimes(2);
    scrollTo.mockRestore();
    jest.useRealTimers();
  });

  it("leaves scroll position alone without a highlight param", async () => {
    await renderMobile(<AccountScreen />);
    await act(async () => {
      fireEvent(screen.getByTestId("account-notifications"), "layout", {
        nativeEvent: { layout: { y: 900 } },
      });
    });
    expect(mockSetParams).not.toHaveBeenCalled();
  });

  it("moves the page down when a narrow band wraps the name (H55)", async () => {
    await renderMobile(<AccountScreen />);
    await layOutAccount();
    const contentTop = () =>
      StyleSheet.flatten(screen.getByTestId("account-scroll-content").props.style).paddingTop;
    const oneLine = contentTop();
    const name = screen
      .getAllByText("Ada Lovelace", { includeHiddenElements: true })
      .find((text) => text.props.dynamicTypeRamp === "title1" && text.props.onLayout);
    if (!name) throw new Error("no page name");
    await act(async () => {
      fireEvent(name, "layout", { nativeEvent: { layout: { width: 200, height: 68 } } });
    });
    expect(contentTop()).toBe(oneLine + 34);
  });

  it("draws no title in the native bar beside a side column (H55)", async () => {
    mockLiquidGlass = true;
    try {
      await renderMobile(
        <SideRegionProvider value={{ edge: "right", size: 64 }}>
          <AccountScreen />
        </SideRegionProvider>,
      );
      await layOutAccount();
      expect(screen.queryAllByText("tabAccount", { includeHiddenElements: true })).toHaveLength(0);
    } finally {
      mockLiquidGlass = false;
    }
  });

  it("shows Statistics only with staff statistics access", async () => {
    const user = userEvent.setup();
    mockMeContext.me.capabilities = [CAPABILITIES.LOGISTICS_STATS];
    await renderMobile(<AccountScreen />);

    expect(screen.getByText("Staff")).toBeTruthy();
    await user.press(screen.getByRole("button", { name: "Statistics" }));
    expect(mockPush).toHaveBeenCalledWith("/others/statistics");
  });

  it("leaves Statistics out for someone who only manages stands", async () => {
    mockMeContext.me.capabilities = [CAPABILITIES.SPONSORS_MANAGE];
    await renderMobile(<AccountScreen />);

    expect(screen.getByText("Staff")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Statistics" })).toBeNull();
  });

  it("opens the user's applications on the website (H12)", async () => {
    const user = userEvent.setup();
    const open = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
    await renderMobile(<AccountScreen />);

    await user.press(screen.getByRole("link", { name: "My applications" }));

    expect(open).toHaveBeenCalledWith(expect.stringMatching(/\/my-applications$/));
    open.mockRestore();
  });

  it("offers a local route back to sign in when sign-out fails", async () => {
    const user = userEvent.setup();
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    (signOut as jest.Mock).mockRejectedValueOnce(new Error("offline"));
    await renderMobile(<AccountScreen />);

    await user.press(screen.getByRole("button", { name: "Sign out" }));
    const actions = alert.mock.calls[0]?.[2] as
      | Array<{ text: string; onPress?: () => void }>
      | undefined;
    actions?.find((action) => action.text === "Sign out")?.onPress?.();

    await waitFor(() => expect(screen.getByRole("link", { name: "Back to sign in" })).toBeTruthy());
    await user.press(screen.getByRole("link", { name: "Back to sign in" }));

    expect(forceLocalSignOut).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith("/(auth)/sign-in");
    alert.mockRestore();
  });
});
