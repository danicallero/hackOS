import { CAPABILITIES } from "@hackos/shared/capabilities";
import { Alert } from "react-native";
import { apiFetch } from "@/lib/api";
import type { StandSummary } from "@/lib/stands";

/**
 * #935: shared by the stands suites. Import it before the screen.
 *
 * The NFC read is mocked: a "tap" resolves with the UID after the (mocked)
 * claim write, as the real reader does; the screen links it afterwards. Reads
 * and claim writes are covered by lib/nfc-reader.test.ts and need a device.
 */
interface MockDevice {
  nfcStatus: "checking" | "supported" | "unsupported";
  tap: { uid: string; claimFailed: boolean } | "pending" | null;
  glass: boolean;
  capabilities: string[];
}
const initialDevice = (): MockDevice => ({
  nfcStatus: "supported",
  tap: { uid: "04A1B2C3D4E5F6", claimFailed: false },
  glass: false,
  capabilities: [CAPABILITIES.SPONSORS_MANAGE],
});
export const mockDevice = initialDevice();
export const mockReads: { claimBadge?: boolean; cancel?: jest.Mock }[] = [];
export const mockSetOptions = jest.fn();
export const mockPush = jest.fn();

jest.mock("@/lib/use-nfc-supported", () => ({
  useNfcSupportStatus: () => mockDevice.nfcStatus,
  useNfcSupported: () => mockDevice.nfcStatus === "supported",
}));
jest.mock("@/lib/nfc-reader", () => ({
  startNfcRead: (_message: string, options: { claimBadge?: boolean }) => {
    const { tap } = mockDevice;
    const cancel = jest.fn();
    mockReads.push({ ...options, cancel });
    return {
      cancel,
      claimFailed: () => typeof tap === "object" && tap?.claimFailed === true,
      // "pending": the Core NFC sheet is still waiting for a tag.
      result:
        tap === "pending"
          ? new Promise<string | null>(() => {})
          : Promise.resolve(tap?.uid ?? null),
    };
  },
}));
jest.mock("expo-router", () => ({
  useScrollToTop: () => {},
  useFocusEffect: (effect: () => void) => require("react").useEffect(effect, [effect]),
  useNavigation: () => ({ getState: () => undefined, setOptions: mockSetOptions }),
  useRoute: () => ({ key: "stands" }),
  useRouter: () => ({ push: mockPush, back: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => ({ id: "1", name: "Acme" }),
}));
jest.mock("expo-router/stack", () => ({
  __esModule: true,
  default: { Toolbar: Object.assign(() => null, { Button: () => null }) },
}));
jest.mock("@/components/glass-view", () => ({
  GlassView: ({ children }: { children: unknown }) => children,
  isRealLiquidGlassAvailable: () => mockDevice.glass,
}));
jest.mock("@/lib/me-context", () => ({
  useMeContext: () => ({ me: { capabilities: mockDevice.capabilities } }),
}));
jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    language: "en",
    t: (key: string, values?: Record<string, string>) =>
      values ? `${key}:${Object.values(values).join("/")}` : key,
  }),
}));
jest.mock("@/lib/api", () => ({
  apiFetch: jest.fn(),
  ApiError: class ApiError extends Error {
    status: number;
    code?: string;
    details?: unknown;
    constructor(message: string, status: number, code?: string, details?: unknown) {
      super(message);
      this.status = status;
      this.code = code;
      this.details = details;
    }
  },
}));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/lib/haptics", () => require("./haptics-mock").hapticsMock());
jest.mock("@/theme/colors", () => ({
  colors: new Proxy({}, { get: (_target, key) => (key === "__esModule" ? false : "black") }),
}));
jest.mock("@/lib/use-android-top-inset", () => ({ useAndroidTopInset: () => 0 }));
jest.mock("@/lib/router-tabs-inset", () => ({
  useRouterTabBarBottomInset: () => 0,
  useRouterTabBarScrollBottomInset: () => 0,
}));

export const fetchMock = apiFetch as jest.MockedFunction<typeof apiFetch>;

export function stand(overrides: Partial<StandSummary> = {}): StandSummary {
  return {
    enterpriseId: 1,
    name: "Acme",
    logoUrl: null,
    logoNegativeUrl: null,
    visibility: "visible",
    availableFrom: null,
    scannable: true,
    nfcCount: 0,
    qrCount: 1,
    latestQrTagId: 3,
    tags: [],
    ...overrides,
  };
}

/** Lists the given stands and sends every other request to `mutation`. */
export function serveStands(
  stands: () => StandSummary[],
  mutation: (path: string, init?: { method?: string }) => Promise<unknown>,
) {
  fetchMock.mockImplementation(((path: string, init?: { method?: string }) =>
    path === "/api/enterprises/stands"
      ? Promise.resolve({ stands: stands() })
      : mutation(path, init)) as typeof apiFetch);
}

beforeEach(() => {
  Object.assign(mockDevice, initialDevice());
  mockReads.length = 0;
  mockSetOptions.mockReset();
  mockPush.mockReset();
  fetchMock.mockReset();
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});
