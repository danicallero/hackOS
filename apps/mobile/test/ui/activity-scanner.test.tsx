jest.mock("@/components/scanner-action-button", () =>
  jest.requireActual("@/components/scanner-action-button.tsx"),
);

import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { useState } from "react";
import { AppState, type AppStateStatus, Platform } from "react-native";

let mockParams: { id: string; manualBadge?: string; manualNonce?: string } = {
  id: "7",
  manualBadge: "BADGE-1",
  manualNonce: "1",
};
let mockFocused = true;
let mockCanGoBack = true;
const mockBack = jest.fn();
const mockReplace = jest.fn();
let mockNfcSupport = "supported";
let mockReaderProps: {
  showAndroidOverlay: boolean;
  visible: boolean;
  onValue: (value: string) => void;
  onClose: () => void;
};
const mockCamera = jest.fn((_props: unknown) =>
  require("react").createElement(require("react-native").View, { testID: "qr-fallback" }),
);
let mockRefreshOccupancy: () => void;
jest.mock("@/lib/server-events", () => ({
  startLogisticsEventStream: ({ onResync }: { onResync: () => void }) => {
    mockRefreshOccupancy = onResync;
    return () => {};
  },
  subscribeToServerEvent: () => () => {},
}));

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockParams,
  useIsFocused: () => mockFocused,
  useFocusEffect: (effect: () => void) => {
    const focused = mockFocused;
    require("react").useEffect(() => (focused ? effect() : undefined), [effect, focused]);
  },
  useNavigation: () => ({ setOptions: jest.fn() }),
  useRouter: () => ({ back: mockBack, canGoBack: () => mockCanGoBack, replace: mockReplace }),
}));
jest.mock("expo-router/stack", () => ({ Stack: { Screen: () => null } }));
jest.mock("@/components/glass-view", () => ({
  GlassView: ({ children }: { children: unknown }) => children,
  isRealLiquidGlassAvailable: () => false,
}));
jest.mock("@/components/native-ui", () => ({
  ActionButton: require("./native-ui-mocks").nativeUi.ActionButton,
  LegacyBackButton: ({ onPress }: { onPress: () => void }) =>
    require("react").createElement(require("react-native").Pressable, {
      accessibilityLabel: "back",
      accessibilityRole: "button",
      onPress,
    }),
}));
jest.mock("@/components/QrCamera", () => ({ QrCamera: (props: unknown) => mockCamera(props) }));
jest.mock("@/components/scanner-code-entry", () => ({ ScannerCodeEntry: () => null }));
jest.mock("@/components/nfc-reader", () => ({
  NfcReader: (props: typeof mockReaderProps) => {
    mockReaderProps = props;
    return null;
  },
}));
jest.mock("@/lib/use-nfc-supported", () => ({ useNfcSupportStatus: () => mockNfcSupport }));
jest.mock("@/components/scanner-queue-button", () => ({ ScannerQueueButton: () => null }));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/lib/api", () => ({
  apiFetch: jest.fn().mockResolvedValue({ items: [], byRole: [] }),
  ApiError: class ApiError extends Error {},
  getCurrentSessionCookie: () => "session=1",
}));
jest.mock("@/lib/live-activities/sync", () => ({ bumpActivityScanned: jest.fn() }));
jest.mock("@/lib/live-activities/store", () => ({
  liveActivityDeviceId: jest.fn().mockResolvedValue("device-a"),
}));
jest.mock("@/lib/haptics", () => require("./haptics-mock").hapticsMock());
jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    language: "en",
    t: (key: string) =>
      ({
        close: "Close",
        continue: "Continue",
        scannerActivity: "Activity",
        scannerPasses: "Passes",
        scannerPeople: "People",
        scannerRepeats: "Repeats",
        scannerStateSaved: "Saved",
        scannerStateConfirmed: "Confirmed",
        scannerStateAttention: "Attention",
        scannerRepeatFound: "Already scanned here",
        scannerRepeatNoAdd: "Do not add",
        scannerRepeatAdd: "Add another",
        scannerRepeatBody: "This person already has {count} scan(s). Allow a repeat?",
        accountNotSet: "Account not set",
      })[key] ?? key,
  }),
}));
jest.mock("@/lib/me-context", () => ({ useMeContext: () => ({ me: { id: 11 } }) }));
jest.mock("@/lib/router-tabs-inset", () => ({ useRouterTabBarBottomInset: () => 0 }));
jest.mock("@/lib/scanner-db", () => ({
  enqueueLocalScan: jest.fn().mockResolvedValue("scan-1"),
  findPersonByTicket: jest.fn().mockResolvedValue(null),
  findPersonById: jest.fn().mockResolvedValue(null),
  findPersonByBadge: jest.fn().mockResolvedValue({
    person: {
      userId: 21,
      email: "ada@example.com",
      role: "participant",
      hasCapabilities: false,
      isSponsorRep: false,
      eventAccess: true,
      ticketToken: null,
      badgeId: "BADGE-1",
      revokedBadgeIds: [],
      name: "Ada",
      surname: "Lovelace",
      photoUrl: "/api/users/21/photo?v=ada",
      dni: null,
      accepted: true,
      confirmed: true,
      intolerances: [],
      foodIntoleranceNotes: null,
      notes: null,
      lastPresenceKind: null,
      lastPresenceAt: null,
    },
    revoked: false,
  }),
  getActivityState: jest.fn().mockResolvedValue({ count: 0 }),
  listScannerPeople: jest
    .fn()
    .mockResolvedValue([{ lastPresenceKind: "in" }, { lastPresenceKind: "out" }]),
  listScannerActivities: jest.fn().mockResolvedValue([
    {
      id: 7,
      name: "Workshop",
      category: "talk",
      requiresScan: true,
      startsAt: null,
      primaryLanguage: "en",
      nameI18n: {},
      descriptionI18n: {},
    },
  ]),
  pendingScans: jest.fn().mockResolvedValue([{ id: "scan-1", status: "acknowledged" }]),
}));
const mockRunSync = jest.fn().mockResolvedValue(undefined);
const mockDiscardScan = jest.fn().mockResolvedValue(undefined);
const mockRefreshLocal = jest.fn().mockResolvedValue(undefined);
let mockQueue: Array<{ id: string; status: string } & Record<string, unknown>> = [
  { id: "scan-1", status: "acknowledged" },
];
jest.mock("@/lib/use-scanner", () => ({
  useScannerSync: () => ({
    queue: mockQueue,
    syncing: false,
    clockSkewMs: null,
    lastSync: null,
    sync: mockRunSync,
    refreshLocal: mockRefreshLocal,
    retryFailed: jest.fn(),
    retryOne: jest.fn(),
    discardScan: mockDiscardScan,
  }),
}));
jest.mock("@/theme/colors", () => ({
  colors: {
    accent: "#007aff",
    accentText: "white",
    success: "green",
    warning: "orange",
    destructive: "red",
  },
}));

