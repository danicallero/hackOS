jest.mock("@/components/scanner-code-entry", () => ({
  ScannerCodeEntry: jest.requireActual("@/components/scanner-code-card").ScannerCodeCard,
}));

let mockNfcSupported = true;
jest.mock("@/lib/use-nfc-supported", () => ({ useNfcSupported: () => mockNfcSupported }));

import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { AccessibilityInfo, Alert, Dimensions } from "react-native";
import { DiaryScreen } from "@/components/diary-screen";
import { ApiError, apiFetch } from "@/lib/api";
import type { DiaryEntry, DiaryScanResult } from "@/lib/diary";
import { enqueuePendingScan, readPendingScans } from "@/lib/diary-pending";
import type { SponsorCollection } from "@/lib/diary-sponsors";
import { haptic } from "@/lib/haptics";
import {
  setNotificationPermissionGate,
  setNotificationQuestionSettled,
} from "@/lib/notification-permission-gate";
import { readingColumn } from "@/theme/layout-participant";
import { paintedSpan } from "./painted-span";
import { renderMobile } from "./render";

type MenuProps = {
  actions: { id: string; title: string }[];
  onPressAction: (event: { nativeEvent: { event: string } }) => void;
};
let mockMenus: MenuProps[] = [];
jest.mock("@/components/app-menu", () => ({
  ...jest.requireActual("@/components/app-menu"),
  MenuView: (props: MenuProps & { children: unknown }) => {
    mockMenus.push(props);
    return props.children;
  },
}));
const mockStore = new Map<string, unknown>();
jest.mock("@/lib/offline-cache", () => ({
  ...jest.requireActual("@/lib/offline-cache"),
  readCachedValue: async (key: string) => mockStore.get(key) ?? null,
  writeCachedValue: async (key: string, data: unknown) => void mockStore.set(key, { data }),
}));
let mockNfc: { visible: boolean; onValue: (uid: string) => void; onClose: () => void } | null =
  null;
jest.mock("@/components/nfc-reader", () => ({
  NfcReader: (props: { visible: boolean; onValue: (uid: string) => void; onClose: () => void }) => {
    mockNfc = props;
    return null;
  },
}));
let mockQrMounts = 0;
jest.mock("@/components/QrCamera", () => ({
  QrCamera: ({ onValue }: { onValue: (code: string) => void }) => {
    mockQrMounts += 1;
    const { Pressable, Text } = require("react-native");
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="qr fixture"
        onPress={() => onValue("STAND-QR")}
      >
        <Text>QR</Text>
      </Pressable>
    );
  },
}));
const mockPush = jest.fn();
const mockSetOptions = jest.fn();
// Stable, as the real navigation object is: the header effect depends on it.
const mockNavigation = { setOptions: (options: unknown) => mockSetOptions(options) };
let mockParams: { view?: string; collect?: string } = {};
let mockFocused = true;
const mockSeenFlags = new Map<string, string>();
jest.mock("expo-secure-store", () => ({
  getItemAsync: async (key: string) => mockSeenFlags.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void mockSeenFlags.set(key, value),
  deleteItemAsync: async (key: string) => void mockSeenFlags.delete(key),
}));
const mockSetParams = jest.fn();
jest.mock("expo-router", () => ({
  useScrollToTop: () => {},
  useIsFocused: () => mockFocused,
  useLocalSearchParams: () => mockParams,
  useNavigation: () => mockNavigation,
  useRouter: () => ({ push: mockPush, setParams: mockSetParams }),
  useFocusEffect: (effect: () => void) => require("react").useEffect(effect, [effect]),
  Link: require("./mock-link").makeLink((href: unknown) => mockPush(href)),
}));
jest.mock("expo-router/stack", () => require("./toolbar-mock").stackWithToolbar());
jest.mock("@/components/segmented-control", () => ({
  SEGMENTED_HEIGHT: 36,
  SegmentedControl: ({
    values,
    onChange,
  }: {
    values: string[];
    onChange: (index: number) => void;
  }) => {
    const { Pressable, Text } = require("react-native");
    return values.map((value, index) => (
      <Pressable
        key={value}
        accessibilityRole="tab"
        accessibilityLabel={value}
        onPress={() => onChange(index)}
      >
        <Text>{value}</Text>
      </Pressable>
    ));
  },
}));
// One stable `t`, as the real hook returns: the header effect depends on it.
const mockLocale = {
  language: "en",
  t: (key: string, values?: Record<string, string>) =>
    values ? `${key}:${Object.values(values).join("/")}` : key,
};
jest.mock("@/lib/i18n", () => ({ useLocale: () => mockLocale }));
jest.mock("@/lib/api", () => ({
  apiFetch: jest.fn(),
  getCurrentSessionCookie: () => "session=1",
  ApiError: class ApiError extends Error {
    status: number;
    code?: string;
    constructor(message: string, status: number, code?: string) {
      super(message);
      this.status = status;
      this.code = code;
    }
  },
}));
let mockGlass = false;
jest.mock("@/components/glass-view", () => ({
  GlassView: ({ children }: { children: unknown }) => children,
  isRealLiquidGlassAvailable: () => mockGlass,
}));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
let mockWalletProps: { initialPurpose?: string } | null = null;
jest.mock("@/components/wallet-screen", () => ({
  __esModule: true,
  default: (props: { initialPurpose?: string }) => {
    mockWalletProps = props;
    return null;
  },
}));
jest.mock("@/lib/haptics", () => require("./haptics-mock").hapticsMock());
jest.mock("@/lib/me-context", () => ({
  useMeContext: () => ({
    me: { id: 1, name: "Dani", surname: "C.", email: "d@x.test", image: null },
  }),
}));
let mockReduceMotion = false;
jest.mock("react-native-reanimated", () => ({
  ...require("react-native-reanimated/mock"),
  useReducedMotion: () => mockReduceMotion,
}));
jest.mock("@/theme/colors", () => ({
  colors: new Proxy({}, { get: (_target, key) => (key === "__esModule" ? false : "black") }),
}));
jest.mock("@/lib/use-android-top-inset", () => ({ useAndroidTopInset: () => 0 }));
jest.mock("@/lib/router-tabs-inset", () => ({
  useRouterTabBarBottomInset: () => 0,
  useRouterTabBarScrollBottomInset: () => 0,
}));

