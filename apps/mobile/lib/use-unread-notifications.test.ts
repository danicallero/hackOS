import { act, renderHook } from "@testing-library/react-native";
import { AppState } from "react-native";

const mockApiFetch = jest.fn();
let mockMe: { id: number } | null;
const mockServer: { notify?: () => void } = {};
jest.mock("./api", () => ({ apiFetch: (...args: unknown[]) => mockApiFetch(...args) }));
jest.mock("./me-context", () => ({ useMeContext: () => ({ me: mockMe }) }));
jest.mock("./server-events", () => ({
  subscribeToServerEvent: (_type: string, listener: () => void) => {
    mockServer.notify = listener;
    return () => {
      mockServer.notify = undefined;
    };
  },
}));

import { emitNotificationChange } from "./notification-events";
import { useUnreadNotificationCount } from "./use-unread-notifications";

const total = (value: number) => mockApiFetch.mockResolvedValueOnce({ total: value });
let foreground: (state: string) => void;

beforeEach(() => {
  mockMe = { id: 1 };
  mockApiFetch.mockReset().mockRejectedValue(new Error("offline"));
  jest.spyOn(AppState, "addEventListener").mockImplementation((_event, listener) => {
    foreground = listener as (state: string) => void;
    return { remove: jest.fn() } as never;
  });
});
afterEach(() => jest.restoreAllMocks());

describe("unread count of the bell (H51)", () => {
  it("follows changes made here, elsewhere and while away, and keeps it if a read fails", async () => {
    total(3);
    const { result } = await renderHook(() => useUnreadNotificationCount());
    expect(result.current).toBe(3);
    total(2);
    await act(async () => emitNotificationChange());
    expect(result.current).toBe(2);
    total(4);
    await act(async () => mockServer.notify?.());
    expect(result.current).toBe(4);
    total(5);
    await act(async () => foreground("active"));
    expect(result.current).toBe(5);
    await act(async () => foreground("active"));
    expect(result.current).toBe(5);
    expect(mockApiFetch).toHaveBeenCalledTimes(5);
  });

  it("is zero, without reading or listening, once signed out", async () => {
    total(3);
    const { result, rerender } = await renderHook(() => useUnreadNotificationCount());
    mockMe = null;
    await rerender(undefined);
    expect(result.current).toBe(0);
    await act(async () => emitNotificationChange());
    expect(mockServer.notify).toBeUndefined();
    expect(mockApiFetch).toHaveBeenCalledTimes(1);
  });

  it("never shows the count of the account before, even if its answer arrives late", async () => {
    let answerFirst: (value: { total: number }) => void = () => {};
    mockApiFetch.mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)));
    const { result, rerender } = await renderHook(() => useUnreadNotificationCount());
    mockMe = { id: 2 };
    total(1);
    await rerender(undefined);
    await act(async () => answerFirst({ total: 9 }));
    expect(result.current).toBe(1);

    mockMe = { id: 3 };
    await rerender(undefined);
    expect(result.current).toBe(0);
  });
});
