import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

const mockPush = jest.fn();
const mockSetOptions = jest.fn();
const mockMac = jest.fn(() => false);

jest.mock("@/lib/apple-platform", () => ({ isIPadAppOnMac: () => mockMac() }));
jest.mock("@/components/glass-view", () => ({
  ...jest.requireActual("@/components/glass-view"),
  isRealLiquidGlassAvailable: () => mockMac(),
}));

jest.mock("@/lib/use-unread-notifications", () => ({ useUnreadNotificationCount: () => 0 }));
jest.mock("expo-router", () => ({
  // Focus is always on in these tests, so run the effect on mount.
  useFocusEffect: (callback: () => undefined | (() => void)) => {
    const { useEffect } = jest.requireActual("react");
    useEffect(callback, [callback]);
  },
  useNavigation: () => ({
    addListener: () => () => {},
    isFocused: () => true,
    setOptions: mockSetOptions,
  }),
  useRouter: () => ({ push: mockPush }),
}));
jest.mock("expo-router/stack", () => {
  const Toolbar = Object.assign(({ children }: { children?: unknown }) => children ?? null, {
    Button: ({
      accessibilityLabel,
      onPress,
    }: {
      accessibilityLabel: string;
      onPress: () => void;
    }) => {
      const { Pressable } = jest.requireActual("react-native");
      return (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          onPress={onPress}
        />
      );
    },
    View: ({ children }: { children?: unknown }) => children ?? null,
  });
  return { __esModule: true, default: { Screen: () => null, Toolbar } };
});

jest.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {},
  apiFetch: jest.fn(),
}));
jest.mock("@/lib/me-context", () => ({
  useMeContext: () => ({ me: { id: 1, capabilities: [] } }),
}));
jest.mock("@/lib/use-android-top-inset", () => ({ useAndroidTopInset: () => 0 }));
jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    language: "en",
    t: (key: string) =>
      ({
        scheduleReminderOn: "Reminder on",
        scheduleReminderOff: "Reminder off",
        scheduleMentorOnlyBadge: "Mentors only",
        scheduleSponsorOnlyBadge: "Sponsors only",
        typeMeal: "Meal",
        typeOther: "Other",
      })[key] ?? key,
  }),
}));
jest.mock("@/theme/colors", () => ({
  colors: {
    accent: "#007aff",
    background: "#f5f5f7",
    label: "#171717",
    secondaryLabel: "#5f6368",
    separator: "#d1d1d6",
    surface: "#ffffff",
    tertiaryLabel: "#7c7c80",
  },
}));

import ScheduleScreen from "@/app/(tabs)/schedule";
import { apiFetch } from "@/lib/api";
import { renderMobile } from "./render";

const LONG_DESCRIPTION =
  "Comida del sábado en el hall principal: turnos de 30 minutos por equipo, con opciones vegetarianas y sin gluten disponibles en la barra del fondo.";

const items = [
  {
    id: 1,
    title: "Comida Sábado",
    description: LONG_DESCRIPTION,
    location: "Hall",
    audiences: [],
    type: "meal",
    startsAt: "2026-07-04T12:00:00.000Z",
    endsAt: "2026-07-04T13:00:00.000Z",
  },
  {
    id: 2,
    title: "Check-in",
    description: "Mesa 1",
    location: null,
    audiences: [],
    type: "other",
    startsAt: "2026-07-04T15:00:00.000Z",
    endsAt: "2026-07-04T15:30:00.000Z",
  },
];

const emptyPreferences = { channels: ["push"], mandatoryCategories: [], overrides: [] };

/** Stands in for the server: a PUT persists the override the next GET returns. */
function mockApi(
  initial: { category: string; channel: string; enabled: boolean }[] = [],
  scheduleItems = items,
) {
  let overrides = initial;
  (apiFetch as jest.Mock).mockImplementation(
    (path: string, init?: { method?: string; body?: string }) => {
      if (path === "/api/public/activities") return Promise.resolve({ items: scheduleItems });
      if (path === "/api/me/notification-preferences") {
        if (init?.method === "PUT") overrides = JSON.parse(init.body ?? "{}").preferences;
        return Promise.resolve({ ...emptyPreferences, overrides });
      }
      return Promise.resolve({});
    },
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockMac.mockReturnValue(false);
  mockApi();
});