function person(id: number, name: string, overrides: Partial<DiaryEntry> = {}): DiaryEntry {
  return {
    id,
    kind: "person",
    starred: false,
    note: null,
    createdAt: "2026-10-10T10:00:00.000Z",
    updatedAt: "2026-10-10T10:00:00.000Z",
    person: {
      userId: 100 + id,
      displayName: name,
      photoUrl: null,
      headline: "Builds robots",
      locationNote: null,
      projects: [{ kind: "project", id: 1, name: "Rover" }],
      challenges: [{ id: 2, name: "Robotics" }],
    },
    sponsor: null,
    ...overrides,
  };
}

const sponsorEntry: DiaryEntry = {
  ...person(3, "unused"),
  kind: "sponsor",
  person: null,
  sponsor: {
    enterpriseId: 9,
    name: "Acme",
    logoUrl: null,
    logoNegativeUrl: null,
    description: "We make things",
    website: "https://acme.test/",
    challenges: [],
  },
};

function company(enterpriseId: number, name: string, entryId: number | null) {
  return {
    enterpriseId,
    name,
    logoUrl: null,
    logoNegativeUrl: null,
    description: `${name} description`,
    website: null,
    challenges: [{ id: 1, name: "Vision" }],
    entry:
      entryId === null
        ? null
        : { id: entryId, starred: false, note: null, createdAt: "2026-10-10T10:00:00.000Z" },
  };
}

let diary: DiaryEntry[];
let collection: SponsorCollection;
let scanResult: DiaryScanResult | Error;

beforeEach(() => {
  mockNfcSupported = true;
  mockGlass = false;
  mockParams = {};
  mockFocused = true;
  mockReduceMotion = false;
  jest.mocked(haptic).mockClear();
  mockPush.mockReset();
  mockSetOptions.mockReset();
  mockSetOptions.mockImplementation((options: NativeOptions) => mockOnOptions?.(options));
  mockMenus = [];
  mockStore.clear();
  mockNfc = null;
  mockQrMounts = 0;
  diary = [
    person(1, "Ana S.", { starred: true }),
    person(2, "Hidden", { person: null }),
    sponsorEntry,
  ];
  collection = {
    total: 2,
    collected: 1,
    items: [company(9, "Acme", 3), company(10, "Zeta", null)],
  };
  scanResult = person(4, "Bea R.");
  jest.mocked(apiFetch).mockReset();
  jest.mocked(apiFetch).mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === "/api/me/diary") return { items: diary };
    if (path === "/api/me/diary/sponsors") return collection;
    if (path === "/api/me/diary/scan") {
      if (scanResult instanceof Error) throw scanResult;
      return scanResult;
    }
    if (init?.method === "PATCH") {
      const id = Number(path.split("/").pop());
      const current = diary.find((entry) => entry.id === id) ?? diary[0];
      return { ...current, ...JSON.parse(String(init.body)) };
    }
    return undefined;
  });
});
afterEach(() => jest.restoreAllMocks());

