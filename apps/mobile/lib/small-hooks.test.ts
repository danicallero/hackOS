import { act, renderHook, waitFor } from "@testing-library/react-native";

const mockApiFetch = jest.fn();
const mockAlert = jest.fn();
const mockDispatch = jest.fn();
const mockIsSupported = jest.fn();
const mockStorage = new Map<string, string>();
const mockGuard: { blocked?: boolean; leave?: (event: { data: { action: string } }) => void } = {};
jest.mock("@/lib/api", () => ({ apiFetch: (...args: unknown[]) => mockApiFetch(...args) }));
jest.mock("./alert", () => ({ alert: (...args: unknown[]) => mockAlert(...args) }));
jest.mock("./i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
jest.mock("expo-router", () => ({ useNavigation: () => ({ dispatch: mockDispatch }) }));
jest.mock("expo-router/react-navigation", () => ({
  usePreventRemove: (blocked: boolean, leave: typeof mockGuard.leave) =>
    Object.assign(mockGuard, { blocked, leave }),
}));
jest.mock("react-native-nfc-manager", () => ({
  __esModule: true,
  default: { isSupported: () => mockIsSupported() },
}));
jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: async (key: string) => mockStorage.get(key) ?? null,
    setItem: async (key: string, value: string) => void mockStorage.set(key, value),
  },
}));

import {
  seedChallengeSelection,
  setChallengeSelection,
  useChallengeSelection,
} from "./help-challenge-selection";
import { markDeviceStep, readDeviceSteps } from "./onboarding-device";
import { useHelpDraftGuard } from "./use-help-draft-guard";
import { useNfcSupportStatus } from "./use-nfc-supported";
import { useRsvpAttending } from "./use-rsvp-attending";

beforeEach(() => {
  for (const mock of [mockApiFetch, mockAlert, mockDispatch, mockIsSupported]) mock.mockReset();
  mockStorage.clear();
});

describe("leaving a help form (H61, H64)", () => {
  it.each([
    [false, false, false],
    [true, false, true],
    [false, true, true],
  ])("with changes %s and saving %s, is held back: %s", async (dirty, busy, blocked) => {
    await renderHook(() => useHelpDraftGuard(dirty, busy));
    expect(mockGuard.blocked).toBe(blocked);
  });

  it("asks first, and leaves only on Discard", async () => {
    await renderHook(() => useHelpDraftGuard(true, false));
    mockGuard.leave?.({ data: { action: "back" } });
    expect(mockDispatch).not.toHaveBeenCalled();
    const [cancel, discard] = mockAlert.mock.calls[0][2];
    expect(cancel.onPress).toBeUndefined();
    discard.onPress();
    expect(mockDispatch).toHaveBeenCalledWith("back");
  });

  it("does not ask while the form is being sent", async () => {
    await renderHook(() => useHelpDraftGuard(true, true));
    mockGuard.leave?.({ data: { action: "back" } });
    expect(mockAlert).not.toHaveBeenCalled();
  });
});

describe("people attending an activity (H59)", () => {
  type Props = { enabled: boolean; revision: number };
  const start = (props: Props) =>
    renderHook((next: Props) => useRsvpAttending("3", next.enabled, next.revision), {
      initialProps: props,
    });

  it("counts them, again after a change, and forgets them when turned off", async () => {
    mockApiFetch.mockResolvedValueOnce({ enabled: true, counts: { attending: 12 } });
    mockApiFetch.mockResolvedValueOnce({ enabled: true, counts: { attending: 13 } });
    const { result, rerender } = await start({ enabled: true, revision: 1 });
    expect(mockApiFetch).toHaveBeenCalledWith("/api/schedule/3/rsvp");
    expect(result.current.count).toBe(12);
    await rerender({ enabled: true, revision: 2 });
    await waitFor(() => expect(result.current.count).toBe(13));
    await rerender({ enabled: false, revision: 2 });
    expect(result.current.count).toBeNull();
    expect(mockApiFetch).toHaveBeenCalledTimes(2);
  });

  it("has no number when the activity asks nobody, and reports a failed read", async () => {
    mockApiFetch.mockResolvedValueOnce({ enabled: false, counts: { attending: 12 } });
    const { result } = await start({ enabled: true, revision: 1 });
    expect(result.current.count).toBeNull();
    expect(result.current.error).toBeNull();
    mockApiFetch.mockRejectedValueOnce(new Error("down"));
    await act(() => result.current.load());
    expect(result.current.error?.message).toBe("down");
  });
});

it.each([
  ["supported", () => Promise.resolve(true)],
  ["unsupported", () => Promise.resolve(false)],
  ["unsupported", () => Promise.reject(new Error("no NFC module"))],
])("NFC is %s only once the phone says so (H22)", async (status, answer) => {
  mockIsSupported.mockImplementationOnce(answer);
  const seen: string[] = [];
  await renderHook(() => seen.push(useNfcSupportStatus()));
  expect(seen[0]).toBe("checking");
  expect(seen.at(-1)).toBe(status);
});

it("remembers each finished step once, per account (H4)", async () => {
  await markDeviceStep(1, "notifications");
  await markDeviceStep(1, "notifications");
  await markDeviceStep(1, "dietary_review");
  expect(await readDeviceSteps(1)).toEqual(["notifications", "dietary_review"]);
  expect(await readDeviceSteps(2)).toEqual([]);
});

it("the challenge chosen in the sheet reaches the form that opened it (H65)", async () => {
  const challenge = (id: number) => ({ id, name: `Challenge ${id}` }) as never;
  seedChallengeSelection(challenge(1));
  const { result } = await renderHook(() => useChallengeSelection());
  expect(result.current.selected).toEqual(challenge(1));
  await act(async () => setChallengeSelection(challenge(2)));
  expect(result.current.selected).toEqual(challenge(2));
  await act(async () => seedChallengeSelection(null));
  expect(result.current.selected).toBeNull();
});
