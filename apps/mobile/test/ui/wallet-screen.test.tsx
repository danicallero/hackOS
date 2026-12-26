import { act, fireEvent, screen } from "@testing-library/react-native";

const mockApiFetch = jest.fn();
const mockReadCachedValue = jest.fn();
const mockOnStage = jest.fn();

jest.mock("react-native-gesture-handler", () => {
  const actual = jest.requireActual("react-native-gesture-handler");
  const gesture: object = new Proxy({}, { get: () => () => gesture });
  return {
    ...actual,
    Gesture: { Native: () => gesture, Pan: () => gesture },
    GestureDetector: ({ children }: { children: unknown }) => children,
  };
});
jest.mock("@premieroctet/react-native-wallet", () => ({
  ButtonStyle: {},
  ButtonType: {},
  RNWalletView: () => {
    const ReactLib = require("react");
    const Native = require("react-native");
    return ReactLib.createElement(Native.View, { testID: "phone-language-wallet-button" });
  },
}));
jest.mock("expo-device", () => ({ deviceType: 1, DeviceType: { PHONE: 1 } }));
jest.mock("expo-file-system", () => ({ File: jest.fn(), Paths: {} }));
jest.mock("expo-sharing", () => ({}));
jest.mock("@/components/reveal-qr", () => {
  const ReactLib = require("react");
  const Native = require("react-native");
  return {
    RevealQr: ({ value }: { value: string }) =>
      ReactLib.createElement(Native.Text, { testID: "wallet-qr" }, value),
  };
});
jest.mock("@/components/native-ui", () => {
  const ReactLib = require("react");
  const Native = require("react-native");
  const Text = ({ children }: { children?: unknown }) =>
    ReactLib.createElement(Native.Text, null, children);
  return {
    ActionButton: ({ label }: { label: string }) => Text({ children: label }),
  };
});
jest.mock("@/components/RequestFeedback", () => {
  const ReactLib = require("react");
  const Native = require("react-native");
  return {
    RequestFeedback: ({ loading }: { loading?: boolean }) =>
      loading ? ReactLib.createElement(Native.Text, null, "loading") : null,
  };
});
jest.mock("@/components/segmented-control", () => ({ SegmentedControl: () => null }));
jest.mock("@/components/stale-data-banner", () => ({ StaleDataBanner: () => null }));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/lib/api", () => ({ apiFetch: (...args: unknown[]) => mockApiFetch(...args) }));
jest.mock("@/lib/auth-client", () => ({ authClient: { getCookie: () => null } }));
jest.mock("@/lib/env", () => ({ API_URL: "https://api.test" }));
jest.mock("@/lib/haptics", () => require("./haptics-mock").hapticsMock());
jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({ language: "en", t: (key: string) => key }),
}));
jest.mock("@/lib/me-context", () => ({
  useMeContext: () => ({ me: { id: 7 }, refetch: jest.fn() }),
}));
jest.mock("@/lib/offline-cache", () => ({
  readCachedValue: (...args: unknown[]) => mockReadCachedValue(...args),
  writeCachedValue: jest.fn(() => Promise.resolve()),
}));
jest.mock("@/lib/server-events", () => ({
  isServerEventConnected: () => true,
  subscribeToServerEvent: () => () => undefined,
}));
jest.mock("@/lib/use-retry-on-reconnect", () => ({ useRetryOnReconnect: jest.fn() }));
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#000000" }) }));
jest.mock("@/lib/wallet-platform", () => ({
  ANDROID_PKPASS_MIME_TYPES: [],
  PKPASS_MIME_TYPE: "application/vnd.apple.pkpass",
  resolveAppleWalletPass: jest.fn(),
  supportsAppleWalletButton: () => false,
  supportsAppleWalletFileHandoff: () => false,
}));

import { Linking, Platform } from "react-native";
import WalletScreen from "@/components/wallet-screen";
import { renderMobile } from "./render";