function menuWith(actionId: string): MenuProps {
  const menu = [...mockMenus].reverse().find((m) => m.actions.some((a) => a.id === actionId));
  if (!menu) throw new Error(`menu with ${actionId} not rendered`);
  return menu;
}

function calls(path: string) {
  return jest.mocked(apiFetch).mock.calls.filter(([called]) => called === path);
}

type NativeOptions = {
  headerRight?: () => React.ReactElement;
  headerSearchBarOptions?: {
    placement?: string;
    onChangeText: (e: { nativeEvent: { text: string } }) => void;
    onBlur: () => void;
    onCancelButtonPress: () => void;
  };
};

function nativeOptions(): NativeOptions {
  return (mockSetOptions.mock.calls.at(-1)?.[0] ?? {}) as NativeOptions;
}

function nativeSearch() {
  return nativeOptions().headerSearchBarOptions;
}

let mockOnOptions: ((options: NativeOptions) => void) | null = null;

function WithNativeHeader() {
  const { useLayoutEffect, useState } = require("react");
  const [options, setOptions] = useState({} as NativeOptions);
  useLayoutEffect(() => {
    mockOnOptions = setOptions;
    setOptions(nativeOptions());
    return () => {
      mockOnOptions = null;
    };
  }, []);
  return (
    <>
      <DiaryScreen />
      {options.headerRight?.()}
    </>
  );
}

const favourites = () => screen.getByRole("button", { name: "diaryShowFavourites" });
const filterFavourites = async () => fireEvent.press(favourites());

describe("Wallet", () => {
  it("opens the badge wallet from the header, beside the help", async () => {
    await renderMobile(<DiaryScreen />);
    expect(await screen.findByText("Ana S.")).toBeTruthy();
    expect(screen.getByLabelText("diaryHowItWorks")).toBeTruthy();
    expect(screen.queryByTestId("wallet-reveal")).toBeNull();
    await fireEvent.press(screen.getByLabelText("tabWallet"));
    expect(screen.getByTestId("wallet-reveal")).toBeTruthy();
    // The card someone you meet scans comes first.
    expect(mockWalletProps?.initialPurpose).toBe("badge");
  });

  it("keeps the wallet button and Favorites on Companies, nothing to press with no company saved", async () => {
    collection = { total: 1, collected: 0, items: [company(10, "Zeta", null)] };
    await renderMobile(<DiaryScreen />);
    await screen.findByText("Ana S.");
    expect(favourites()).toBeEnabled();
    await fireEvent.press(screen.getByRole("tab", { name: "diaryCompaniesTab" }));
    expect(favourites()).toBeDisabled();
    expect(screen.getByLabelText("tabWallet")).toBeTruthy();
  });

  it.each([
    ["native bar", true],
    ["drawn header", false],
  ])("keeps the wallet and the help on both segments, in the %s", async (_name, glass) => {
    mockGlass = glass;
    const order = () =>
      screen
        .getAllByLabelText(/^(tabWallet|diaryHowItWorks)$/)
        .map((node) => node.props.accessibilityLabel);
    await renderMobile(<DiaryScreen />);
    await screen.findByText("Ana S.");
    expect(order()).toEqual(["tabWallet", "diaryHowItWorks"]);
    await fireEvent.press(screen.getByRole("tab", { name: "diaryCompaniesTab" }));
    expect(order()).toEqual(["tabWallet", "diaryHowItWorks"]);
  });
});

