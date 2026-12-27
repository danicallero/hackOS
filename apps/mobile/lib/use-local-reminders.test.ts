import { act, renderHook } from "@testing-library/react-native";
import { AppState } from "react-native";

const mockSync = jest.fn();
const mockClear = jest.fn();
const mockStream: { refresh?: () => void; enabled?: boolean } = {};
const mockServer: { notify?: () => void } = {};
const mockLocale = { language: "en", t: (key: string) => key };
jest.mock("./local-reminders", () => ({
  syncLocalReminders: (options: unknown) => mockSync(options),
  clearLocalReminders: () => mockClear(),
}));
jest.mock("./i18n", () => ({ useLocale: () => ({ ...mockLocale }) }));
jest.mock("./server-events", () => ({
  subscribeToServerEvent: (_type: string, listener: () => void) => {
    mockServer.notify = listener;
    return () => {
      mockServer.notify = undefined;
    };
  },
}));
jest.mock("./use-stream-refresh", () => ({
  useStreamRefresh: (refresh: () => void, { enabled }: { enabled: boolean }) =>
    Object.assign(mockStream, { refresh, enabled }),
}));

import { emitNotificationPreferenceChange } from "./notification-events";
import { notifySignOut } from "./sign-out-events";
import { useLocalReminders } from "./use-local-reminders";

type Props = { userId: number | null; enabled: boolean };
let foreground: (state: string) => void;
const settle = () => act(async () => jest.advanceTimersByTime(1_000));
const syncedFor = () => mockSync.mock.calls.map(([{ userId, language }]) => [userId, language]);
const start = (props: Props) =>
  renderHook((next: Props) => useLocalReminders(next), { initialProps: props });

beforeEach(() => {
  jest.useFakeTimers();
  mockSync.mockReset();
  mockClear.mockReset();
  mockLocale.language = "en";
  jest.spyOn(AppState, "addEventListener").mockImplementation((_event, listener) => {
    foreground = listener as (state: string) => void;
    return { remove: jest.fn() } as never;
  });
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("reminders kept on the phone (H51, H59)", () => {
  it("syncs at start and once for a burst of changes, whatever they come from", async () => {
    await start({ userId: 1, enabled: true });
    await settle();
    expect(syncedFor()).toEqual([[1, "en"]]);

    await act(async () => {
      foreground("active");
      mockServer.notify?.();
      mockStream.refresh?.();
      emitNotificationPreferenceChange({ channels: [], mandatoryCategories: [], overrides: [] });
    });
    await settle();
    expect(mockSync).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["coming back to the app", () => foreground("active")],
    ["a change on another device", () => mockServer.notify?.()],
    ["a schedule change", () => mockStream.refresh?.()],
    [
      "a change made here",
      () =>
        emitNotificationPreferenceChange({ channels: [], mandatoryCategories: [], overrides: [] }),
    ],
  ])("syncs after %s", async (_name, change) => {
    await start({ userId: 1, enabled: true });
    await settle();
    await act(async () => change());
    await settle();
    expect(mockSync).toHaveBeenCalledTimes(2);
  });

  it("writes only the reminders of whoever is signed in when it runs", async () => {
    const { rerender } = await start({ userId: 1, enabled: true });
    await rerender({ userId: 2, enabled: true });
    await settle();
    expect(syncedFor()).toEqual([[2, "en"]]);

    mockLocale.language = "gl";
    await rerender({ userId: 2, enabled: true });
    await settle();
    expect(syncedFor()).toEqual([
      [2, "en"],
      [2, "gl"],
    ]);

    await act(async () => foreground("active"));
    await rerender({ userId: null, enabled: true });
    await settle();
    expect(mockSync).toHaveBeenCalledTimes(2);
  });

  it("does nothing while turned off", async () => {
    await start({ userId: 1, enabled: false });
    await settle();
    expect(mockSync).not.toHaveBeenCalled();
    expect(mockStream.enabled).toBe(false);
  });

  it("clears them at sign-out", async () => {
    await start({ userId: 1, enabled: true });
    await notifySignOut();
    expect(mockClear).toHaveBeenCalledTimes(1);
  });
});
