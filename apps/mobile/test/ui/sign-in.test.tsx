import { UI_TEST_IDS } from "@hackos/shared/ui-test-ids";
import { fireEvent, screen, userEvent, waitFor, within } from "@testing-library/react-native";
import { Alert, TextInput } from "react-native";
import * as Reanimated from "react-native-reanimated";
import { setSignInEmailDraft } from "@/lib/sign-in-draft";

const mockSearchParams: { accessDenied?: string } = {};
const mockReplace = jest.fn();
const mockSetParams = jest.fn();
const mockRefetch = jest.fn();
const mockSetMode = jest.fn();

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockSearchParams,
  useRouter: () => ({ push: jest.fn(), replace: mockReplace, setParams: mockSetParams }),
}));
jest.mock("expo-application", () => ({ nativeApplicationVersion: "1.0.4" }));

jest.mock("@/lib/api", () => ({ apiFetch: jest.fn() }));
jest.mock("@/lib/me-context", () => ({
  useMeActions: () => ({ refetch: mockRefetch }),
}));
jest.mock("@/lib/auth-client", () => ({
  signIn: { email: jest.fn() },
  signOut: jest.fn(),
}));
jest.mock("@/lib/api-mode", () => ({
  useApiMode: () => ({ mode: "production", setMode: mockSetMode }),
}));
jest.mock("@/lib/env", () => ({
  EVENT_WEBSITE_DISPLAY: "event.example",
}));
jest.mock("@/theme/colors", () => ({
  colors: {
    accent: "#007aff",
    accentText: "#ffffff",
    background: "#f5f5f7",
    destructive: "#d70015",
    destructiveSurface: "#fff0f0",
    label: "#171717",
    interactiveText: "#0057b8",
    primaryAction: "#0057b8",
    primaryActionText: "#ffffff",
    secondaryLabel: "#5f6368",
    separator: "#d1d1d6",
    surface: "#ffffff",
    tertiaryLabel: "#7c7c80",
  },
}));
jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    t: (key: string) =>
      ({
        emailLabel: "Email",
        emailPlaceholder: "name@example.com",
        emailRequired: "Enter your email.",
        eventAccessNotice: "Event access",
        eventCompanionSubtitle: "Event companion",
        forgotPassword: "Forgot password?",
        hidePassword: "Hide password",
        mobileAccessDenied: "Mobile access denied",
        mobileAccessDeniedTitle: "No access to the event app",
        passwordLabel: "Password",
        passwordPlaceholder: "Password",
        passwordRequired: "Enter your password.",
        showPassword: "Show password",
        signInButton: "Sign in",
        couldNotSignIn: "Could not sign in",
        incorrectCredentials: "Incorrect email or password.",
        emailNotVerified: "Verify your email first.",
        accountBeingRemoved: "This account is being removed.",
        signInTitle: "Sign in",
        close: "Close",
        cancel: "Cancel",
        apiModeTitle: "API mode",
        apiModeDevelopmentBody: "Switch to development?",
        apiModeProductionBody: "Switch to production?",
        apiModeSwitch: "Switch",
      })[key] ?? key,
  }),
}));

import SignInScreen from "@/app/(auth)/sign-in";
import { apiFetch } from "@/lib/api";
import { signIn, signOut } from "@/lib/auth-client";
import { renderMobile } from "./render";

const mockApiFetch = apiFetch as jest.Mock;
const mockSignInEmail = signIn.email as jest.Mock;
const mockSignOut = signOut as jest.Mock;

