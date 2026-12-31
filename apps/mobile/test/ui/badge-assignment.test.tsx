jest.mock("@/components/scanner-code-entry", () => ({
  ScannerCodeEntry: jest.requireActual("@/components/scanner-code-card").ScannerCodeCard,
}));
jest.mock("@/lib/alert", () => ({
  alert: (...args: unknown[]) =>
    (jest.requireActual("react-native").Alert.alert as (...a: unknown[]) => void)(...args),
}));

jest.mock("@/lib/use-nfc-supported", () => ({ useNfcSupported: () => true }));
jest.mock("@/lib/image-tint", () => ({
  prefetchImageTint: jest.fn(),
  useImageBleed: () => false,
  useImageTint: (uri: string | null | undefined) => ({
    color: uri ? "#789" : null,
    settled: true,
    fromCache: true,
  }),
}));
jest.mock("@/components/activity-hero", () => ({
  ActivityBackdrop: ({ rich, dark }: { rich?: boolean; dark?: boolean }) => {
    const { View } = require("react-native");
    return (
      <View
        testID="person-operations-activity-backdrop"
        accessibilityLabel={rich && dark ? "dark rich" : "standard"}
      />
    );
  },
  ActivityHero: ({ showSymbol }: { showSymbol?: boolean }) => {
    const { View } = require("react-native");
    return (
      <View
        testID="person-operations-activity-mesh"
        accessibilityLabel={showSymbol === false ? "mesh-only" : "mesh-with-symbol"}
      />
    );
  },
}));
jest.mock("@/components/top-edge-blur", () => ({
  TopEdgeBlur: ({ height }: { height: number }) => {
    const { View } = require("react-native");
    return <View testID="person-operations-top-blur" style={{ height }} />;
  },
}));

import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import { Alert, Dimensions, Platform, StyleSheet } from "react-native";
import { PersonOperationsScreen } from "@/components/person-operations-screen";
import { PersonProfileShell } from "@/components/person-profile-shell";
import { apiFetch } from "@/lib/api";
import { currentError } from "@/lib/error-toast";
import { enqueueLocalScan, pendingScans } from "@/lib/scanner-db";
import { submitScannerMutation } from "@/lib/scanner-sync";
import { renderMobile, testMetrics } from "./render";