describe("People", () => {
  it("lists saved people only; stands live in Companies", async () => {
    await renderMobile(<DiaryScreen />);
    expect(await screen.findByText("Ana S.")).toBeTruthy();
    expect(screen.getByText("diaryUnavailablePerson")).toBeTruthy();
    expect(screen.queryByText("Hidden")).toBeNull();
    expect(screen.queryByText("Acme")).toBeNull();
    expect(screen.getByRole("button", { name: "diaryUnfavourite, Ana S." })).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /^diary(Un)?favourite, diaryUnavailablePerson/ }),
    ).toBeNull();
    expect(screen.getByLabelText("diaryEntryOptions, diaryUnavailablePerson")).toBeTruthy();
  });

  it("opens NFC with one tap and pins the newly saved person", async () => {
    await renderMobile(<DiaryScreen />);
    await screen.findByText("Ana S.");
    expect(mockNfc?.visible).toBe(false);
    await fireEvent.press(screen.getByRole("button", { name: "diaryScanNfc" }));
    expect(mockNfc?.visible).toBe(true);
    await act(async () => {
      mockNfc?.onValue("04A1B2C3D4E5F6");
      mockNfc?.onClose();
    });
    await fireEvent.press(await screen.findByTestId("connection-celebration"));
    await waitFor(() => expect(screen.getByText("diarySaved")).toBeTruthy());
    expect(screen.getByText("Bea R.")).toBeTruthy();
    const [, init] = calls("/api/me/diary/scan")[0] ?? [];
    expect(JSON.parse(String(init?.body))).toEqual({ code: "04A1B2C3D4E5F6" });
  });

  async function scanWithNfc() {
    await renderMobile(<DiaryScreen />);
    await screen.findByText("Ana S.");
    await fireEvent.press(screen.getByRole("button", { name: "diaryScanNfc" }));
    await act(async () => {
      mockNfc?.onValue("04A1B2C3D4E5F6");
      mockNfc?.onClose();
    });
  }

  it("collects a combined tag while showing only the person's celebration", async () => {
    scanResult = { ...person(4, "Bea R."), relatedEntries: [sponsorEntry] };
    await scanWithNfc();
    await screen.findByTestId("connection-celebration");
    await waitFor(() => expect(calls("/api/me/diary/sponsors")).toHaveLength(2));
    expect(screen.queryByLabelText("diaryCompaniesProgress:1/2")).toBeNull();
    await fireEvent.press(screen.getByTestId("connection-celebration"));
    await waitFor(() => expect(screen.queryByTestId("connection-celebration")).toBeNull());
    expect(mockPush).toHaveBeenCalledWith("/people/104");
    expect(haptic).toHaveBeenCalledWith("success");
    expect(screen.getByText("Bea R.")).toBeTruthy();
  });

  it("celebrates a new connection, announces it and skips on tap (#935)", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    await scanWithNfc();
    await screen.findByTestId("connection-celebration");
    expect(screen.getByTestId("connection-celebration-burst")).toBeTruthy();
    expect(announce).toHaveBeenCalledWith("diaryConnected:Bea R.");
    expect(haptic).toHaveBeenCalledWith("success");
    // Once it covers the screen, the person joins the list and their profile
    // opens underneath, so both are in place when it fades.
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/people/104"));
    expect(screen.getByTestId("connection-celebration")).toBeTruthy();
    expect(screen.getByText("Bea R.")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("connection-celebration"));
    await waitFor(() => expect(screen.queryByTestId("connection-celebration")).toBeNull());
    expect(screen.getByText("diarySaved")).toBeTruthy();
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it("dismisses the celebration by itself and opens the profile", async () => {
    await scanWithNfc();
    await screen.findByTestId("connection-celebration");
    await waitFor(() => expect(screen.queryByTestId("connection-celebration")).toBeNull(), {
      timeout: 4000,
    });
    expect(mockPush).toHaveBeenCalledWith("/people/104");
  });

  it("celebrates over the QR camera without closing it first", async () => {
    mockNfcSupported = false;
    await renderMobile(<DiaryScreen />);
    await screen.findByText("Ana S.");
    await fireEvent.press(screen.getByRole("button", { name: "personScanBadgeCode" }));
    await fireEvent.press(screen.getByRole("button", { name: "qr fixture" }));
    await screen.findByTestId("connection-celebration");
    // The camera is still mounted underneath; a second read is ignored.
    await fireEvent.press(screen.getByRole("button", { name: "qr fixture", hidden: true }));
    expect(calls("/api/me/diary/scan")).toHaveLength(1);
    await fireEvent.press(screen.getByTestId("connection-celebration"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "qr fixture" })).toBeNull());
    expect(mockPush).toHaveBeenCalledWith("/people/104");
  });

  it("uses a still crossfade under reduced motion", async () => {
    mockReduceMotion = true;
    await scanWithNfc();
    await screen.findByTestId("connection-celebration");
    expect(screen.queryByTestId("connection-celebration-burst")).toBeNull();
    expect(haptic).toHaveBeenCalledWith("success");
    expect(haptic).not.toHaveBeenCalledWith("medium");
  });

  it("does not celebrate a re-scan of someone already saved", async () => {
    scanResult = person(1, "Ana S.");
    await scanWithNfc();
    await waitFor(() => expect(calls("/api/me/diary/scan")).toHaveLength(1));
    await screen.findByText("diarySaved");
    expect(screen.queryByTestId("connection-celebration")).toBeNull();
  });

  it("keeps QR and manual entry in the secondary menu", async () => {
    await renderMobile(<DiaryScreen />);
    await screen.findByText("Ana S.");
    expect(mockQrMounts).toBe(0);
    await act(() => menuWith("manual").onPressAction({ nativeEvent: { event: "manual" } }));
    // The diary accepts badges and stand tags alike, so the entry is titled "Enter code".
    await fireEvent.changeText(screen.getByLabelText("personEnterBadgeCode"), "  STAND-CODE  ");
    await fireEvent.press(screen.getByRole("button", { name: "save" }));
    await waitFor(() => expect(calls("/api/me/diary/scan")).toHaveLength(1));
    expect(JSON.parse(String(calls("/api/me/diary/scan")[0]?.[1]?.body))).toEqual({
      code: "STAND-CODE",
    });
  });

  it("makes QR the primary action without NFC hardware", async () => {
    mockNfcSupported = false;
    await renderMobile(<DiaryScreen />);
    await screen.findByText("Ana S.");
    expect(screen.queryByRole("button", { name: "diaryScanNfc" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "personScanBadgeCode" }));
    expect(mockQrMounts).toBeGreaterThan(0);
    await fireEvent.press(screen.getByRole("button", { name: "qr fixture" }));
    await waitFor(() => expect(calls("/api/me/diary/scan")).toHaveLength(1));
  });

  it("explains a hidden profile without naming anyone and saves nothing", async () => {
    scanResult = new ApiError("x", 409, "profile_not_shared");
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await renderMobile(<DiaryScreen />);
    await screen.findByText("Ana S.");
    await fireEvent.press(screen.getByRole("button", { name: "diaryScanNfc" }));
    await act(async () => mockNfc?.onValue("04A1B2C3D4E5F6"));
    await waitFor(() => expect(alert).toHaveBeenCalledWith("tabDiary", "diaryScanNotShared"));
    expect(screen.queryByText("diarySaved")).toBeNull();
  });

  it("submits nothing when the NFC reader is cancelled", async () => {
    await renderMobile(<DiaryScreen />);
    await screen.findByText("Ana S.");
    await fireEvent.press(screen.getByRole("button", { name: "diaryScanNfc" }));
    await act(async () => mockNfc?.onClose());
    expect(mockNfc?.visible).toBe(false);
    expect(calls("/api/me/diary/scan")).toHaveLength(0);
  });

  it("un-favouriting keeps the person saved", async () => {
    diary = [
      person(1, "Ana S.", { starred: true, createdAt: "2026-02-28T10:00:00.000Z" }),
      person(5, "Carla M.", { createdAt: "2026-02-27T10:00:00.000Z" }),
    ];
    await renderMobile(<DiaryScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "diaryUnfavourite, Ana S." }));
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/api/me/diary/1",
        expect.objectContaining({ method: "PATCH", body: JSON.stringify({ starred: false }) }),
      ),
    );
    expect(await screen.findByRole("button", { name: "diaryFavourite, Ana S." })).toBeTruthy();
    expect(screen.getByText("Carla M.")).toBeTruthy();
  });

  it("removes only through the explicit menu action", async () => {
    diary = [person(1, "Ana S.", { starred: true })];
    jest.spyOn(Alert, "alert").mockImplementation((_title, _body, buttons) => {
      buttons?.find((button) => button.style === "destructive")?.onPress?.();
    });
    await renderMobile(<DiaryScreen />);
    await screen.findByText("Ana S.");
    const menu = menuWith("remove");
    expect(menu.actions.map((action) => action.title)).toEqual([
      "diaryNote",
      "diaryRemoveFromDiary",
    ]);
    await act(() => menu.onPressAction({ nativeEvent: { event: "remove" } }));
    await waitFor(() => expect(screen.queryByText("Ana S.")).toBeNull());
    expect(apiFetch).toHaveBeenCalledWith(
      "/api/me/diary/1",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("opens a saved person's profile from anywhere on the row", async () => {
    await renderMobile(<DiaryScreen />);
    await fireEvent.press(
      await screen.findByRole("button", { name: "Ana S., Builds robots, Rover" }),
    );
    expect(mockPush).toHaveBeenCalledWith("/people/101");
    expect(screen.queryByRole("button", { name: /^diaryUnavailablePerson/ })).toBeNull();
  });

  it("searches saved cards locally, ignoring accents and case", async () => {
    diary = [person(1, "José P."), person(2, "Bea R.", { note: "Met at the robotics stand" })];
    await renderMobile(<DiaryScreen />);
    await screen.findByText("José P.");
    // Android and earlier iOS: the header's search button opens the field.
    await fireEvent.press(screen.getByRole("button", { name: "scheduleSearch" }));
    await fireEvent.changeText(screen.getByLabelText("diarySearchPlaceholder"), "jose");
    expect(screen.getByText("José P.")).toBeTruthy();
    expect(screen.queryByText("Bea R.")).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("diarySearchPlaceholder"), "ROBOTICS STAND");
    expect(screen.getByText("Bea R.")).toBeTruthy();
    expect(screen.queryByText("José P.")).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("diarySearchPlaceholder"), "nobody");
    expect(screen.getByText("scannerNoResults")).toBeTruthy();
    expect(mockSetOptions).toHaveBeenCalledWith({ headerShown: false });
  });

  it("uses the native header search and Favorites on iOS 26", async () => {
    mockGlass = true;
    diary = [person(1, "José P.", { starred: true }), person(2, "Bea R.")];
    await renderMobile(<WithNativeHeader />);
    await screen.findByText("José P.");
    expect(mockSetOptions).toHaveBeenLastCalledWith(
      expect.objectContaining({
        headerLargeTitle: false,
        title: "tabDiary",
        headerTransparent: true,
        scrollEdgeEffects: { top: "soft" },
      }),
    );
    expect(screen.getByRole("header", { name: "tabDiary" })).toBeTruthy();
    expect(screen.queryByLabelText("diarySearchPlaceholder")).toBeNull();
    expect(nativeSearch()).toEqual(
      expect.objectContaining({ placement: "integratedButton", allowToolbarIntegration: false }),
    );
    await act(async () => nativeSearch()?.onChangeText({ nativeEvent: { text: "bea" } }));
    expect(screen.getByText("Bea R.")).toBeTruthy();
    expect(screen.queryByText("José P.")).toBeNull();
    await act(async () => nativeSearch()?.onCancelButtonPress());
    expect(nativeSearch()).toEqual(expect.objectContaining({ placement: "integratedButton" }));
    expect(screen.getByText("José P.")).toBeTruthy();
    await filterFavourites();
    expect(screen.getByText("José P.")).toBeTruthy();
    expect(screen.queryByText("Bea R.")).toBeNull();
    expect(screen.getByRole("button", { name: "diaryScanNfc" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("tab", { name: "diaryCompaniesTab" }));
    expect(nativeSearch()).toEqual(expect.objectContaining({ placement: "integratedButton" }));
  });

  it("filters to favourites with one press, and back with another", async () => {
    diary = [person(1, "Ana S.", { starred: true }), person(2, "Bea R.")];
    await renderMobile(<DiaryScreen />);
    await screen.findByText("Bea R.");
    expect(favourites()).not.toBeSelected();
    await filterFavourites();
    expect(favourites()).toBeSelected();
    expect(screen.getByText("Ana S.")).toBeTruthy();
    expect(screen.queryByText("Bea R.")).toBeNull();
    await filterFavourites();
    expect(favourites()).not.toBeSelected();
    expect(screen.getByText("Bea R.")).toBeTruthy();
  });

  it.each([
    "diaryPeopleTab",
    "diaryCompaniesTab",
  ])("says there are no favourites and shows everyone again, in %s", async (tab) => {
    diary = [person(2, "Bea R.")];
    await renderMobile(<DiaryScreen />);
    await screen.findByText("Bea R.");
    await fireEvent.press(screen.getByRole("tab", { name: tab }));
    const saved = tab === "diaryPeopleTab" ? "Bea R." : "Acme";
    await screen.findByText(saved);
    await filterFavourites();
    expect(screen.getByText("diaryNoFavourites")).toBeTruthy();
    expect(screen.queryByText(saved)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "scheduleFilterClear" }));
    expect(screen.queryByText("diaryNoFavourites")).toBeNull();
    expect(screen.getByText(saved)).toBeTruthy();
    expect(favourites()).not.toBeSelected();
  });

  it("offers only People | Companies, with no directory to browse", async () => {
    await renderMobile(<DiaryScreen />);
    await screen.findByText("Ana S.");
    expect(screen.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel)).toEqual([
      "diaryPeopleTab",
      "diaryCompaniesTab",
    ]);
    expect(
      jest.mocked(apiFetch).mock.calls.some(([path]) => String(path).startsWith("/api/directory")),
    ).toBe(false);
  });

  it.each([
    ["someone saved", [person(1, "Ana S.")], "Ana S."],
    ["nobody saved", [], "diaryEmptyTitle"],
  ])("has the same bar before and after the contacts load, with %s", async (_case, saved, shown) => {
    mockGlass = true;
    diary = saved;
    const bar = () => ({
      buttons: screen
        .getAllByLabelText(/^(tabWallet|diaryHowItWorks)$/)
        .map((node) => node.props.accessibilityLabel),
      search: nativeSearch()?.placement,
    });
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const answer = jest.mocked(apiFetch).getMockImplementation();
    jest.mocked(apiFetch).mockImplementation(async (...args) => {
      await held;
      return answer?.(...args);
    });
    await renderMobile(<WithNativeHeader />);
    expect(screen.queryByText(shown)).toBeNull();
    const loading = bar();
    await act(async () => release());
    await screen.findByText(shown);
    expect(bar()).toEqual(loading);
    expect(loading).toEqual({
      buttons: ["tabWallet", "diaryHowItWorks"],
      search: "integratedButton",
    });
  });
});