const cachedTicket = {
  userId: 7,
  ticketToken: "cached-ticket-token",
  badgeId: null,
  applePassTypeIdentifier: "pass.test",
  applePassSerialNumbers: { ticket: null, badge: null },
};

describe("WalletScreen offline ticket (H28)", () => {
  beforeEach(() => {
    mockApiFetch.mockReset();
    mockReadCachedValue.mockReset();
    mockOnStage.mockReset();
  });

  it("shows the cached QR while the server has not answered", async () => {
    // A down or hanging server: the request never settles.
    mockApiFetch.mockReturnValue(new Promise(() => undefined));
    mockReadCachedValue.mockResolvedValue({
      data: cachedTicket,
      updatedAt: "2026-10-10T10:00:00.000Z",
    });

    await renderMobile(<WalletScreen onStage={mockOnStage} />);
    await act(async () => undefined);

    expect(mockReadCachedValue).toHaveBeenCalledWith("user:7:wallet");
    expect(screen.getByTestId("wallet-qr")).toHaveTextContent("cached-ticket-token");
    expect(screen.queryByText("loading")).toBeNull();
  });

  it.each([
    ["ticket", "cached-ticket-token"],
    ["badge", "BADGE-7"],
  ] as const)("shows the code of the %s, never the other one", async (purpose, code) => {
    mockApiFetch.mockResolvedValue({ ...cachedTicket, badgeId: "BADGE-7" });
    mockReadCachedValue.mockResolvedValue(null);
    await renderMobile(<WalletScreen onStage={mockOnStage} initialPurpose={purpose} />);
    expect((await screen.findByTestId("wallet-qr")).props.children).toBe(code);
  });

  it("shows loading when nothing is cached yet", async () => {
    mockApiFetch.mockReturnValue(new Promise(() => undefined));
    mockReadCachedValue.mockResolvedValue(null);

    await renderMobile(<WalletScreen onStage={mockOnStage} />);
    await act(async () => undefined);

    expect(screen.getByText("loading")).toBeTruthy();
    expect(screen.queryByTestId("wallet-qr")).toBeNull();
  });

  it("keeps the dark stage while a spot still waits for an answer by email or web (H15)", async () => {
    mockApiFetch.mockResolvedValue({
      ...cachedTicket,
      acceptedSpots: [
        { responseId: 3, applicationName: "Mentors", grantedRoleName: "Mentor", expiresAt: null },
      ],
    });
    mockReadCachedValue.mockResolvedValue(null);

    await renderMobile(<WalletScreen onStage={mockOnStage} />);

    expect(await screen.findByTestId("wallet-qr")).toHaveTextContent("cached-ticket-token");
    expect(mockOnStage).toHaveBeenLastCalledWith(true);
    expect(screen.queryByText("Mentors")).toBeNull();
  });
});

describe("WalletScreen on Android (H28, #2003)", () => {
  const platform = Platform.OS;
  beforeEach(() => {
    Platform.OS = "android";
    mockReadCachedValue.mockResolvedValue(null);
  });
  afterEach(() => {
    Platform.OS = platform;
    jest.restoreAllMocks();
  });

  it.each([
    "ticket",
    "badge",
  ] as const)("saves the %s with the button in hackOS's language", async (purpose) => {
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
    mockApiFetch.mockImplementation((path: string) =>
      Promise.resolve(
        path === "/api/me/ticket"
          ? { ...cachedTicket, badgeId: "BADGE-7" }
          : { saveUrl: `https://pay.test${path}` },
      ),
    );
    await renderMobile(<WalletScreen onStage={mockOnStage} initialPurpose={purpose} />);

    const button = await screen.findByRole("button", { name: "addToGoogleWallet" });
    expect(screen.queryByTestId("phone-language-wallet-button")).toBeNull();
    await fireEvent.press(button);
    await act(async () => undefined);

    expect(openURL).toHaveBeenCalledWith(`https://pay.test/api/me/wallet/google/${purpose}`);
  });
});