let mockMenuProps: { onPressAction: (event: { nativeEvent: { event: string } }) => void };
jest.mock("@/components/app-menu", () => ({
  MenuView: (props: typeof mockMenuProps & { children: unknown }) => {
    mockMenuProps = props;
    return props.children;
  },
}));
let mockNfcVisible = false;
let mockQrCameraMountCount = 0;
jest.mock("@/components/badge-replacement-dialog", () => ({
  BadgeReplacementDialog: ({
    visible,
    onSelect,
    onClose,
  }: {
    visible: boolean;
    onSelect: (method: "qr" | "nfc") => void;
    onClose: () => void;
  }) => {
    if (!visible) return null;
    const { Pressable, Text, View } = require("react-native");
    return (
      <View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="personScanBadgeCode"
          onPress={() => onSelect("qr")}
        >
          <Text>QR</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="scannerNfcScan"
          onPress={() => onSelect("nfc")}
        >
          <Text>NFC</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="cancel" onPress={onClose}>
          <Text>Cancel</Text>
        </Pressable>
      </View>
    );
  },
}));
const mockTranslate = (key: string) => key;
const mockPerson = {
  userId: 21,
  name: "Badge",
  surname: "Tester",
  photoUrl: "/api/users/21/photo?v=badge",
  email: "badge@example.test",
  role: "participant",
  eventAccess: true,
  confirmed: true,
  accepted: true,
  hasCapabilities: false,
  isSponsorRep: false,
  ticketToken: "TICKET-21",
  badgeId: null as string | null,
  revokedBadgeIds: [],
  dni: null,
  intolerances: [],
  foodIntoleranceNotes: null,
  notes: null,
  lastPresenceKind: null as "in" | "out" | null,
  lastPresenceAt: null as string | null,
};
const mockSyncState = {
  serverSnapshot: { people: [mockPerson] },
  lastSync: null,
  refreshLocal: jest.fn().mockResolvedValue(undefined),
  sync: jest.fn().mockResolvedValue(undefined),
};
const mockRouter = { push: jest.fn() };
const mockNavigation = { setOptions: jest.fn() };
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ id: "21" }),
  useRouter: () => mockRouter,
  usePathname: () => "/scan/person/21",
  useNavigation: () => mockNavigation,
  useScrollToTop: () => {},
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));
jest.mock("expo-router/stack", () => ({ __esModule: true, default: {}, Stack: {} }));
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ language: "en", t: mockTranslate }) }));
jest.mock("@/lib/me-context", () => ({
  useMeContext: () => ({ me: { id: 11, capabilities: ["*"] } }),
}));
jest.mock("@/lib/use-scanner", () => ({ useScannerSync: () => mockSyncState }));
jest.mock("@/lib/scanner-sync", () => ({
  submitScannerMutation: jest.fn().mockResolvedValue({ state: "acknowledged" }),
}));
jest.mock("@/lib/scanner-db", () => ({
  findPersonById: jest.fn(),
  enqueueLocalScan: jest.fn(),
  pendingScans: jest.fn(),
}));
jest.mock("@/lib/api", () => ({
  apiFetch: jest.fn().mockRejectedValue(new Error("Offline")),
  ApiError: class ApiError extends Error {},
  getCurrentSessionCookie: () => "session=1",
}));
jest.mock("@/lib/use-presence-summary", () => ({
  usePresenceSummary: () => ({
    timeline: null,
    guaranteedMinutes: 0,
    refresh: jest.fn().mockResolvedValue(undefined),
  }),
}));
jest.mock("@/components/presence-management", () => ({
  PresenceManagement: () => null,
  formatMinutes: () => "0 min",
}));
jest.mock("@/components/nfc-reader", () => ({
  NfcReader: ({ visible }: { visible: boolean }) => {
    mockNfcVisible = visible;
    return null;
  },
}));
jest.mock("@/components/QrCamera", () => ({
  QrCamera: ({ onValue }: { onValue: (code: string) => void }) => {
    mockQrCameraMountCount += 1;
    const { Pressable, Text } = require("react-native");
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Scan fixture code"
        onPress={() => onValue("QR-NEW")}
      >
        <Text>Scan fixture code</Text>
      </Pressable>
    );
  },
}));
jest.mock("@/components/glass-view", () => ({
  GlassView: ({ children }: { children: unknown }) => children,
  isRealLiquidGlassAvailable: () => false,
}));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/lib/haptics", () => require("./haptics-mock").hapticsMock());
jest.mock("@/lib/router-tabs-inset", () => ({
  useRouterTabBarBottomInset: () => 0,
  useRouterTabBarScrollBottomInset: () => 0,
}));
jest.mock("@/theme/colors", () => ({
  colors: {
    background: "white",
    surface: "white",
    label: "black",
    accent: "blue",
    separator: "gray",
    primaryAction: "blue",
    primaryActionText: "white",
  },
}));

const originalOS = Platform.OS;
const originalWindow = Dimensions.get("window");
const originalScreen = Dimensions.get("screen");
beforeEach(() => {
  Platform.OS = "android";
  mockPerson.badgeId = null;
  mockPerson.lastPresenceKind = null;
  mockPerson.lastPresenceAt = null;
  jest.mocked(apiFetch).mockReset().mockRejectedValue(new Error("Offline"));
  mockSyncState.serverSnapshot = { people: [mockPerson] };
  mockSyncState.sync.mockReset().mockResolvedValue(undefined);
  mockNfcVisible = false;
  mockQrCameraMountCount = 0;
  mockNavigation.setOptions.mockClear();
  jest.mocked(submitScannerMutation).mockClear();
});
afterEach(async () => {
  Platform.OS = originalOS;
  jest.restoreAllMocks();
  await act(async () => {
    Dimensions.set({ window: originalWindow, screen: originalScreen });
  });
});

