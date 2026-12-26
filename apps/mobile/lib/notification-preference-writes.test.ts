import { act, renderHook } from "@testing-library/react-native";
import type { NotificationPreferences } from "./notification-preferences";
import type { ScheduleItem } from "./schedule";

const mockApiFetch = jest.fn();
const mockShowFailure = jest.fn();
jest.mock("./api", () => ({ apiFetch: (...args: unknown[]) => mockApiFetch(...args) }));
jest.mock("./api-error-reason", () => ({ apiErrorText: (cause: Error) => cause.message }));
jest.mock("./show-failure", () => ({
  showFailure: (...args: unknown[]) => mockShowFailure(...args),
}));
jest.mock("./haptics", () => ({ haptic: jest.fn() }));
jest.mock("./i18n", () => {
  const mockLocale = { t: (key: string) => key };
  return { useLocale: () => mockLocale };
});
jest.mock("./me-context", () => {
  const mockMe = { me: { id: 7 } };
  return { useMeContext: () => mockMe };
});
jest.mock("./offline-cache", () => ({
  readCachedValue: jest.fn(async () => null),
  writeCachedValue: jest.fn(async () => undefined),
}));
jest.mock("./use-retry-on-reconnect", () => ({ useRetryOnReconnect: jest.fn() }));

import { withNotificationOverrides } from "./notification-preferences";
import { useNotificationPreferences } from "./use-notification-preferences";
import { useScheduleNotifications } from "./use-schedule-notifications";

type Outcome = "saved" | "refused";

/** What the API holds; each save waits for `answer` before it is applied or refused. */
let server: NotificationPreferences;
let waiting: Array<(outcome: Outcome) => void>;

const item = (id: number) => ({ id, type: "talk" }) as ScheduleItem;
// The third activity stays off, so the first two never turn into a switch for the whole kind.
const items = [item(1), item(2), item(3)];

const hooks = {
  settings: {
    render: async () => {
      const { result } = await renderHook(() => useNotificationPreferences());
      return {
        flipFirst: () => void result.current.toggle("announcements", "push", false),
        flipSecond: () => void result.current.toggle("challenges", "push", false),
        flipFirstBack: () => void result.current.toggle("announcements", "push", true),
        shown: () => [
          !result.current.enabledFor("announcements", "push"),
          !result.current.enabledFor("challenges", "push"),
        ],
        savingKey: () => result.current.savingKey,
      };
    },
    saved: () => [changed("announcements", false), changed("challenges", false)],
    firstKey: "announcements:push",
  },
  schedule: {
    render: async () => {
      const { result } = await renderHook(() => useScheduleNotifications(items));
      await act(async () => result.current.load());
      return {
        flipFirst: () => result.current.toggleEntry(items[0]),
        flipSecond: () => result.current.toggleEntry(items[1]),
        flipFirstBack: () => result.current.toggleEntry(items[0]),
        shown: () => [
          result.current.isEntrySubscribed(items[0]),
          result.current.isEntrySubscribed(items[1]),
        ],
        savingKey: () => result.current.savingKey,
      };
    },
    saved: () => [changed("schedule:1", true), changed("schedule:2", true)],
    firstKey: "schedule:1",
  },
};

function changed(category: string, enabled: boolean) {
  return server.overrides.some((row) => row.category === category && row.enabled === enabled);
}

const answer = (outcome: Outcome) => act(async () => waiting.shift()?.(outcome));

beforeEach(() => {
  server = {
    channels: ["in_app", "email", "push"],
    mandatoryCategories: [],
    emailOptInCategories: [],
    hasPushDevice: true,
    overrides: [],
  };
  waiting = [];
  mockShowFailure.mockReset();
  mockApiFetch.mockReset().mockImplementation(async (_path: string, init?: { body?: string }) => {
    if (!init) return server;
    const outcome = await new Promise<Outcome>((resolve) => waiting.push(resolve));
    if (outcome === "refused") throw new Error("refused");
    server = withNotificationOverrides(server, JSON.parse(init.body ?? "").preferences);
    return server;
  });
});

describe.each(["settings", "schedule"] as const)("quick changes in %s (H51, H59)", (name) => {
  const { render, saved, firstKey } = hooks[name];

  it.each<[Outcome, Outcome]>([
    ["refused", "saved"],
    ["refused", "refused"],
    ["saved", "refused"],
    ["saved", "saved"],
  ])("shows what the server holds when the first is %s and the second %s", async (...outcomes) => {
    const screen = await render();
    await act(async () => {
      screen.flipFirst();
      screen.flipSecond();
    });
    expect(screen.shown()).toEqual([true, true]);
    expect(screen.savingKey()).toBe(firstKey);

    await answer(outcomes[0]);
    expect(screen.shown()).toEqual([outcomes[0] === "saved", true]);
    await answer(outcomes[1]);

    const held = outcomes.map((outcome) => outcome === "saved");
    expect(saved()).toEqual(held);
    expect(screen.shown()).toEqual(held);
    expect(screen.savingKey()).toBeNull();
    expect(mockShowFailure).toHaveBeenCalledTimes(held.filter((ok) => !ok).length);
  });

  it("applies the same change again on Retry, over what changed since", async () => {
    const screen = await render();
    await act(async () => {
      screen.flipFirst();
      screen.flipSecond();
    });
    await answer("refused");
    await answer("saved");

    await act(async () => mockShowFailure.mock.calls[0][2]());
    expect(screen.shown()).toEqual([true, true]);
    await answer("saved");

    expect(saved()).toEqual([true, true]);
    expect(screen.shown()).toEqual([true, true]);
  });

  it("keeps the last choice when the same switch is flipped twice and the first save fails", async () => {
    const screen = await render();
    await act(async () => {
      screen.flipFirst();
      screen.flipFirstBack();
    });
    expect(screen.shown()).toEqual([false, false]);
    await answer("refused");
    await answer("saved");

    expect(saved()).toEqual([false, false]);
    expect(screen.shown()).toEqual([false, false]);
  });
});

it("replaces only the choice of that category and channel (H51)", () => {
  const row = (category: string, channel: "push" | "email", enabled: boolean) => ({
    category,
    channel,
    enabled,
  });
  const prefs = {
    ...server,
    overrides: [row("a", "email", true), row("b", "push", true), row("a", "push", true)],
  };
  expect(withNotificationOverrides(prefs, [row("a", "push", false)]).overrides).toEqual([
    row("a", "email", true),
    row("b", "push", true),
    row("a", "push", false),
  ]);
});
