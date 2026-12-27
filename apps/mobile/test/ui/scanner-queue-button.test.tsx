import { fireEvent, screen } from "@testing-library/react-native";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useNavigation: () => ({ setOptions: jest.fn() }),
  useRouter: () => ({ push: mockPush }),
}));
jest.mock("expo-router/stack", () => require("./toolbar-mock").stackWithToolbar());
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "black" }) }));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/components/glass-view", () => ({
  GlassView: require("react-native").View,
  isRealLiquidGlassAvailable: () => true,
}));

import { ScannerQueueButton } from "@/components/scanner-queue-button";
import type { PendingScan } from "@/lib/scanner-types";
import { renderMobile } from "./render";

function scan(id: string, status: PendingScan["status"]): PendingScan {
  return {
    id,
    kind: "presence",
    payload: {
      kind: "presence",
      badgeId: "BADGE-1",
      direction: "in",
      scannedAt: "2026-11-09T08:00:00Z",
    },
    status,
    attempts: 0,
    lastError: null,
    createdAt: "2026-11-09T08:00:00Z",
    acknowledgedAt: null,
    clockCorrected: false,
    rejections: 0,
  };
}

beforeEach(() => mockPush.mockClear());

describe.each([
  ["the native toolbar", true],
  ["the scanner's own header", false],
])("the sync queue from %s (H25, #1926)", (_place, nativeToolbar) => {
  it("opens with one tap", async () => {
    await renderMobile(
      <ScannerQueueButton localError={null} nativeToolbar={nativeToolbar} queue={[]} />,
    );
    await fireEvent.press(screen.getByLabelText("scannerStateReady"));
    expect(mockPush).toHaveBeenCalledWith("/scan/sync-queue");
  });

  it("counts the scans still saved here", async () => {
    const queue = [scan("a", "pending"), scan("b", "pending"), scan("c", "acknowledged")];
    await renderMobile(
      <ScannerQueueButton localError={null} nativeToolbar={nativeToolbar} queue={queue} />,
    );
    expect(screen.getByText("2")).toBeTruthy();
  });

  it("says a rejected scan needs someone", async () => {
    const queue = [scan("a", "pending"), scan("b", "failed")];
    await renderMobile(
      <ScannerQueueButton localError={null} nativeToolbar={nativeToolbar} queue={queue} />,
    );
    expect(screen.getByLabelText("scannerStateAttention")).toBeTruthy();
    expect(screen.getByText("!")).toBeTruthy();
  });

  it("says when this device cannot save scans, before one is lost", async () => {
    await renderMobile(
      <ScannerQueueButton
        localError={new Error("disk full")}
        nativeToolbar={nativeToolbar}
        queue={[]}
      />,
    );
    expect(screen.getByLabelText("scannerStateAttention")).toBeTruthy();
    expect(screen.getByText("!")).toBeTruthy();
  });
});

it("shares the native bar with a filter iOS can fold (#1997)", async () => {
  const onSelect = jest.fn();
  await renderMobile(
    <ScannerQueueButton
      filter={{
        accessibilityLabel: "Filter",
        active: false,
        items: ["Staff", "Mentor"].map((role) => ({
          id: `role:${role}`,
          label: role,
          selected: false,
        })),
        onSelect,
      }}
      localError={null}
      nativeToolbar
      queue={[]}
    />,
  );
  await fireEvent.press(screen.getByRole("menuitem", { name: "Staff" }));
  expect(onSelect).toHaveBeenCalledWith("role:Staff");
  expect(screen.getByRole("button", { name: "scannerStateReady" })).toBeTruthy();
});