it("links a manually entered code through the existing accreditation mutation", async () => {
  await renderMobile(<PersonOperationsScreen />);
  await screen.findByRole("button", { name: "personLinkBadgeNfc" });
  await act(() => mockMenuProps.onPressAction({ nativeEvent: { event: "manual" } }));
  await fireEvent.changeText(screen.getByLabelText("scannerManualEntryTitle"), "  MANUAL-NEW  ");
  await fireEvent.press(screen.getByRole("button", { name: "personLinkBadge" }));
  await waitFor(() =>
    expect(submitScannerMutation).toHaveBeenCalledWith(
      {
        kind: "accreditation_user",
        userId: 21,
        badgeId: "MANUAL-NEW",
        method: "manual",
        attendeeRole: undefined,
        assignedAt: expect.any(String),
      },
      11,
    ),
  );
  expect(submitScannerMutation).toHaveBeenCalledTimes(1);
});

it("mounts the QR camera only after the operator chooses QR", async () => {
  await renderMobile(<PersonOperationsScreen />);
  expect(mockQrCameraMountCount).toBe(0);

  await act(() => mockMenuProps.onPressAction({ nativeEvent: { event: "qr" } }));
  expect(mockQrCameraMountCount).toBe(1);
});

it("keeps standalone profile content clear of the folded right column and centers its photo hero", async () => {
  Platform.OS = "ios";
  await renderMobile(<PersonOperationsScreen />, { insets: { right: 72 } });
  await screen.findByRole("button", { name: "personLinkBadgeNfc" });

  expect(screen.getByTestId("person-operations-backdrop")).toBeTruthy();
  const windowWidth = Dimensions.get("window").width;
  const bleed = StyleSheet.flatten(screen.getByTestId("person-operations-side-bleed").props.style);
  expect(bleed).toMatchObject({
    left: 0,
    right: -(windowWidth + 72),
    overflow: "hidden",
  });
  expect(screen.getByTestId("person-operations-scroll").props.contentContainerStyle).toMatchObject({
    paddingLeft: 16,
    paddingRight: 88,
  });
  const photoHero = screen.getByTestId("person-hero");
  const heroFrame = StyleSheet.flatten(photoHero.parent?.props.style);
  expect(heroFrame.marginStart - heroFrame.marginEnd).toBe(72);
  expect(screen.getByTestId("person-operations-neutral-backdrop")).toBeTruthy();
  await waitFor(() =>
    expect(mockNavigation.setOptions).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: "Badge Tester", headerTitle: "" }),
    ),
  );
});

it.each([
  { embedded: false },
  { embedded: true },
])("opens a person on the ground of the loaded page (embedded: $embedded)", async ({
  embedded,
}) => {
  const ground = () => {
    const bleed = screen.getByTestId("person-operations-side-bleed");
    return {
      bleed: StyleSheet.flatten(bleed.props.style),
      backdrop: StyleSheet.flatten(
        within(bleed).getByTestId("person-operations-neutral-backdrop").props.style,
      ),
      layout: screen.getByTestId("person-operations-scroll").props.contentContainerStyle,
      hero: screen.getAllByTestId(/^person-(operations-pane-)?hero$/).length,
      wash: screen.queryAllByTestId(/person-operations-activity/).length,
    };
  };
  const loading = await renderMobile(
    <PersonProfileShell userId={21} embedded={embedded} topInset={72} />,
  );
  const before = ground();
  expect(before.wash).toBe(0);
  await loading.unmount();
  await renderMobile(<PersonOperationsScreen embedded={embedded} userId={21} topInset={72} />);
  await screen.findByText("personPersonalData");
  expect(ground()).toEqual(before);
});