import { ActivityScannerScreen } from "@/components/activity-scanner-screen";
import { apiFetch } from "@/lib/api";
import { haptic } from "@/lib/haptics";
import {
  enqueueLocalScan,
  findPersonByBadge,
  findPersonById,
  findPersonByTicket,
  getActivityState,
  listScannerActivities,
} from "@/lib/scanner-db";
import { renderMobile } from "./render";

beforeEach(() => {
  jest.spyOn(AppState, "addEventListener").mockImplementation(() => ({ remove: jest.fn() }));
});
afterEach(() => {
  jest.restoreAllMocks();
  mockQueue = [{ id: "scan-1", status: "acknowledged" }];
  mockRunSync.mockResolvedValue(undefined);
});

it("preserves server occupancy across roles after a failed refresh (H24)", async () => {
  const originalParams = mockParams;
  mockParams = { id: "7" };
  let offline = false;
  jest.mocked(apiFetch).mockImplementation(async (path) => {
    if (path === "/api/scanner/role-stats") {
      if (offline) throw new Error("offline");
      return { byRole: [{ inside: 5 }, { inside: 14 }] } as never;
    }
    return { items: [] } as never;
  });
  try {
    await renderMobile(<ActivityScannerScreen />);
    expect(await screen.findByText("19")).toBeTruthy();
    offline = true;
    await act(() => mockRefreshOccupancy());
    await waitFor(() => expect(screen.getByText("19")).toBeTruthy());
  } finally {
    mockParams = originalParams;
    jest.mocked(apiFetch).mockResolvedValue({ items: [] });
  }
});