describe("Badges scanned offline", () => {
  it("says which ones the server refused, by the time of the scan and with the reason", async () => {
    await enqueuePendingScan(1, "hidden");
    scanResult = new ApiError("x", 409, "profile_not_shared");
    jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await renderMobile(<DiaryScreen />);
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    const [title, body] = jest.mocked(Alert.alert).mock.calls[0];
    expect(title).toBe("diaryPendingRefused");
    expect(body).toMatch(/^\d{1,2}:\d{2}.*: diaryScanNotShared$/);
    expect(await readPendingScans(1)).toEqual([]);
  });
});

describe("Companies", () => {
  it("searches the album by name or note and filters it to favourites", async () => {
    mockGlass = true;
    const starred = company(9, "Acmé", 3);
    if (starred.entry) Object.assign(starred.entry, { starred: true, note: "Robots" });
    collection = { total: 2, collected: 1, items: [starred, company(10, "Zeta", null)] };
    await renderMobile(<WithNativeHeader />);
    await fireEvent.press(await screen.findByRole("tab", { name: "diaryCompaniesTab" }));
    expect(await screen.findByText("Zeta")).toBeTruthy();
    await act(async () => nativeSearch()?.onChangeText({ nativeEvent: { text: "acme" } }));
    expect(screen.getByText("Acmé")).toBeTruthy();
    expect(screen.queryByText("Zeta")).toBeNull();
    await act(async () => nativeSearch()?.onChangeText({ nativeEvent: { text: "robots" } }));
    expect(screen.getByText("Acmé")).toBeTruthy();
    expect(screen.queryByText("Zeta")).toBeNull();
    await act(async () => nativeSearch()?.onChangeText({ nativeEvent: { text: "nobody" } }));
    expect(screen.getByText("scannerNoResults")).toBeTruthy();
    await act(async () => nativeSearch()?.onCancelButtonPress());
    await filterFavourites();
    expect(screen.getByText("Acmé")).toBeTruthy();
    expect(screen.queryByText("Zeta")).toBeNull();
  });

  it("collects a company-tag link once, on the Companies album (#935)", async () => {
    scanResult = sponsorEntry;
    mockParams = { view: "companies", collect: "04A1B2C3D4E5F6" };
    await renderMobile(<DiaryScreen />);
    await waitFor(() => expect(calls("/api/me/diary/scan")).toHaveLength(1));
    expect(JSON.parse(String(calls("/api/me/diary/scan")[0]?.[1]?.body))).toEqual({
      code: "04A1B2C3D4E5F6",
    });
    // The link is consumed so returning to the Diary does not collect again.
    expect(mockSetParams).toHaveBeenCalledWith({ collect: undefined });
    await screen.findByTestId("company-celebration");
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith(`/companies/${sponsorEntry.sponsor?.enterpriseId}`),
    );
    await fireEvent.press(screen.getByTestId("company-celebration"));
    await waitFor(() => expect(screen.queryByTestId("company-celebration")).toBeNull());
    expect(await screen.findByText("Acme")).toBeTruthy();
    expect(calls("/api/me/diary/scan")).toHaveLength(1);
  });

  it("shows the album with progress, collected badges and locked ones", async () => {
    mockParams = { view: "companies" };
    await renderMobile(<DiaryScreen />);
    expect(await screen.findByLabelText("diaryCompaniesProgress:1/2")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Acme" })).toBeTruthy();
    expect(screen.getByLabelText("diaryCompanyLocked:Zeta")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Zeta" })).toBeNull();
  });

  it("keeps the API's priority order and shows only logo and name for locked companies", async () => {
    collection = {
      total: 3,
      collected: 1,
      items: [company(11, "Zeta", null), company(9, "Acme", 3), company(12, "Beta", null)],
    };
    mockParams = { view: "companies" };
    await renderMobile(<DiaryScreen />);
    await screen.findByLabelText("diaryCompaniesProgress:1/3");
    const names = screen
      .getAllByText(/^(Acme|Beta|Zeta)$/)
      .map((node) => String(node.props.children));
    expect(names).toEqual(["Zeta", "Acme", "Beta"]);
    expect(screen.queryByText("Zeta description")).toBeNull();
    expect(screen.queryByText("Vision")).toBeNull();
    expect(screen.queryByRole("button", { name: "Beta" })).toBeNull();
  });

  it("opens the company page from a collected badge", async () => {
    mockParams = { view: "companies" };
    await renderMobile(<DiaryScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "Acme" }));
    expect(mockPush).toHaveBeenCalledWith("/companies/9");
  });

  it("switches to Companies and reloads the album after a stand scan", async () => {
    scanResult = sponsorEntry;
    await renderMobile(<DiaryScreen />);
    await screen.findByText("Ana S.");
    await fireEvent.press(screen.getByRole("button", { name: "diaryScanNfc" }));
    collection = {
      ...collection,
      collected: 2,
      items: [company(9, "Acme", 3), company(10, "Zeta", 7)],
    };
    await act(async () => {
      mockNfc?.onValue("04A1B2C3D4E5F6");
      mockNfc?.onClose();
    });
    expect(await screen.findByLabelText("diaryCompaniesProgress:2/2")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Zeta" })).toBeTruthy();
    expect(screen.queryByTestId("connection-celebration")).toBeNull();
  });
});
jest.mock("@/components/scanner-action-button", () =>
  jest.requireActual("@/components/scanner-action-button.tsx"),
);