it("keeps the expanded embedded profile full width and preserves its photo hero", async () => {
  Platform.OS = "ios";
  await act(async () => {
    Dimensions.set({
      window: { ...originalWindow, width: 1180, height: 820 },
      screen: { ...originalScreen, width: 1180, height: 820 },
    });
  });
  await renderMobile(<PersonOperationsScreen embedded userId={21} topInset={72} />, {
    insets: { right: 72 },
  });
  await screen.findByText("personPersonalData");
  expect(await screen.findByRole("header", { name: "Badge Tester" })).toBeTruthy();
  expect(mockNavigation.setOptions).not.toHaveBeenCalled();

  const scroll = screen.getByTestId("person-operations-scroll");
  expect(scroll.props.contentContainerStyle).toMatchObject({
    alignSelf: "stretch",
    maxWidth: undefined,
    paddingLeft: 16,
    paddingRight: 136,
    width: "100%",
  });
  expect(StyleSheet.flatten(scroll.props.style)).toMatchObject({ marginRight: -120 });
  const viewport = screen.getByTestId("person-operations-backdrop");
  const sideBleed = screen.getByTestId("person-operations-side-bleed");
  expect(sideBleed.parent).toBe(viewport);
  expect(scroll.parent).toBe(viewport);
  const photoHero = screen.getByTestId("person-operations-pane-hero");
  expect(within(scroll).getByTestId("person-operations-pane-hero")).toBe(photoHero);
  expect(StyleSheet.flatten(photoHero.parent?.props.style)).toMatchObject({
    height: 0,
    left: -16,
    right: -136,
    top: 0,
  });
  expect(screen.getByTestId("person-operations-neutral-backdrop")).toBeTruthy();
  const backdropBleed = StyleSheet.flatten(sideBleed.props.style);
  expect(backdropBleed).toMatchObject({ left: 0, right: -120, overflow: "hidden" });
  expect(screen.queryByTestId("person-operations-top-blur")).toBeNull();

  await act(async () => {
    scroll.props.onScroll({
      nativeEvent: {
        contentOffset: { x: 0, y: 18 },
        contentSize: { height: 1200, width: 390 },
        layoutMeasurement: { height: 800, width: 390 },
      },
    });
  });

  const headerBleed = StyleSheet.flatten(
    screen.getByTestId("person-operations-header-bleed").props.style,
  );
  expect(headerBleed).toMatchObject({ left: 0, right: -120 });
  expect(screen.getByTestId("person-operations-top-blur").props.style).toMatchObject({
    height: 72,
  });
});

it("offers QR in the native iOS replacement dialog and retains the badge being revoked", async () => {
  Platform.OS = "ios";
  mockPerson.badgeId = "OLD-BADGE";
  const alert = jest.spyOn(Alert, "alert");
  await renderMobile(<PersonOperationsScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "personReplaceBadge" }));
  expect(alert).toHaveBeenCalledWith("personReplaceBadge", undefined, expect.any(Array), {
    cancelable: true,
  });
  const methods = alert.mock.calls[0][2];
  expect(methods?.map((method) => method.text)).toEqual([
    "personScanBadgeCode",
    "scannerNfcScan",
    "cancel",
  ]);
  expect(methods?.find((method) => method.text === "scannerNfcScan")?.isPreferred).toBe(true);
  await act(() => methods?.find((method) => method.text === "personScanBadgeCode")?.onPress?.());
  expect(submitScannerMutation).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Scan fixture code" }));
  await waitFor(() =>
    expect(submitScannerMutation).toHaveBeenCalledWith(
      {
        kind: "badge_rotation",
        userId: 21,
        currentBadgeId: "OLD-BADGE",
        newBadgeId: "QR-NEW",
        reason: "badgeReplacementReason",
        assignedAt: expect.any(String),
      },
      11,
    ),
  );
});