describe("schedule list (#374)", () => {
  it("clamps a long description instead of expanding in place", async () => {
    await renderMobile(<ScheduleScreen />);

    await screen.findByText(LONG_DESCRIPTION);
    expect(screen.getByText(LONG_DESCRIPTION).props.numberOfLines).toBe(2);
    // There's no in-list expand affordance anymore — the whole card opens the detail view.
    expect(screen.queryByLabelText("Show more")).toBeNull();
  });

  it("keeps the type label centered in its metadata row", async () => {
    await renderMobile(<ScheduleScreen />);

    const pill = await screen.findByText("Meal");
    const style = StyleSheet.flatten(pill.props.style);
    expect(style.alignSelf).toBe("center");
  });

  it("leaves a short description unclamped", async () => {
    await renderMobile(<ScheduleScreen />);

    await screen.findByText("Check-in");
    expect(screen.getByText("Mesa 1").props.numberOfLines).toBeUndefined();
  });

  it("keeps a midnight meridiem on one line in the timeline gutter", async () => {
    const midnightItems = [
      {
        ...items[0],
        startsAt: "2026-07-04T00:00:00",
        endsAt: "2026-07-04T01:00:00",
      },
    ];
    mockApi([], midnightItems);

    await renderMobile(<ScheduleScreen />);

    const midnight = await screen.findByText("12:00 AM", { includeHiddenElements: true });
    expect(midnight.props.numberOfLines).toBe(1);
  });

  it("marks activities restricted to sponsors or mentors", async () => {
    const restrictedItems = [
      { ...items[0], audiences: ["sponsor"], id: 3, title: "Sponsor reception" },
      { ...items[1], audiences: ["mentor"], id: 4, title: "Mentor briefing" },
    ];
    (apiFetch as jest.Mock).mockImplementation(
      (path: string, _init?: { method?: string; body?: string }) => {
        if (path === "/api/public/activities") return Promise.resolve({ items: restrictedItems });
        if (path === "/api/me/notification-preferences") {
          return Promise.resolve({ ...emptyPreferences, overrides: [] });
        }
        return Promise.resolve({});
      },
    );

    await renderMobile(<ScheduleScreen />);

    expect(await screen.findByText("Sponsors only")).toBeTruthy();
    expect(screen.getByText("Mentors only")).toBeTruthy();
  });

  it("toggles the reminder straight from the list without opening the detail view", async () => {
    await renderMobile(<ScheduleScreen />);

    const bells = await screen.findAllByLabelText("Reminder off");
    const preferenceGetsBefore = (apiFetch as jest.Mock).mock.calls.filter(
      (call) => call[0] === "/api/me/notification-preferences" && call[1]?.method !== "PUT",
    ).length;
    fireEvent.press(bells[0]);

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/api/me/notification-preferences",
        expect.objectContaining({ method: "PUT" }),
      ),
    );
    const puts = (apiFetch as jest.Mock).mock.calls.filter((call) => call[1]?.method === "PUT");
    expect(puts).toHaveLength(1);
    expect(
      (apiFetch as jest.Mock).mock.calls.filter(
        (call) => call[0] === "/api/me/notification-preferences" && call[1]?.method !== "PUT",
      ),
    ).toHaveLength(preferenceGetsBefore);
    expect(JSON.parse(puts[0][1].body)).toEqual({
      preferences: [
        { category: "schedule:1", channel: "push", enabled: true },
        { category: "schedule:type:meal", channel: "push", enabled: true },
      ],
    });
    expect(await screen.findByLabelText("Reminder on")).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("serializes rapid reminder taps and leaves the final intent visible", async () => {
    await renderMobile(<ScheduleScreen />);

    const bells = await screen.findAllByLabelText("Reminder off");
    await act(async () => {
      fireEvent.press(bells[0]);
      fireEvent.press(bells[0]);
      await Promise.resolve();
    });

    await waitFor(() => {
      const puts = (apiFetch as jest.Mock).mock.calls.filter((call) => call[1]?.method === "PUT");
      expect(puts).toHaveLength(2);
      expect(JSON.parse(puts[1][1].body)).toEqual({
        preferences: [{ category: "schedule:1", channel: "push", enabled: false }],
      });
    });
    await waitFor(() => expect(screen.getAllByLabelText("Reminder off")).toHaveLength(2));
  });
});

it("opens and cancels Mac search without installing a native search controller", async () => {
  mockMac.mockReturnValue(true);
  await renderMobile(<ScheduleScreen />);
  await screen.findByText("Check-in");

  const openSearch = () => fireEvent.press(screen.getByRole("button", { name: "scheduleSearch" }));
  await openSearch();
  await fireEvent.changeText(screen.getByPlaceholderText("scheduleSearchPlaceholder"), "check-in");
  expect(screen.queryByText("Comida Sábado")).toBeNull();
  expect(screen.getByText("Check-in")).toBeTruthy();

  await fireEvent.press(screen.getByRole("button", { name: "cancel" }));
  expect(screen.queryByPlaceholderText("scheduleSearchPlaceholder")).toBeNull();
  expect(screen.getByText("Comida Sábado")).toBeTruthy();
  await openSearch();
  expect(screen.getByPlaceholderText("scheduleSearchPlaceholder").props.value).toBe("");
  expect(mockSetOptions).toHaveBeenCalled();
  expect(
    mockSetOptions.mock.calls.every(([options]) => options.headerSearchBarOptions === undefined),
  ).toBe(true);
});