describe("First-visit tutorial (#935)", () => {
  const FIRST_STEP = "diaryTourScanTitle";
  beforeEach(() => {
    mockSeenFlags.clear();
    setNotificationPermissionGate("free");
    setNotificationQuestionSettled(true);
  });
  afterEach(() => {
    setNotificationPermissionGate("unknown");
    setNotificationQuestionSettled(false);
  });

  it("opens on the first visit, and the help of the bar reopens it after a skip", async () => {
    await renderMobile(<DiaryScreen />);
    expect(await screen.findByText(FIRST_STEP)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "skip" }));
    expect(screen.queryByText(FIRST_STEP)).toBeNull();
    expect(mockSeenFlags.size).toBe(1);

    expect(menuWith("manual").actions.map(({ id }) => id)).toEqual(["qr", "manual"]);
    await fireEvent.press(screen.getByRole("button", { name: "diaryHowItWorks" }));
    expect(screen.getByText(FIRST_STEP)).toBeTruthy();
  });

  it("leaves a visit that began with a tag link alone, and opens on the next one", async () => {
    mockParams = { view: "companies", collect: "UNKNOWN" };
    scanResult = new ApiError("unknown", 404, "diary_code_unknown");
    jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const view = await renderMobile(<DiaryScreen />);
    await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
    await act(async () => new Promise((resolve) => setTimeout(resolve, 900)));
    expect(screen.queryByText(FIRST_STEP)).toBeNull();

    mockParams = {};
    await view.unmount();
    await renderMobile(<DiaryScreen />);
    expect(await screen.findByText(FIRST_STEP)).toBeTruthy();
  });

  it("does not open over a scan the person has already started", async () => {
    await renderMobile(<DiaryScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "diaryScanNfc" }));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 900)));
    expect(mockNfc?.visible).toBe(true);
    expect(screen.queryByText(FIRST_STEP)).toBeNull();
  });

  it("stays away while another screen covers the tab", async () => {
    mockFocused = false;
    await renderMobile(<DiaryScreen />);
    await act(async () => new Promise((resolve) => setTimeout(resolve, 900)));
    expect(screen.queryByText(FIRST_STEP)).toBeNull();
  });
});

describe("Empty contacts (#935)", () => {
  it("says who and what will appear on each side", async () => {
    diary = [];
    collection = { total: 0, collected: 0, items: [] };
    await renderMobile(<DiaryScreen />);
    expect(await screen.findByText("diaryEmptyDescription")).toBeTruthy();
    await fireEvent.press(screen.getByRole("tab", { name: "diaryCompaniesTab" }));
    expect(await screen.findByText("diaryCompaniesEmptyDescription")).toBeTruthy();
  });
});

describe("Page title (H55)", () => {
  const before = Dimensions.get("window");
  const resize = (window: typeof before) =>
    act(async () => Dimensions.set({ window, screen: window }));
  afterEach(() => resize(before));

  it.each([
    [390, 844],
    [820, 1180],
    [1180, 820],
  ])("stands on the line of the content under it at %i by %i", async (width, height) => {
    await resize({ ...before, width, height });
    await renderMobile(<DiaryScreen />);
    const line = paintedSpan("page-title", width).left;
    expect(line).toBe(readingColumn(width).lead);
    expect(paintedSpan("diary-scan", width).left).toBe(line);
  });
});