it("shows the person's photo beside their name (#934)", async () => {
  await renderMobile(<PersonOperationsScreen />);
  await screen.findByText("badge@example.test");
  expect(
    JSON.stringify(
      screen.getByTestId("person-avatar-image", { includeHiddenElements: true }).props.source,
    ),
  ).toContain("/api/users/21/photo?v=badge");
});

it("starts NFC on the first press when linking an existing attendee", async () => {
  const alert = jest.spyOn(Alert, "alert");
  await renderMobile(<PersonOperationsScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "personLinkBadgeNfc" }));
  expect(mockNfcVisible).toBe(true);
  expect(alert).not.toHaveBeenCalled();
});

it("opens the Android Material dialog and starts the selected NFC reader", async () => {
  mockPerson.badgeId = "OLD-BADGE";
  const alert = jest.spyOn(Alert, "alert");
  await renderMobile(<PersonOperationsScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "personReplaceBadge" }));
  expect(alert).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "personEnterBadgeCode" })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "scannerNfcScan" }));
  expect(mockNfcVisible).toBe(true);
  expect(screen.queryByRole("button", { name: "personScanBadgeCode" })).toBeNull();
});

it("dismisses Android replacement without changing the badge", async () => {
  mockPerson.badgeId = "OLD-BADGE";
  await renderMobile(<PersonOperationsScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "personReplaceBadge" }));
  await fireEvent.press(screen.getByRole("button", { name: "cancel" }));
  expect(mockNfcVisible).toBe(false);
  expect(submitScannerMutation).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "personScanBadgeCode" })).toBeNull();
});

it("treats the server's null badge as authoritative over the cached badge", async () => {
  mockPerson.badgeId = "OLD-BADGE";
  jest
    .mocked(apiFetch)
    .mockImplementation((async (path: string) =>
      path.endsWith("/applications")
        ? { responses: [] }
        : { currentBadge: null }) as typeof apiFetch);
  await renderMobile(<PersonOperationsScreen />);
  await screen.findByRole("button", { name: "personLinkBadgeNfc" });
  expect(screen.queryByRole("button", { name: "personReplaceBadge" })).toBeNull();
});

it("removes the badge controls immediately after an acknowledged removal", async () => {
  mockPerson.badgeId = "OLD-BADGE";
  const alert = jest.spyOn(Alert, "alert");
  await renderMobile(<PersonOperationsScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "personDeleteBadge" }));
  await act(async () => {
    alert.mock.calls[0][2]?.find((button) => button.text === "delete")?.onPress?.();
  });
  await screen.findByRole("button", { name: "personLinkBadgeNfc" });
  expect(screen.queryByRole("button", { name: "personDeleteBadge" })).toBeNull();
  expect(submitScannerMutation).toHaveBeenCalledWith(
    expect.objectContaining({ kind: "badge_removal" }),
    11,
  );
});

async function expectNextMovement(name: string, direction: "in" | "out") {
  await waitFor(() => expect(screen.getByRole("button", { name })).not.toBeDisabled());
  jest.mocked(enqueueLocalScan).mockClear();
  await fireEvent.press(screen.getByRole("button", { name }));
  await waitFor(() =>
    expect(enqueueLocalScan).toHaveBeenCalledWith(
      // H54: the API needs to know who was on screen in case the badge ends up with someone else.
      expect.objectContaining({ kind: "presence", direction, expectedUserId: 21 }),
      11,
    ),
  );
}

it("switches the primary movement using the fresh sync snapshot", async () => {
  mockPerson.badgeId = "BADGE";
  const freshPerson = {
    ...mockPerson,
    lastPresenceKind: "in",
    lastPresenceAt: new Date().toISOString(),
  };
  mockSyncState.sync.mockResolvedValue({ people: [freshPerson] });
  jest.mocked(enqueueLocalScan).mockResolvedValue("presence-1");
  jest
    .mocked(pendingScans)
    .mockResolvedValue([{ id: "presence-1", status: "acknowledged" }] as never);
  await renderMobile(<PersonOperationsScreen />);
  const entry = await screen.findByRole("button", { name: "personRegisterEntry" });
  expect(screen.getByRole("button", { name: "personRegisterExit" })).toBeTruthy();
  await fireEvent.press(entry);
  await expectNextMovement("personRegisterExit", "out");
  expect(screen.getByRole("button", { name: "personRegisterEntry" })).toBeTruthy();
});

