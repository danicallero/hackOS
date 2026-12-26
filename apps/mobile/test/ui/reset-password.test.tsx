import { screen, userEvent, waitFor } from "@testing-library/react-native";

const mockReset = jest.fn();

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ token: "token-1" }),
  useRouter: () => ({ replace: jest.fn() }),
}));
jest.mock("@/lib/auth-client", () => ({
  authClient: { resetPassword: (...args: unknown[]) => mockReset(...args) },
}));
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#000000" }) }));
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

import ResetPasswordScreen from "@/app/(auth)/reset-password";
import { renderMobile } from "./render";

describe("reset password (H4)", () => {
  beforeEach(() => mockReset.mockReset().mockResolvedValue({ error: null }));

  it("leaves the text to the native fields and sends it once both match", async () => {
    const user = userEvent.setup();
    await renderMobile(<ResetPasswordScreen />);
    const password = screen.getByLabelText("newPassword");
    const confirm = screen.getByLabelText("confirmPassword");
    expect(password.props.value).toBeUndefined();

    await user.type(password, "long-enough");
    await user.type(confirm, "different-one");
    await user.press(screen.getByRole("button", { name: "updatePassword" }));
    await waitFor(() => expect(screen.getByText("passwordsDontMatch")).toBeTruthy());
    expect(mockReset).not.toHaveBeenCalled();

    await user.clear(confirm);
    await user.type(confirm, "long-enough");
    await user.press(screen.getByRole("button", { name: "updatePassword" }));
    await waitFor(() =>
      expect(mockReset).toHaveBeenCalledWith({ newPassword: "long-enough", token: "token-1" }),
    );
    expect(await screen.findByText("passwordUpdatedTitle")).toBeTruthy();
  });

  it.each([
    ["refuses the link", () => Promise.resolve({ error: { status: 400 } })],
    ["cannot be reached", () => Promise.reject(new Error("offline"))],
  ])("never says the password changed when the server %s", async (_case, answer) => {
    mockReset.mockImplementation(answer);
    const user = userEvent.setup();
    await renderMobile(<ResetPasswordScreen />);
    await user.type(screen.getByLabelText("newPassword"), "long-enough");
    await user.type(screen.getByLabelText("confirmPassword"), "long-enough");
    await user.press(screen.getByRole("button", { name: "updatePassword" }));

    expect(await screen.findByText("resetLinkInvalid")).toBeTruthy();
    expect(screen.queryByText("passwordUpdatedTitle")).toBeNull();
    expect(screen.getByLabelText("newPassword")).toBeTruthy();
  });
});