it("treats failed live figures as offline mode, not an error", async () => {
  const originalParams = mockParams;
  mockParams = { id: "7" };
  jest.mocked(apiFetch).mockRejectedValue(new Error("offline"));
  try {
    await renderMobile(<ActivityScannerScreen />);
    expect(await screen.findByText("offlineMode")).toBeTruthy();
    expect(screen.queryAllByRole("alert")).toHaveLength(0);
  } finally {
    mockParams = originalParams;
    jest.mocked(apiFetch).mockResolvedValue({ items: [] });
  }
});

describe("activity scanner result (H26)", () => {
  it("shows the scanned person's photo beside their name (#934)", async () => {
    await renderMobile(<ActivityScannerScreen />);

    await screen.findByText("Ada Lovelace");
    expect(
      JSON.stringify(
        screen.getByTestId("scan-result-avatar-image", { includeHiddenElements: true }).props
          .source,
      ),
    ).toContain("/api/users/21/photo?v=ada");
  });

  it("offers Close after a first scan", async () => {
    await renderMobile(<ActivityScannerScreen />);

    const close = await screen.findByRole("button", { name: "Close" });
    expect(screen.queryByRole("button", { name: "Continue" })).toBeNull();

    await fireEvent.press(close);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Close" })).toBeNull());
  });

  it("asks before queuing a repeated registrable-activity scan", async () => {
    jest.mocked(enqueueLocalScan).mockClear();
    jest.mocked(getActivityState).mockResolvedValueOnce({ userId: 21, activityId: 7, count: 1 });

    await renderMobile(<ActivityScannerScreen />);

    expect(await screen.findByRole("button", { name: "Add another" })).toBeTruthy();
    expect(enqueueLocalScan).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Add another" }));
    await waitFor(() =>
      expect(enqueueLocalScan).toHaveBeenCalledWith(
        expect.objectContaining({ allowRepeat: true, kind: "activity" }),
        11,
      ),
    );
  });
});

it("keeps an offline meal scan saved and asks before another serving", async () => {
  const activities = await listScannerActivities();
  jest
    .mocked(listScannerActivities)
    .mockResolvedValueOnce([{ ...activities[0]!, category: "meal" }]);
  mockQueue = [{ id: "scan-1", status: "pending" }];
  await renderMobile(<ActivityScannerScreen />);
  expect(await screen.findByText("Saved")).toBeTruthy();
  expect(screen.queryByText("Confirmed")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Close" }));
  jest.mocked(getActivityState).mockResolvedValueOnce({ userId: 21, activityId: 7, count: 1 });
  jest.mocked(enqueueLocalScan).mockClear();
  await act(() => mockReaderProps.onValue("BADGE-1"));
  expect(await screen.findByRole("button", { name: "Add another" })).toBeTruthy();
  expect(enqueueLocalScan).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Add another" }));
  await waitFor(() =>
    expect(enqueueLocalScan).toHaveBeenCalledWith(
      expect.objectContaining({ allowRepeat: true }),
      11,
    ),
  );
});

it("flags an offline repeat that is only in this device's queue (H26)", async () => {
  jest.mocked(enqueueLocalScan).mockClear();
  // The local roster could not tie the first scan to the person (count 0); the queue can.
  mockQueue = [
    {
      id: "queued-1",
      status: "pending",
      kind: "activity",
      payload: {
        kind: "activity",
        activityId: 7,
        badgeId: "BADGE-1",
        allowRepeat: false,
        scannedAt: "2026-01-01T00:00:00.000Z",
      },
    },
  ];
  await renderMobile(<ActivityScannerScreen />);
  expect(await screen.findByRole("button", { name: "Add another" })).toBeTruthy();
  expect(enqueueLocalScan).not.toHaveBeenCalled();
});

describe("a repeat only the server knew about (H25)", () => {
  beforeEach(() => {
    mockDiscardScan.mockClear();
    jest.mocked(enqueueLocalScan).mockClear();
    mockQueue = [{ id: "scan-1", status: "failed", lastError: "scan_repeat_unconfirmed" }];
  });

  it("asks the operator and replaces the refused scan with the confirmed one", async () => {
    await renderMobile(<ActivityScannerScreen />);
    const add = await screen.findByRole("button", { name: "Add another" });
    expect(screen.queryByText("Attention")).toBeNull();
    jest.mocked(enqueueLocalScan).mockResolvedValueOnce("scan-2");
    await fireEvent.press(add);
    await waitFor(() => expect(mockDiscardScan).toHaveBeenCalledWith("scan-1"));
    expect(enqueueLocalScan).toHaveBeenLastCalledWith(
      expect.objectContaining({ allowRepeat: true, deviceId: "device-a" }),
      11,
    );
  });

  it("drops the refused scan when the operator does not add it", async () => {
    await renderMobile(<ActivityScannerScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "Do not add" }));
    expect(mockDiscardScan).toHaveBeenCalledWith("scan-1");
    expect(enqueueLocalScan).toHaveBeenCalledTimes(1);
  });
});