it("switches exit to entry using the acknowledged snapshot", async () => {
  mockPerson.badgeId = "BADGE";
  mockPerson.lastPresenceKind = "in";
  mockPerson.lastPresenceAt = "2026-10-03T10:00:00Z";
  mockSyncState.sync.mockResolvedValue({
    people: [{ ...mockPerson, lastPresenceKind: "out", lastPresenceAt: new Date().toISOString() }],
  });
  jest.mocked(enqueueLocalScan).mockResolvedValue("presence-2");
  jest
    .mocked(pendingScans)
    .mockResolvedValue([{ id: "presence-2", status: "acknowledged" }] as never);
  await renderMobile(<PersonOperationsScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "personRegisterExit" }));
  await expectNextMovement("personRegisterEntry", "in");
  expect(screen.getByRole("button", { name: "personRegisterExit" })).toBeTruthy();
});

it("keeps the badge visible and surfaces a rejected removal", async () => {
  mockPerson.badgeId = "OLD-BADGE";
  jest.mocked(submitScannerMutation).mockRejectedValueOnce(new Error("Removal rejected"));
  const alert = jest.spyOn(Alert, "alert");
  await renderMobile(<PersonOperationsScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "personDeleteBadge" }));
  await act(async () => {
    alert.mock.calls[0][2]?.find((button) => button.text === "delete")?.onPress?.();
  });
  await waitFor(() => expect(currentError()?.message).toBe("changesNotSaved"));
  expect(screen.getByRole("button", { name: "personDeleteBadge" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "personLinkBadgeNfc" })).toBeNull();
});

it("preserves the secondary movement's date and time editor", async () => {
  mockPerson.badgeId = "BADGE";
  mockRouter.push.mockClear();
  await renderMobile(<PersonOperationsScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "personRegisterExit" }));
  expect(mockRouter.push).toHaveBeenCalledWith({
    pathname: "/scan/person/presence/[id]",
    params: { id: "21", draftKind: "out", draftAt: expect.any(String) },
  });
});
jest.mock("@/components/scanner-action-button", () =>
  jest.requireActual("@/components/scanner-action-button.tsx"),
);

it("keeps presence actions available after local storage while sync is stalled (H24)", async () => {
  mockPerson.badgeId = "BADGE";
  mockSyncState.sync.mockImplementation(() => new Promise(() => {}));
  jest.mocked(enqueueLocalScan).mockResolvedValue("offline-presence");
  await renderMobile(<PersonOperationsScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "personRegisterEntry" }));
  await waitFor(() => expect(mockSyncState.refreshLocal).toHaveBeenCalled());
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "personRegisterExit" })).not.toBeDisabled(),
  );
  await fireEvent.press(screen.getByRole("button", { name: "personRegisterExit" }));
  await waitFor(() =>
    expect(enqueueLocalScan).toHaveBeenCalledWith(
      expect.objectContaining({ direction: "out" }),
      11,
    ),
  );
});

it.each([
  ["ios", 44],
  ["android", 56],
] as const)("centres the no-access pill on Back's line on %s (H22, #1935)", async (os, height) => {
  Platform.OS = os;
  mockSyncState.serverSnapshot = {
    people: [{ ...mockPerson, eventAccess: false, hasCapabilities: true }],
  };
  await renderMobile(<PersonOperationsScreen />);
  let row = (await screen.findByText("scannerNoEventAccess")).parent;
  while (row && StyleSheet.flatten(row.props.style)?.position !== "absolute") row = row.parent;
  expect(row).toHaveStyle({ top: testMetrics.insets.top, height, justifyContent: "center" });
});
