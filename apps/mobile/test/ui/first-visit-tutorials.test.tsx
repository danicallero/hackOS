import { act, renderHook, screen, userEvent } from "@testing-library/react-native";

const mockStatusBar = jest.fn((_props: { style: string }) => null);
jest.mock("expo-status-bar", () => ({
  StatusBar: (props: { style: string }) => mockStatusBar(props),
}));
jest.mock("expo-router", () => ({ Link: () => null }));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/lib/api", () => ({ apiFetch: jest.fn(), getCurrentSessionCookie: () => "" }));
jest.mock("@/lib/haptics", () => require("./haptics-mock").hapticsMock());
jest.mock("@/lib/use-nfc-supported", () => ({ useNfcSupported: () => true }));
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#171717" }) }));
const mockSeenFlags = new Map<string, string>();
jest.mock("expo-secure-store", () => ({
  getItemAsync: async (key: string) => mockSeenFlags.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void mockSeenFlags.set(key, value),
  deleteItemAsync: async (key: string) => void mockSeenFlags.delete(key),
}));

import { ContactsTutorial } from "@/components/contacts-tutorial";
import { ProfileVisibilityTutorial } from "@/components/profile-visibility-tutorial";
import { resetCoachMarks } from "@/lib/coach-mark";
import {
  setNotificationPermissionGate,
  setNotificationQuestionSettled,
} from "@/lib/notification-permission-gate";
import { TUTORIAL_SETTLE_MS, useFirstVisitTutorial } from "@/lib/use-first-visit-tutorial";
import { renderMobile } from "./render";

const press = (name: string) => userEvent.setup().press(screen.getByRole("button", { name }));

describe("profile visibility tutorial (#934)", () => {
  it("shows the same field with its eye in both states, named in words", async () => {
    const onDismiss = jest.fn();
    await renderMobile(<ProfileVisibilityTutorial visible onDismiss={onDismiss} />);
    expect(screen.getByText("You choose what people see")).toBeTruthy();
    const shown = screen.getByRole("switch", { name: "Project, Visible" });
    const hidden = screen.getByRole("switch", { name: "Project, Hidden" });
    expect(shown.props.accessibilityState.checked).toBe(true);
    expect(hidden.props.accessibilityState.checked).toBe(false);
    // A single step has nothing to skip to.
    expect(screen.queryByRole("button", { name: "Skip" })).toBeNull();
    await press("Done");
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe("contacts tutorial (#935)", () => {
  it("walks scanning, the shared profile and collecting companies with the real controls", async () => {
    const onDismiss = jest.fn();
    await renderMobile(<ContactsTutorial visible onDismiss={onDismiss} />);
    // Its wash is dark in both appearances (H55, #2067).
    expect(mockStatusBar).toHaveBeenLastCalledWith({ style: "light" });
    expect(screen.getByText(/If you both share your profile/)).toBeTruthy();
    expect(screen.getByText("Only people who share their profile are saved.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Scan with NFC" })).toBeTruthy();

    await press("Next");
    expect(screen.getByText("See their profile")).toBeTruthy();
    expect(screen.getByLabelText("Ada")).toBeTruthy();

    await press("Next");
    expect(screen.getByText("Collect companies")).toBeTruthy();
    expect(screen.getByLabelText("2 of 3 companies collected")).toBeTruthy();
    await press("Done");
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("can be skipped from the first step", async () => {
    const onDismiss = jest.fn();
    await renderMobile(<ContactsTutorial visible onDismiss={onDismiss} />);
    await press("Skip");
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe("opening a tutorial by itself (#934, #935)", () => {
  const settle = () => act(async () => jest.advanceTimersByTimeAsync(TUTORIAL_SETTLE_MS));
  const visit = (props = { ready: true, interrupted: false }) =>
    renderHook(
      (next: { ready: boolean; interrupted: boolean }) =>
        useFirstVisitTutorial({ name: "contacts", userId: 1, ...next }),
      { initialProps: props },
    );

  beforeEach(() => {
    jest.useFakeTimers();
    mockSeenFlags.clear();
    setNotificationPermissionGate("free");
    setNotificationQuestionSettled(true);
  });
  afterEach(() => jest.useRealTimers());

  it("opens once, and again only on request or after signing out", async () => {
    const first = await visit();
    await settle();
    expect(first.result.current.visible).toBe(true);
    await act(async () => first.result.current.dismiss());
    expect(first.result.current.visible).toBe(false);
    await act(async () => first.result.current.show());
    expect(first.result.current.visible).toBe(true);
    await first.unmount();

    const second = await visit();
    await settle();
    expect(second.result.current.visible).toBe(false);
    await second.unmount();

    await resetCoachMarks();
    const afterSignOut = await visit();
    await settle();
    expect(afterSignOut.result.current.visible).toBe(true);
  });

  it("waits for the onboarding journey and the notification question", async () => {
    setNotificationPermissionGate("unknown");
    setNotificationQuestionSettled(false);
    const { result } = await visit();
    await settle();
    expect(result.current.visible).toBe(false);
    await act(async () => setNotificationPermissionGate("free"));
    await settle();
    expect(result.current.visible).toBe(false);
    await act(async () => setNotificationQuestionSettled(true));
    await settle();
    expect(result.current.visible).toBe(true);
  });

  it("gives way to another overlay and returns later, since nobody finished it", async () => {
    const { result, rerender } = await visit();
    await settle();
    await rerender({ ready: true, interrupted: true });
    expect(result.current.visible).toBe(false);
    await settle();
    expect(result.current.visible).toBe(false);
    await rerender({ ready: true, interrupted: false });
    expect(result.current.visible).toBe(false);
    await settle();
    expect(result.current.visible).toBe(true);
  });

  it("stays closed until the screen shows what it explains", async () => {
    const { result, rerender } = await visit({ ready: false, interrupted: false });
    await settle();
    expect(result.current.visible).toBe(false);
    await rerender({ ready: true, interrupted: false });
    await settle();
    expect(result.current.visible).toBe(true);
  });
});
