import { CAPABILITIES } from "@hackos/shared/capabilities";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";
import { mockScheduleMe } from "./schedule-list-mocks";

const mockPush = jest.fn();
const mockSetOptions = jest.fn();
const mockMac = jest.fn(() => false);

jest.mock("@/theme/apple-platform", () => ({ isIPadAppOnMac: () => mockMac() }));
jest.mock("@/components/glass-view", () => ({
  ...jest.requireActual("@/components/glass-view"),
  isRealLiquidGlassAvailable: () => mockMac(),
}));

jest.mock("expo-router", () => ({
  useScrollToTop: () => {},
  Link: require("./mock-link").makeLink((href: unknown) => mockPush(href)),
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
  useLocalSearchParams: () => ({}),
  useRouter: () => ({ push: mockPush, setParams: jest.fn() }),
}));
jest.mock("expo-router/stack", () => require("./toolbar-mock").stackWithToolbar());

jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    language: "en",
    t: (key: string) =>
      ({
        scheduleReminderOn: "Reminder on",
        scheduleReminderOff: "Reminder off",
        typeMeal: "Meal",
        typeOther: "Other",
      })[key] ?? key,
  }),
}));

import ScheduleScreen from "@/app/(tabs)/schedule";
import { apiFetch } from "@/lib/api";
import { formatEventTime } from "@/lib/event-time";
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
  mockScheduleMe.capabilities = [];
  mockApi();
});

describe("schedule management from the list (H59)", () => {
  /** The rows a screen reader can edit or delete. */
  const editableRows = () =>
    screen.root?.queryAll((node) =>
      node.props.accessibilityActions?.some(
        ({ name }: { name: string }) => name === "scheduleDelete",
      ),
    ) ?? [];

  it("offers adding, editing and deleting only to who may manage the schedule", async () => {
    const view = await renderMobile(<ScheduleScreen />);
    await screen.findByText("Check-in");
    expect(screen.queryByLabelText("scheduleAdd")).toBeNull();
    expect(editableRows()).toHaveLength(0);
    await view.unmount();

    mockScheduleMe.capabilities = [CAPABILITIES.SCHEDULE_MANAGE];
    await renderMobile(<ScheduleScreen />);
    await screen.findByText("Check-in");
    expect(screen.getByLabelText("scheduleAdd")).toBeTruthy();
    expect(editableRows()).toHaveLength(items.length);
  });

  it("deletes an entry only after the confirmation, and takes it off the list", async () => {
    mockScheduleMe.capabilities = [CAPABILITIES.SCHEDULE_MANAGE];
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await renderMobile(<ScheduleScreen />);
    await screen.findByText("Check-in");
    await fireEvent(editableRows()[1], "accessibilityAction", {
      nativeEvent: { actionName: "scheduleDelete" },
    });
    const deletes = () =>
      (apiFetch as jest.Mock).mock.calls.filter(([, init]) => init?.method === "DELETE");
    expect(deletes()).toHaveLength(0);

    mockApi([], [items[0]]);
    const confirm = alert.mock.calls[0]?.[2]?.find((button) => button.style === "destructive");
    await act(async () => confirm?.onPress?.());
    expect(deletes().map(([path]) => path)).toEqual(["/api/schedule/2"]);
    await waitFor(() => expect(screen.queryByText("Check-in")).toBeNull());
    expect(screen.getByText("Comida Sábado")).toBeTruthy();
    alert.mockRestore();
  });
});

describe("schedule list (#374)", () => {
  it("shows skeleton rows, not a spinner, while no stored agenda exists", async () => {
    (apiFetch as jest.Mock).mockImplementation(() => new Promise(() => {}));
    await renderMobile(<ScheduleScreen />);
    expect(await screen.findByTestId("schedule-skeleton")).toBeTruthy();
  });

  it("keeps repeated start times readable", async () => {
    mockApi([], [items[0], { ...items[1], startsAt: items[0].startsAt }]);
    await renderMobile(<ScheduleScreen />);
    await screen.findByText("Check-in");
    const time = formatEventTime(items[0].startsAt, "en", { hour: "2-digit", minute: "2-digit" });
    const labels = screen.getAllByText(time, { includeHiddenElements: true });
    expect(labels).toHaveLength(2);
    for (const label of labels) expect(label.props.adjustsFontSizeToFit).not.toBe(true);
  });

  it("leaves the description to the detail view", async () => {
    await renderMobile(<ScheduleScreen />);

    await screen.findByText("Check-in");
    expect(screen.queryByText(LONG_DESCRIPTION)).toBeNull();
    expect(screen.queryByText("Mesa 1")).toBeNull();
  });

  it("does not stretch a filled list past its content (H45)", async () => {
    await renderMobile(<ScheduleScreen />);
    await screen.findByText("Check-in");

    const [list] =
      screen.root?.queryAll((node) => node.props.contentContainerStyle !== undefined) ?? [];
    expect(list.props.contentContainerStyle).not.toHaveProperty("flexGrow");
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
