import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { PendingScan, ScannerSyncErrorEntry } from "@/lib/scanner-types";

const mockPush = jest.fn();
const mockAlert = jest.fn();
const mockListPeople = jest.fn();
let mockSync: Record<string, unknown> = {};

jest.mock("expo-router", () => ({
  useIsFocused: () => true,
  useNavigation: () => ({ getState: () => undefined, setOptions: jest.fn() }),
  useRoute: () => ({ key: "page" }),
  useScrollToTop: () => {},
  useRouter: () => ({ push: mockPush }),
}));
jest.mock("@/components/glass-view", () => ({
  ...jest.requireActual("@/components/glass-view"),
  isRealLiquidGlassAvailable: () => false,
}));
jest.mock("@/lib/api", () => ({ CLOCK_SKEW_TOLERANCE_MS: 60_000 }));
jest.mock("@/lib/alert", () => ({ alert: (...args: unknown[]) => mockAlert(...args) }));
jest.mock("@/lib/haptics", () => require("./haptics-mock").hapticsMock());
jest.mock("@/lib/api-error-reason", () => ({
  scanFailureText: (reason: string) => `reason:${reason}`,
  errorText: () => "error",
}));
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
jest.mock("@/lib/router-tabs-inset", () => ({
  ...jest.requireActual("@/lib/router-tabs-inset"),
  useRouterTabBarBottomInset: () => 0,
}));
jest.mock("@/lib/use-true-top-scroll", () => ({ useTrueTopScroll: () => ({ scrollProps: {} }) }));
jest.mock("@/lib/use-queue-haptics", () => ({ useQueueTransitionHaptics: jest.fn() }));
jest.mock("@/lib/scanner-db", () => ({
  listScannerPeople: () => mockListPeople(),
  listScannerActivities: async () => [],
}));
jest.mock("@/lib/use-scanner", () => ({
  retriableSyncFailure: (error: { message: string }) => new Error(error.message),
  useScannerSync: () => mockSync,
}));
jest.mock("@/components/RequestFeedback", () => ({
  RequestFeedback: ({ message, onRetry }: { message?: string; onRetry?: () => void }) => {
    const { Text } = require("react-native");
    return <Text onPress={onRetry}>{message ?? "feedback"}</Text>;
  },
}));
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "black" }) }));
jest.mock("@/components/stale-data-banner", () => ({ StaleDataBanner: () => null }));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/components/filter-menu", () => ({
  FilterMenu: (props: {
    items: Array<{ id: string; label: string }>;
    onSelect: (id: string) => void;
  }) => {
    const { Text } = require("react-native");
    return props.items.map((item) => (
      <Text key={item.id} onPress={() => props.onSelect(item.id)}>{`filter:${item.id}`}</Text>
    ));
  },
}));

import SyncQueueScreen from "@/components/sync-queue-screen";
import { renderMobile } from "./render";

function scan(badgeId: string, overrides: Partial<PendingScan> = {}): PendingScan {
  return {
    id: `scan-${badgeId}`,
    kind: "presence",
    payload: { kind: "presence", badgeId, direction: "in", scannedAt: "2026-11-09T08:00:00Z" },
    status: "pending",
    attempts: 1,
    lastError: null,
    createdAt: "2026-11-09T08:00:00Z",
    acknowledgedAt: null,
    clockCorrected: false,
    rejections: 0,
    ...overrides,
  };
}

const sync = jest.fn(async () => {});
const retryOne = jest.fn(async () => {});
const retryFailed = jest.fn(async () => {});
const discardScan = jest.fn(async () => {});

function setSync(patch: Record<string, unknown> = {}) {
  mockSync = {
    autoRetryPaused: false,
    clockSkewMs: null,
    discardScan,
    error: null,
    errorHistory: [],
    lastSync: "2026-11-09T08:05:00Z",
    localError: null,
    queue: [],
    retryFailed,
    retryOne,
    sync,
    syncing: false,
    ...patch,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockListPeople.mockResolvedValue([]);
  setSync();
});

async function open() {
  await renderMobile(<SyncQueueScreen />);
  await waitFor(() => expect(mockListPeople).toHaveBeenCalled());
}