it("accepts a ticket QR and preserves it in the offline activity payload", async () => {
  jest.mocked(enqueueLocalScan).mockClear();
  const badge = await findPersonByBadge("BADGE-1");
  jest
    .mocked(findPersonByTicket)
    .mockResolvedValueOnce({ ...badge.person!, badgeId: null, ticketToken: "BADGE-1" });
  await renderMobile(<ActivityScannerScreen />);
  await screen.findByRole("button", { name: "Close" });
  expect(enqueueLocalScan).toHaveBeenCalledWith(
    expect.objectContaining({ ticketToken: "BADGE-1", kind: "activity" }),
    11,
  );
});

describe("a badge accredited offline on this device (H25, H54)", () => {
  const accreditation = {
    id: "acc-1",
    status: "pending",
    payload: { kind: "accreditation_user", userId: 42, badgeId: "BADGE-1", method: "manual" },
  };
  beforeEach(async () => {
    const known = (await findPersonByBadge("BADGE-1")).person!;
    jest.mocked(findPersonByBadge).mockResolvedValueOnce({ person: null, revoked: false });
    jest.mocked(findPersonById).mockResolvedValueOnce({ ...known, userId: 42, badgeId: null });
    jest.mocked(enqueueLocalScan).mockClear();
  });

  it("is accepted, and the scan is tied to that person", async () => {
    mockQueue = [accreditation];
    await renderMobile(<ActivityScannerScreen />);
    await waitFor(() =>
      expect(enqueueLocalScan).toHaveBeenCalledWith(
        expect.objectContaining({ kind: "activity", badgeId: "BADGE-1", expectedUserId: 42 }),
        11,
      ),
    );
    expect(screen.queryByRole("button", { name: "scannerBadgeUnknown" })).toBeNull();
  });

  it.each([
    [
      "the server refused as a repeat",
      { id: "scan-1", status: "failed", lastError: "scan_repeat_unconfirmed" },
    ],
    [
      "this device already had in its queue",
      {
        id: "queued-1",
        status: "pending",
        payload: { kind: "activity", activityId: 7, badgeId: "BADGE-1", allowRepeat: false },
      },
    ],
  ])("ties the repeat to that person too, when it is one %s", async (_name, scan) => {
    mockQueue = [accreditation, scan];
    await renderMobile(<ActivityScannerScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "Add another" }));
    await waitFor(() =>
      expect(enqueueLocalScan).toHaveBeenLastCalledWith(
        expect.objectContaining({ allowRepeat: true, badgeId: "BADGE-1", expectedUserId: 42 }),
        11,
      ),
    );
  });
});

it("gives an unrecognized badge the error haptic", async () => {
  jest.mocked(haptic).mockClear();
  jest.mocked(findPersonByBadge).mockResolvedValueOnce({ person: null, revoked: false });
  await renderMobile(<ActivityScannerScreen />);
  await screen.findByRole("button", { name: "scannerBadgeUnknown" });
  expect(haptic).toHaveBeenCalledWith("error");
});

it("keeps lookup errors until explicitly dismissed", async () => {
  jest.mocked(findPersonByBadge).mockResolvedValueOnce({ person: null, revoked: false });
  jest.useFakeTimers();
  try {
    await renderMobile(<ActivityScannerScreen />);
    await screen.findByRole("button", { name: "scannerBadgeUnknown" });
    await act(() => jest.advanceTimersByTime(6000));
    expect(screen.getByRole("button", { name: "scannerBadgeUnknown" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "scannerBadgeUnknown" }));
    expect(screen.queryByRole("button", { name: "scannerBadgeUnknown" })).toBeNull();
  } finally {
    jest.useRealTimers();
  }
});

