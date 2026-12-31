import { CAPABILITIES } from "@hackos/shared/capabilities";
import { apiFetch } from "@/lib/api";

/** H12-H15: shared by the applications suites. Import it before the screen. */
export const mockSession = {
  capabilities: [] as string[],
  params: {} as Record<string, string>,
  /** The bar of the system, whose buttons a test can press. */
  glass: false,
};
export const mockPush = jest.fn();
export const mockRefetch = jest.fn(async () => {});
export const mockAlert = jest.fn();
export const mockShowError = jest.fn();

jest.mock("expo-router", () => ({
  useScrollToTop: () => {},
  useIsFocused: () => true,
  useFocusEffect: (effect: () => void) => require("react").useEffect(effect, [effect]),
  useNavigation: () => ({ getState: () => undefined, setOptions: jest.fn() }),
  useRoute: () => ({ key: "applications" }),
  useRouter: () => ({ push: mockPush, back: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => mockSession.params,
}));
jest.mock("expo-router/stack", () => require("./toolbar-mock").stackWithToolbar());
jest.mock("@/components/ambient-hero", () => ({
  ImageHero: () => null,
  useImageHeroForeground: () => "black",
}));
jest.mock("@/components/glass-view", () => ({
  GlassView: ({ children }: { children: unknown }) => children,
  isRealLiquidGlassAvailable: () => mockSession.glass,
}));
jest.mock("@/lib/me-context", () => ({
  useMeContext: () => ({
    me: { id: 1, capabilities: mockSession.capabilities },
    refetch: mockRefetch,
  }),
}));
jest.mock("@/lib/i18n", () => {
  const t = (key: string, values?: Record<string, string>) =>
    values ? `${key}:${Object.values(values).join("/")}` : key;
  return { useLocale: () => ({ language: "en", t }) };
});
jest.mock("@/lib/api", () => ({
  apiFetch: jest.fn(),
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
}));
jest.mock("@/lib/alert", () => ({ alert: (...args: unknown[]) => mockAlert(...args) }));
jest.mock("@/lib/error-toast", () => ({
  showError: (...args: unknown[]) => mockShowError(...args),
}));
jest.mock("@/lib/use-stream-refresh", () => ({ useStreamRefresh: () => () => false }));
jest.mock("@/lib/haptics", () => require("./haptics-mock").hapticsMock());
jest.mock("expo-crypto", () => ({ randomUUID: () => "visit" }));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/components/file-viewer", () => ({
  usePrivateFile: () => ({ open: mockOpenFile, pending: null, viewer: null }),
}));
jest.mock("@/components/person-avatar", () => ({
  PersonAvatar: () => null,
  loadingImageStyle: {},
  useApiImage: () => ({ loaded: false, props: null }),
}));
jest.mock("@/theme/colors", () => ({
  colors: new Proxy({}, { get: (_target, key) => (key === "__esModule" ? false : "black") }),
}));
jest.mock("@/lib/use-android-top-inset", () => ({ useAndroidTopInset: () => 0 }));
jest.mock("@/lib/router-tabs-inset", () => ({
  useRouterTabBarBottomInset: () => 0,
  useRouterTabBarScrollBottomInset: () => 0,
}));

export const mockOpenFile = jest.fn();
export const fetchMock = apiFetch as jest.MockedFunction<typeof apiFetch>;

export const REVIEWER = [CAPABILITIES.APPLICATIONS_REVIEW];
export const DECIDER = [CAPABILITIES.APPLICATIONS_REVIEW, CAPABILITIES.APPLICATIONS_DECIDE];

/** Answers each GET by the start of its path, and records everything sent. */
export function serve(reads: Record<string, unknown>) {
  const sent: { path: string; body: unknown }[] = [];
  fetchMock.mockImplementation((async (path: string, init?: { method?: string; body?: string }) => {
    if (init?.method) {
      sent.push({ path, body: init.body ? JSON.parse(init.body) : undefined });
      return {};
    }
    const key = Object.keys(reads)
      .sort((a, b) => b.length - a.length)
      .find((prefix) => path.startsWith(prefix));
    if (!key) throw new Error(`Unexpected request ${path}`);
    const answer = reads[key];
    if (answer instanceof Error) throw answer;
    return typeof answer === "function" ? answer(path) : answer;
  }) as typeof apiFetch);
  return sent;
}

const text = (value: string) => ({ en: value, es: value, gl: value });
export const TEMPLATE = [
  { key: "why", label: text("Why"), kind: "textarea", required: true },
  { key: "github", label: text("GitHub"), kind: "text", required: false },
  { key: "city", label: text("City"), kind: "city", required: true },
  { key: "adult", label: text("Adult"), kind: "checkbox", required: true },
  { key: "degree", label: text("Degree"), kind: "degree", required: true },
  { key: "cv", label: text("CV"), kind: "file", required: false, shareable_with_sponsors: true },
];
export const ANSWERS = {
  why: "To learn",
  city: { city: "Lugo", province: "Lugo", country: "Spain" },
  adult: true,
  degree: 3,
  cv: "uploads/1/9/cv/cv.pdf",
  cv__shared_with_sponsors: true,
};
export const DEGREES = { degrees: [{ id: 3, name: "Computer Science" }] };

/** Presses a button of the alert on screen. */
export async function answerAlert(label: string) {
  const buttons = mockAlert.mock.calls.at(-1)?.[2] as { text: string; onPress?: () => void }[];
  const button = buttons.find((candidate) => candidate.text === label);
  if (!button) throw new Error(`No button ${label}`);
  button.onPress?.();
}

beforeEach(() => {
  mockSession.capabilities = [];
  mockSession.params = {};
  mockSession.glass = false;
  jest.clearAllMocks();
});