describe("native sign-in UI contract", () => {
  beforeEach(() => {
    setSignInEmailDraft("");
    delete mockSearchParams.accessDenied;
    mockReplace.mockReset();
    mockSetParams.mockReset();
    mockApiFetch.mockReset().mockRejectedValue(new Error("offline"));
    mockRefetch.mockReset().mockResolvedValue({ hasEventAccess: false, accountState: "active" });
    mockSignInEmail.mockReset().mockResolvedValue({ error: null });
    mockSignOut.mockReset().mockResolvedValue({ error: null });
    mockSetMode.mockReset().mockResolvedValue(undefined);
  });

  it("wraps the legal links instead of cutting them at the largest text (#1948)", async () => {
    await renderMobile(<SignInScreen />);
    const row = screen.getByTestId("sign-in-legal");
    expect(row).toHaveStyle({ flexWrap: "wrap", justifyContent: "center" });
    expect(within(row).getAllByRole("link")).toHaveLength(2);
  });

  it("announces missing mobile access in a native modal", async () => {
    mockSearchParams.accessDenied = "1";
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});

    await renderMobile(<SignInScreen />);

    expect(mockSetParams).toHaveBeenCalledWith({ accessDenied: "" });
    expect(alert).toHaveBeenCalledWith("No access to the event app", "Mobile access denied", [
      { text: "Close" },
    ]);
    alert.mockRestore();
  });

  it("opens the app for a correct password (H4)", async () => {
    mockRefetch.mockResolvedValue({ hasEventAccess: true, accountState: "active" });
    const user = userEvent.setup();
    await renderMobile(<SignInScreen />);

    await user.type(screen.getByTestId(UI_TEST_IDS.auth.email), " person@example.com ");
    await user.type(screen.getByTestId(UI_TEST_IDS.auth.password), "secret");
    await user.press(screen.getByTestId(UI_TEST_IDS.auth.submit));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/"));
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockSignInEmail).toHaveBeenCalledWith({
      email: "person@example.com",
      password: "secret",
    });
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(screen.queryByTestId(UI_TEST_IDS.auth.error)).toBeNull();
  });

  it("signs out and routes an authenticated account without mobile access to the modal", async () => {
    mockApiFetch
      .mockResolvedValueOnce({ name: "HackUDC 2026" })
      .mockResolvedValueOnce({ eligible: false });
    const user = userEvent.setup();
    await renderMobile(<SignInScreen />);

    await user.type(screen.getByTestId(UI_TEST_IDS.auth.email), "person@example.com");
    await user.type(screen.getByTestId(UI_TEST_IDS.auth.password), "secret");
    await user.press(screen.getByTestId(UI_TEST_IDS.auth.submit));

    await waitFor(() => expect(mockSignOut).toHaveBeenCalledTimes(1));
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: "/(auth)/sign-in",
      params: { accessDenied: "1" },
    });
  });

  it("opens accepted helper preparation without granting event access (H61)", async () => {
    mockApiFetch
      .mockResolvedValueOnce({ name: "HackUDC 2026" })
      .mockResolvedValueOnce({ eligible: true });
    const user = userEvent.setup();
    await renderMobile(<SignInScreen />);
    await user.type(screen.getByTestId(UI_TEST_IDS.auth.email), "mentor@example.com");
    await user.type(screen.getByTestId(UI_TEST_IDS.auth.password), "secret");
    await user.press(screen.getByTestId(UI_TEST_IDS.auth.submit));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/helper-profile"));
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it("says an account is being removed (H54)", async () => {
    mockSignInEmail.mockResolvedValue({
      error: { status: 403, error: { details: { code: "account_removal_pending" } } },
    });
    const user = userEvent.setup();
    await renderMobile(<SignInScreen />);
    await user.type(screen.getByTestId(UI_TEST_IDS.auth.email), "person@example.com");
    await user.type(screen.getByTestId(UI_TEST_IDS.auth.password), "secret");
    await user.press(screen.getByTestId(UI_TEST_IDS.auth.submit));
    expect(await screen.findByText("This account is being removed.")).toBeTruthy();
  });

  it("keeps submit discoverable and reports missing credentials beside the fields", async () => {
    const user = userEvent.setup();
    await renderMobile(<SignInScreen />);

    const email = screen.getByTestId(UI_TEST_IDS.auth.email);
    const password = screen.getByTestId(UI_TEST_IDS.auth.password);
    const submit = screen.getByTestId(UI_TEST_IDS.auth.submit);

    expect(email).toBeTruthy();
    expect(password).toBeTruthy();
    expect(submit).toBeEnabled();

    await user.press(submit);

    expect(screen.getByText("Enter your email.")).toHaveProp("accessibilityRole", "alert");
    expect(screen.getByText("Enter your password.")).toHaveProp("accessibilityRole", "alert");
    expect(email).toHaveProp("aria-invalid", true);
    expect(email).toHaveProp("accessibilityLabel", "Email");
    expect(email).toHaveProp("accessibilityHint", "Enter your email.");
    expect(password).toHaveProp("aria-invalid", true);

    await user.type(email, "person@example.com");
    await user.type(password, "secret");

    expect(submit).toBeEnabled();
    expect(email).toHaveProp("aria-invalid", false);
    expect(password).toHaveProp("aria-invalid", false);
  });

  it("uses the native credential pairing and exposes an accessible password visibility action", async () => {
    const user = userEvent.setup();
    await renderMobile(<SignInScreen />);

    const email = screen.getByTestId(UI_TEST_IDS.auth.email);
    const password = screen.getByTestId(UI_TEST_IDS.auth.password);
    expect(email).toHaveProp("autoComplete", "username");
    expect(password).toHaveProp("autoComplete", "current-password");
    expect(password).toHaveProp("secureTextEntry", true);
    expect(email).toHaveProp("textContentType", "username");
    expect(password).toHaveProp("textContentType", "password");
    // Native fields own their text: a controlled value would let a re-render erase AutoFill.
    expect(email.props.value).toBeUndefined();
    expect(password.props.value).toBeUndefined();
    expect(email).toHaveProp("placeholder", "Email");

    await user.press(screen.getByRole("button", { name: "Show password" }));

    expect(screen.getByTestId(UI_TEST_IDS.auth.password)).toHaveProp("secureTextEntry", false);
    expect(screen.getByRole("button", { name: "Hide password" })).toBeTruthy();
  });

  it("restores the typed password after the reveal toggle flips secureTextEntry", async () => {
    const user = userEvent.setup();
    const setNativeProps = jest.spyOn(TextInput.prototype, "setNativeProps");
    await renderMobile(<SignInScreen />);

    await user.type(screen.getByTestId(UI_TEST_IDS.auth.password), "secret");
    await user.press(screen.getByRole("button", { name: "Show password" }));

    expect(setNativeProps).toHaveBeenLastCalledWith({ text: "secret" });
    setNativeProps.mockRestore();
  });

  it("submits text AutoFill reported only when the field ended editing", async () => {
    const user = userEvent.setup();
    await renderMobile(<SignInScreen />);

    await user.type(screen.getByTestId(UI_TEST_IDS.auth.email), "person@example.com");
    fireEvent(screen.getByTestId(UI_TEST_IDS.auth.password), "endEditing", {
      nativeEvent: { text: "autofilled" },
    });
    await user.press(screen.getByTestId(UI_TEST_IDS.auth.submit));

    await waitFor(() =>
      expect(mockSignInEmail).toHaveBeenCalledWith({
        email: "person@example.com",
        password: "autofilled",
      }),
    );
  });

  it("keeps a sign-in error accessible when the API rejects the request", async () => {
    mockSignInEmail.mockResolvedValue({ error: { status: 401 } });
    const user = userEvent.setup();
    await renderMobile(<SignInScreen />);

    await user.type(screen.getByTestId(UI_TEST_IDS.auth.email), "person@example.com");
    await user.type(screen.getByTestId(UI_TEST_IDS.auth.password), "secret");
    await user.press(screen.getByTestId(UI_TEST_IDS.auth.submit));

    await waitFor(() => expect(screen.getByTestId(UI_TEST_IDS.auth.error)).toBeTruthy());
    expect(screen.getByTestId(UI_TEST_IDS.auth.error)).toHaveProp("accessibilityRole", "alert");
  });

  it("shakes the card and reddens both symbols when the credentials are refused (H4)", async () => {
    mockSignInEmail.mockResolvedValue({ error: { status: 401 } });
    const shake = jest.spyOn(Reanimated, "withSequence");
    const user = userEvent.setup();
    await renderMobile(<SignInScreen />);

    const email = screen.getByTestId(UI_TEST_IDS.auth.email);
    const password = screen.getByTestId(UI_TEST_IDS.auth.password);
    await user.type(email, "person@example.com");
    await user.type(password, "secret");
    await user.press(screen.getByTestId(UI_TEST_IDS.auth.submit));

    await waitFor(() => expect(shake).toHaveBeenCalled());
    expect(email).toHaveProp("aria-invalid", true);
    expect(password).toHaveProp("aria-invalid", true);
    shake.mockRestore();
  });

  it("still rejects the card when a refusal is not a credential mismatch (H4)", async () => {
    mockSignInEmail.mockResolvedValue({ error: { status: 500 } });
    const shake = jest.spyOn(Reanimated, "withSequence");
    const user = userEvent.setup();
    await renderMobile(<SignInScreen />);

    await user.type(screen.getByTestId(UI_TEST_IDS.auth.email), "person@example.com");
    await user.type(screen.getByTestId(UI_TEST_IDS.auth.password), "secret");
    await user.press(screen.getByTestId(UI_TEST_IDS.auth.submit));

    await waitFor(() => expect(shake).toHaveBeenCalled());
    // A server failure is not the field's fault: only the toast reports it.
    expect(screen.getByTestId(UI_TEST_IDS.auth.email)).toHaveProp("aria-invalid", false);
    shake.mockRestore();
  });

  it.each([
    [{ status: 401 }, "Incorrect email or password."],
    [{ status: 403, code: "EMAIL_NOT_VERIFIED" }, "Verify your email first."],
    [{ status: 500 }, "Could not sign in"],
  ])("says what stopped the sign-in: %o (H4)", async (error, message) => {
    mockSignInEmail.mockResolvedValue({ error });
    const user = userEvent.setup();
    await renderMobile(<SignInScreen />);

    await user.type(screen.getByTestId(UI_TEST_IDS.auth.email), "person@example.com");
    await user.type(screen.getByTestId(UI_TEST_IDS.auth.password), "secret");
    await user.press(screen.getByTestId(UI_TEST_IDS.auth.submit));

    await waitFor(() => expect(screen.getByText(message)).toBeTruthy());
  });

  it("reveals the API mode switch before sign-in after seven version taps", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const user = userEvent.setup();
    await renderMobile(<SignInScreen />);

    const version = screen.getByLabelText("v1.0.4");
    for (let index = 0; index < 7; index += 1) await user.press(version);

    expect(alert).toHaveBeenCalledWith("API mode", "Switch to development?", [
      { text: "Cancel", style: "cancel" },
      expect.objectContaining({ text: "Switch" }),
    ]);
    alert.mockRestore();
  });

  it("keeps the typed email when the screen is remounted, but never the password", async () => {
    const user = userEvent.setup();
    await renderMobile(<SignInScreen />);
    await user.type(screen.getByTestId(UI_TEST_IDS.auth.email), "draft@example.com");
    await user.type(screen.getByTestId(UI_TEST_IDS.auth.password), "secret");
    screen.unmount();

    await renderMobile(<SignInScreen />);

    expect(screen.getByTestId(UI_TEST_IDS.auth.email)).toHaveProp(
      "defaultValue",
      "draft@example.com",
    );
    expect(screen.getByTestId(UI_TEST_IDS.auth.password).props.defaultValue).toBeUndefined();
  });
});