describe("manual activity NFC sessions (H25/H26)", () => {
  beforeEach(() => {
    mockParams = { id: "7" };
    mockFocused = true;
    mockNfcSupport = "supported";
    mockCamera.mockClear();
  });
  afterEach(() => {
    mockParams = { id: "7", manualBadge: "BADGE-1", manualNonce: "1" };
    mockFocused = true;
    mockNfcSupport = "supported";
    jest.useRealTimers();
  });

  it("arrives idle without mounting the camera or opening NFC", async () => {
    await renderMobile(<ActivityScannerScreen />);
    await screen.findByText("Workshop");
    expect(mockReaderProps.visible).toBe(false);
    expect(screen.getAllByRole("button", { name: "scannerNfcStart" })).toHaveLength(1);
    expect(screen.queryByText("scannerNfcStart")).toBeNull();
    expect(screen.getByText("scannerNfcIdle")).toBeTruthy();
    expect(screen.getByRole("button", { name: "scannerViewPeople" })).toBeTruthy();
    expect(mockCamera).not.toHaveBeenCalled();
    expect(screen.getByText("1")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "scannerCamera" }));
    expect(mockCamera).toHaveBeenCalledWith(
      expect.objectContaining({ hideNfc: true, requestCameraOnFocus: true, autoStartNfc: false }),
    );
  });

  it("shows NFC unavailable on unsupported hardware with accessible alternatives", async () => {
    mockNfcSupport = "unsupported";
    await renderMobile(<ActivityScannerScreen />);
    await screen.findByText("Workshop");
    expect(screen.getByText("scannerNfcUnavailable")).toBeTruthy();
    expect(screen.queryByText("scannerNfcIdle")).toBeNull();
    expect(screen.queryByRole("button", { name: "scannerNfcStart" })).toBeNull();
    expect(screen.getByRole("button", { name: "scannerCamera" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "scannerEnterManually" })).toBeTruthy();
  });

  it("closes the full-screen camera after one code and returns to the activity", async () => {
    await renderMobile(<ActivityScannerScreen />);
    await screen.findByText("Workshop");
    await fireEvent.press(screen.getByRole("button", { name: "scannerCamera" }));
    expect(screen.getByTestId("qr-fallback")).toBeTruthy();
    const props = mockCamera.mock.calls.at(-1)?.[0] as unknown as {
      onValue: (value: string) => void;
    };
    await act(() => props.onValue("BADGE-1"));
    await screen.findByRole("button", { name: "Close" });
    expect(screen.queryByTestId("qr-fallback")).toBeNull();
  });

  it("starts explicitly, reopens after a successful read, and stays stopped", async () => {
    jest.mocked(findPersonByBadge).mockResolvedValueOnce({ person: null, revoked: false });
    jest.useFakeTimers();
    await renderMobile(<ActivityScannerScreen />);
    await screen.findByText("Workshop");
    await fireEvent.press(screen.getAllByRole("button", { name: "scannerNfcStart" })[0]!);
    expect(mockReaderProps.visible).toBe(true);
    await act(async () => {
      mockReaderProps.onValue("UNKNOWN");
      mockReaderProps.onClose();
    });
    expect(mockReaderProps.visible).toBe(false);
    await act(() => jest.advanceTimersByTime(500));
    expect(mockReaderProps.visible).toBe(true);
    await fireEvent.press(screen.getAllByRole("button", { name: "scannerNfcStop" })[0]!);
    await act(() => jest.advanceTimersByTime(1000));
    expect(mockReaderProps.visible).toBe(false);
    expect(mockCamera).not.toHaveBeenCalled();
  });

  it("stops when the NFC reader is cancelled", async () => {
    await renderMobile(<ActivityScannerScreen />);
    await screen.findByText("Workshop");
    await fireEvent.press(screen.getAllByRole("button", { name: "scannerNfcStart" })[0]!);
    await act(() => mockReaderProps.onClose());
    expect(mockReaderProps.visible).toBe(false);
    expect(screen.getAllByRole("button", { name: "scannerNfcStart" })[0]!).toBeTruthy();
  });

  it("pauses for repeated scans and resumes after the operator closes the result", async () => {
    jest.mocked(getActivityState).mockResolvedValueOnce({ userId: 21, activityId: 7, count: 1 });
    jest.mocked(enqueueLocalScan).mockClear();
    await renderMobile(<ActivityScannerScreen />);
    await screen.findByText("Workshop");
    await fireEvent.press(screen.getAllByRole("button", { name: "scannerNfcStart" })[0]!);
    await act(() => mockReaderProps.onValue("BADGE-1"));
    await screen.findByRole("button", { name: "Do not add" });
    expect(mockReaderProps.visible).toBe(false);
    expect(enqueueLocalScan).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Do not add" }));
    await waitFor(() => expect(mockReaderProps.visible).toBe(true));
  });

  it("stops on background without reopening", async () => {
    let onState: (state: AppStateStatus) => void = () => {};
    const spy = jest.spyOn(AppState, "addEventListener").mockImplementation((_event, callback) => {
      onState = callback;
      return { remove: jest.fn() };
    });
    try {
      await renderMobile(<ActivityScannerScreen />);
      await screen.findByText("Workshop");
      await fireEvent.press(screen.getAllByRole("button", { name: "scannerNfcStart" })[0]!);
      await act(() => onState("background"));
      expect(mockReaderProps.visible).toBe(false);
      await act(() => onState("active"));
      expect(mockReaderProps.visible).toBe(false);
      expect(screen.getAllByRole("button", { name: "scannerNfcStart" })[0]!).toBeTruthy();
    } finally {
      spy.mockRestore();
    }
  });

  it("stops on navigation and requires a fresh start when focus returns", async () => {
    let rerender = () => {};
    function Screen() {
      const [, update] = useState(0);
      rerender = () => update((value) => value + 1);
      return <ActivityScannerScreen />;
    }
    await renderMobile(<Screen />);
    await screen.findByText("Workshop");
    await fireEvent.press(screen.getAllByRole("button", { name: "scannerNfcStart" })[0]!);
    mockFocused = false;
    await act(rerender);
    expect(mockReaderProps.visible).toBe(false);
    mockFocused = true;
    await act(rerender);
    expect(mockReaderProps.visible).toBe(false);
    expect(screen.getAllByRole("button", { name: "scannerNfcStart" })[0]!).toBeTruthy();
  });
});

