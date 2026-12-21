import { act, fireEvent, screen } from "@testing-library/react-native";

jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#171717" }) }));
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => ({ id: "5" }),
  useNavigation: () => ({ setOptions: jest.fn() }),
}));
jest.mock("expo-router/stack", () => {
  const Toolbar = Object.assign(() => null, { Button: () => null });
  return { __esModule: true, default: { Screen: () => null, Toolbar } };
});
jest.mock("@/components/header-back-button", () => ({ EntryBackToolbar: () => null }));
jest.mock("@/components/glass-view", () => ({
  isRealLiquidGlassAvailable: () => false,
  GlassView: ({ children }: { children?: unknown }) => children ?? null,
}));
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ language: "en", t: (key: string) => key }) }));
jest.mock("@/lib/api", () => ({
  apiFetch: jest.fn(),
  getCurrentSessionCookie: () => "session=1",
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
}));

import { InviteTeammatesScreen } from "@/components/invite-teammates-screen";
import { ApiError, apiFetch } from "@/lib/api";
import { renderMobile } from "./render";

const mockApi = apiFetch as jest.Mock;

it("reports a failed member read and marks members after Retry (H19)", async () => {
  let membersFail = true;
  mockApi.mockImplementation((path: string) => {
    if (path === "/api/me/diary")
      return Promise.resolve({ items: [{ person: { userId: 7, displayName: "Ana" } }] });
    return membersFail
      ? Promise.reject(new ApiError("boom", 500))
      : Promise.resolve({ members: [{ userId: 7, status: "active" }] });
  });
  await renderMobile(<InviteTeammatesScreen />);
  expect(await screen.findByText("apiErrorServer")).toBeTruthy();
  expect(screen.getByText("Ana")).toBeTruthy();

  membersFail = false;
  await act(async () => {
    await fireEvent.press(screen.getByRole("button", { name: "retry" }));
  });
  expect(await screen.findByText("projectContactAlreadyMember")).toBeTruthy();
  expect(screen.queryByText("apiErrorServer")).toBeNull();
});
