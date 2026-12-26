import { screen, userEvent } from "@testing-library/react-native";

const mockRequest = jest.fn();

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({}),
  useRouter: () => ({ canGoBack: () => true, back: jest.fn(), replace: jest.fn() }),
}));
jest.mock("@/lib/auth-client", () => ({
  authClient: { requestPasswordReset: (...args: unknown[]) => mockRequest(...args) },
}));
jest.mock("@/lib/password-reset", () => ({ passwordResetRedirect: () => "app://reset" }));
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#000000" }) }));
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

import ForgotPasswordScreen from "@/app/(auth)/forgot-password";
import { renderMobile } from "./render";

async function ask() {
  const user = userEvent.setup();
  await renderMobile(<ForgotPasswordScreen />);
  await user.type(screen.getByLabelText("emailLabel"), " person@example.com ");
  await user.press(screen.getByRole("button", { name: "sendResetLink" }));
}

describe("asking for a reset link (H4)", () => {
  it("sends the address and says to check the email", async () => {
    mockRequest.mockResolvedValue({ error: null });
    await ask();
    expect(await screen.findByText("checkEmail")).toBeTruthy();
    expect(mockRequest).toHaveBeenCalledWith({
      email: "person@example.com",
      redirectTo: "app://reset",
    });
  });

  it.each([
    ["answers with an error", () => Promise.resolve({ error: { status: 500 } })],
    ["cannot be reached", () => Promise.reject(new Error("offline"))],
  ])("never says the email was sent when the server %s", async (_case, answer) => {
    mockRequest.mockImplementation(answer);
    await ask();
    expect(await screen.findByText("couldNotSendResetEmail")).toBeTruthy();
    expect(screen.queryByText("checkEmail")).toBeNull();
  });
});