describe("the sync queue (H25, #1926)", () => {
  it("opens the full history from the scanner's own stack", async () => {
    await open();
    await fireEvent.press(screen.getByRole("button", { name: "scanLogTitle" }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/scan/scan-log",
      params: { from: "scanner" },
    });
  });

  it("says there is nothing saved, without counters or an empty error list", async () => {
    await open();
    expect(screen.getByText("scannerNoQueue")).toBeTruthy();
    expect(screen.queryByText("scannerCurrentQueue")).toBeNull();
    expect(screen.queryByText("scannerErrorHistoryTitle")).toBeNull();
  });

  it("says when this device cannot save scans", async () => {
    setSync({ localError: new Error("disk full") });
    await open();
    expect(screen.getByText("scannerStorageFailed")).toBeTruthy();
  });

  it("puts the scans someone has to act on before newer ones", async () => {
    setSync({
      queue: [
        scan("REJECTED", { status: "failed", lastError: "badge_revoked" }),
        scan("DONE", { status: "acknowledged" }),
        scan("WAITING"),
      ],
    });
    await open();
    const rows = screen
      .getAllByLabelText(/REJECTED|DONE|WAITING/)
      .map((row) => /REJECTED|DONE|WAITING/.exec(row.props.accessibilityLabel)?.[0]);
    expect(rows).toEqual(["REJECTED", "WAITING", "DONE"]);
  });

  it("counts and filters by the same three states", async () => {
    setSync({
      queue: [
        scan("OFFLINE", { lastError: "Network request failed" }),
        scan("REJECTED", { status: "failed", lastError: "badge_revoked" }),
      ],
    });
    await open();
    expect(screen.getByLabelText("scannerQueueRejected, 1")).toBeTruthy();
    expect(screen.getByLabelText("scannerQueueWaiting, 1")).toBeTruthy();
    await fireEvent.press(screen.getByText("filter:failed"));
    expect(screen.getByLabelText(/REJECTED/)).toBeTruthy();
    expect(screen.queryByLabelText(/OFFLINE/)).toBeNull();
    await fireEvent.press(screen.getByText("filter:all"));
    expect(screen.getByLabelText(/OFFLINE/)).toBeTruthy();
  });

  it("retries one rejected scan, and discards it only after asking", async () => {
    setSync({ queue: [scan("REJECTED", { status: "failed", lastError: "badge_revoked" })] });
    await open();
    expect(screen.getByText("scannerManualLogHint")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "retry" }));
    expect(retryOne).toHaveBeenCalledWith("scan-REJECTED");
    await fireEvent.press(screen.getByRole("button", { name: "scannerDiscardScan" }));
    expect(discardScan).not.toHaveBeenCalled();
    const buttons = mockAlert.mock.calls[0][2] as Array<{ style: string; onPress?: () => void }>;
    await act(() => buttons.find((button) => button.style === "destructive")?.onPress?.());
    expect(discardScan).toHaveBeenCalledWith("scan-REJECTED");
  });

  it("warns when the device clock is off, and only then", async () => {
    setSync({ clockSkewMs: 30_000 });
    await open();
    expect(screen.queryByText("clockSkewTitle")).toBeNull();
    setSync({ clockSkewMs: -180_000 });
    await open();
    expect(screen.getByText("clockSkewTitle")).toBeTruthy();
  });

  it("reads the names again after failing to load them", async () => {
    mockListPeople.mockRejectedValueOnce(new Error("locked"));
    await open();
    await fireEvent.press(await screen.findByText("feedback"));
    await waitFor(() => expect(screen.queryByText("feedback")).toBeNull());
  });

  it("shows the errors of scans no longer in the queue", async () => {
    const entry: ScannerSyncErrorEntry = {
      id: 1,
      scanId: "scan-GONE",
      kind: "presence",
      type: "rejected",
      message: "badge_revoked",
      occurredAt: "2026-11-09T08:01:00Z",
    };
    setSync({ errorHistory: [entry] });
    await open();
    expect(screen.getByText("scannerErrorHistoryTitle")).toBeTruthy();
    expect(screen.getByText("reason:badge_revoked")).toBeTruthy();
    expect(screen.getByText("scannerPresence")).toBeTruthy();
  });

  it("shows once the attempts of a scan that failed the same way", async () => {
    const attempt = (id: number, message: string): ScannerSyncErrorEntry => ({
      id,
      scanId: "scan-WAITING",
      kind: "presence",
      type: "retryable",
      message,
      occurredAt: `2026-11-09T08:0${id}:00Z`,
    });
    setSync({
      queue: [scan("WAITING")],
      errorHistory: [attempt(3, "network"), attempt(2, "http_503"), attempt(1, "network")],
    });
    await open();
    expect(screen.getAllByText("reason:network")).toHaveLength(1);
    expect(screen.getAllByText("reason:http_503")).toHaveLength(1);
  });
});