it("starts Android activity NFC on entry without a session button or overlay", async () => {
  const originalOS = Platform.OS;
  Platform.OS = "android";
  mockParams = { id: "7" };
  try {
    await renderMobile(<ActivityScannerScreen />);
    await screen.findByText("Workshop");
    await waitFor(() => expect(mockReaderProps.visible).toBe(true));
    expect(mockReaderProps.showAndroidOverlay).toBe(false);
    expect(screen.getAllByRole("button", { name: "scannerNfcStop" })).toHaveLength(1);
    expect(screen.queryByText("scannerNfcStop")).toBeNull();
    await fireEvent.press(screen.getByTestId("scanner-nfc-toggle"));
    expect(mockReaderProps.visible).toBe(false);
    await fireEvent.press(screen.getByTestId("scanner-nfc-toggle"));
    expect(mockReaderProps.visible).toBe(true);
  } finally {
    Platform.OS = originalOS;
  }
});

it("goes back to where it was opened, or to Schedule from a cold link (H55)", async () => {
  mockCanGoBack = true;
  const { unmount } = await renderMobile(<ActivityScannerScreen />);
  await fireEvent.press(screen.getByRole("button", { name: "back" }));
  expect(mockBack).toHaveBeenCalledTimes(1);
  mockCanGoBack = false;
  await unmount();
  await renderMobile(<ActivityScannerScreen />);
  await fireEvent.press(screen.getByRole("button", { name: "back" }));
  expect(mockReplace).toHaveBeenCalledWith("/(tabs)/schedule");
  mockCanGoBack = true;
});

it("releases input and publishes local work while the server never responds (H25)", async () => {
  mockParams = { id: "7", manualBadge: "BADGE-1", manualNonce: "offline" };
  mockFocused = true;
  mockRunSync.mockImplementation(() => new Promise(() => {}));
  mockQueue = [{ id: "scan-1", status: "pending" }];
  jest.mocked(enqueueLocalScan).mockClear();
  mockRefreshLocal.mockClear();
  await renderMobile(<ActivityScannerScreen />);
  expect(await screen.findByText("Saved")).toBeTruthy();
  await waitFor(() => expect(mockRefreshLocal).toHaveBeenCalled());
  await fireEvent.press(screen.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Close" })).toBeNull());
  await act(() => mockReaderProps.onValue("BADGE-2"));
  await waitFor(() => expect(enqueueLocalScan).toHaveBeenCalledTimes(2));
});
