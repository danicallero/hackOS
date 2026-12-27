import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import { Dimensions, StyleSheet } from "react-native";

// H59, H7: the RSVP and food pages opened from Account.

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockApiFetch = jest.fn();
const mockCache = new Map<string, { data: unknown; updatedAt: string }>();

const baseMe = {
  id: 7,
  email: "sponsor@example.com",
  emailVerified: true,
  name: "Grace",
  surname: "Hopper",
  image: null,
  dni: null,
  badgeId: null,
  language: "en",
  foodIntolerances: [] as number[],
  foodIntoleranceNotes: null as string | null,
  shirtSize: null,
  notes: null,
  accountState: "active" as const,
  removal: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  visibleRoleName: "sponsor",
  hasEventAccess: true,
  hasQueueItems: false,
  capabilities: [] as string[],
  dietaryConfirmedAt: null as string | null,
  profileLocked: false,
  dietaryLocked: false,
  isSponsorRep: true,
};
const mockMeContext = {
  me: { ...baseMe },
  loading: false,
  error: null,
  offline: false,
  staleSince: null,
  refetch: jest.fn().mockResolvedValue(undefined),
};

jest.mock("@/components/app-menu", () => ({
  ...jest.requireActual("@/components/app-menu"),
  MenuView: ({ children }: { children: unknown }) => children,
}));
jest.mock("expo-router", () => ({
  useIsFocused: () => true,
  useNavigation: () => ({ setOptions: jest.fn() }),
  useLocalSearchParams: () => ({}),
  useFocusEffect: (effect: () => void) => require("react").useEffect(effect, [effect]),
  useRouter: () => ({ push: mockPush, back: mockBack, replace: jest.fn() }),
  useScrollToTop: jest.fn(),
}));
jest.mock("@/components/native-ui", () => {
  const ReactLib = require("react");
  const Native = require("react-native");
  return {
    ...require("./native-ui-mocks").nativeUi,
    FieldRow: jest.requireActual("@/components/native-ui").FieldRow,
    FieldInput: jest.requireActual("@/components/native-ui").FieldInput,
    ToggleRow: ({
      label,
      value,
      disabled,
      onChange,
    }: {
      label: string;
      value: boolean;
      disabled?: boolean;
      onChange: (value: boolean) => void;
    }) =>
      ReactLib.createElement(Native.Switch, {
        accessibilityLabel: label,
        disabled,
        onValueChange: onChange,
        value,
      }),
  };
});
jest.mock("@/components/RequestFeedback", () => {
  const ReactLib = require("react");
  const Native = require("react-native");
  return {
    RequestFeedback: ({
      error,
      message,
      onRetry,
    }: {
      error?: Error | null;
      message?: string;
      onRetry?: () => void;
    }) =>
      error
        ? ReactLib.createElement(
            Native.View,
            null,
            ReactLib.createElement(Native.Text, null, message ?? error.message),
            onRetry
              ? ReactLib.createElement(
                  Native.Pressable,
                  { accessibilityLabel: "retry", accessibilityRole: "button", onPress: onRetry },
                  ReactLib.createElement(Native.Text, null, "retry"),
                )
              : null,
          )
        : null,
  };
});
jest.mock("@/components/account-wallet", () => ({
  AccountWalletButton: () => null,
  WalletReveal: () => null,
  useAccountWallet: () => ({}),
}));
jest.mock("@/components/stale-data-banner", () => ({ StaleDataBanner: () => null }));
jest.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {},
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));
jest.mock("@/lib/api-mode", () => ({
  useApiMode: () => ({ mode: "production", setMode: jest.fn() }),
}));
jest.mock("@/lib/app-version", () => ({ appVersionLabel: "1.0.0" }));
jest.mock("@/lib/auth-client", () => ({ forceLocalSignOut: jest.fn(), signOut: jest.fn() }));
jest.mock("@/lib/haptics", () => require("./haptics-mock").hapticsMock());
jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    language: "en",
    t: (key: string, values?: { when?: string }) => (values?.when ? `${key} ${values.when}` : key),
  }),
}));
jest.mock("@/lib/me-context", () => ({ useMeContext: () => mockMeContext }));
jest.mock("@/lib/offline-cache", () => ({
  readCachedValue: async (key: string) => mockCache.get(key) ?? null,
  writeCachedValue: async (key: string, data: unknown) => {
    mockCache.set(key, { data, updatedAt: "2026-10-10T08:00:00.000Z" });
  },
}));
jest.mock("@/lib/role-filters", () => ({ roleDisplayName: (role: string) => role }));
jest.mock("@/lib/router-tabs-inset", () => ({
  useRouterTabBarBottomInset: () => 0,
  useRouterTabBarScrollBottomInset: () => 0,
}));
jest.mock("@/lib/scanner-db", () => ({ wipeAttendanceRoster: jest.fn() }));
jest.mock("@/lib/use-android-top-inset", () => ({ useAndroidTopInset: () => 0 }));
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#000000" }) }));
jest.mock("@/lib/use-retry-on-reconnect", () => ({ useRetryOnReconnect: jest.fn() }));

import AccountScreen from "@/components/account-screen";
import DietaryScreen from "@/components/dietary-screen";
import { ErrorToastHost } from "@/components/error-toast-host";
import RsvpsScreen from "@/components/rsvps-screen";
import { resetErrorToast } from "@/lib/error-toast";
import { setEventTimeZone } from "@/lib/event-time";
import { haptic } from "@/lib/haptics";
import { renderMobile } from "./render";

const lunch = {
  activityId: 11,
  name: "Lunch",
  description: null,
  date: "2030-10-17T11:30:00.000Z",
  closesAt: "2030-10-16T11:30:00.000Z",
  location: null,
  answer: null,
  locked: false,
  isMeal: true,
};
const dinner = { ...lunch, activityId: 12, name: "Dinner", answer: "yes", locked: true };
const workshop = { ...lunch, activityId: 13, name: "Workshop", isMeal: false };
const plan = { items: [lunch, dinner, workshop] };
const intolerances = [{ id: 3, label: { en: "Gluten", es: "Gluten", gl: "Glute" } }];

function routeApi(overrides: Record<string, (init?: RequestInit) => unknown> = {}) {
  mockApiFetch.mockImplementation(async (path: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${path}`;
    if (overrides[key]) return overrides[key](init);
    if (path === "/api/public/food-intolerances") return { intolerances };
    if (key === "GET /api/me/rsvps") return plan;
    if (key === "PUT /api/me/rsvps") return plan;
    if (key === "PATCH /api/me") return {};
    throw new Error(`unexpected ${key}`);
  });
}

function bodyOf(method: string, path: string) {
  const call = mockApiFetch.mock.calls.find(
    ([callPath, init]) => callPath === path && init?.method === method,
  );
  return call ? JSON.parse(call[1].body) : undefined;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCache.clear();
  mockMeContext.me = { ...baseMe };
  mockMeContext.offline = false;
  resetErrorToast();
  setEventTimeZone(null);
  routeApi();
});

describe("Account RSVP subpage (H59)", () => {
  it("opens RSVP from Account without rendering the editor inline", async () => {
    await renderMobile(<AccountScreen />);
    expect(screen.queryByText("Workshop")).toBeNull();
    await act(async () =>
      fireEvent.press(await screen.findByRole("button", { name: "onboardingStepRsvp" })),
    );
    expect(mockPush).toHaveBeenCalledWith("/others/rsvps");
    expect(mockApiFetch).toHaveBeenCalledWith("/api/me/rsvps", expect.anything());
  });

  it("hides the Account link when no activity is offered to this person's roles", async () => {
    routeApi({ "GET /api/me/rsvps": () => ({ items: [] }) });
    await renderMobile(<AccountScreen />);
    await waitFor(() =>
      expect(mockApiFetch).toHaveBeenCalledWith("/api/me/rsvps", expect.anything()),
    );
    expect(screen.queryByRole("button", { name: "onboardingStepRsvp" })).toBeNull();
  });

  it("offers activities to non-sponsors and saves only explicitly changed answers", async () => {
    mockMeContext.me = { ...baseMe, isSponsorRep: false };
    await renderMobile(<RsvpsScreen />);
    await screen.findByText("Workshop");
    expect(screen.getByLabelText("Dinner: rsvpNo")).toBeDisabled();
    expect(bodyOf("PUT", "/api/me/rsvps")).toBeUndefined();
    await act(async () => fireEvent.press(screen.getByLabelText("Workshop: rsvpUnsure")));
    await act(async () => fireEvent.press(screen.getByRole("button", { name: "save" })));
    expect(bodyOf("PUT", "/api/me/rsvps")).toEqual({
      answers: [{ activityId: 13, answer: "unsure" }],
    });
    expect(mockApiFetch).not.toHaveBeenCalledWith("/api/me/meal-plan", expect.anything());
  });

  it("says once per day until when to answer, with the first deadline still open", async () => {
    const early = {
      ...workshop,
      activityId: 14,
      name: "Talk",
      closesAt: "2030-10-15T07:00:00.000Z",
    };
    const party = { ...workshop, activityId: 15, name: "Party", date: "2030-10-19T12:00:00.000Z" };
    const missed = { ...dinner, closesAt: "2030-10-01T07:00:00.000Z" };
    routeApi({ "GET /api/me/rsvps": () => ({ items: [lunch, missed, early, party] }) });
    await renderMobile(<RsvpsScreen />);
    await screen.findByText("Party");
    expect(screen.getAllByText(/^rsvpAnswerBy/).map((line) => line.props.children)).toEqual([
      expect.stringMatching(/15/),
      expect.stringMatching(/16/),
    ]);
    expect(screen.getAllByText("rsvpAnswersClosed")).toHaveLength(1);
  });

  it("gives days, hours and deadlines on the event's clock, not the phone's (H45, H47)", async () => {
    setEventTimeZone("Pacific/Kiritimati");
    const late = { ...lunch, location: "Hall" };
    routeApi({ "GET /api/me/rsvps": () => ({ items: [late] }) });
    await renderMobile(<RsvpsScreen />);
    expect(await screen.findByRole("header", { name: /October 18/ })).toBeTruthy();
    expect(screen.getByText(/^0?1:30.*, Hall$/)).toBeTruthy();
    expect(screen.getByText(/^rsvpAnswerBy October 17.*1:30/)).toBeTruthy();
  });

  it("says once that a whole day is closed", async () => {
    const supper = { ...dinner, activityId: 16, name: "Supper" };
    routeApi({ "GET /api/me/rsvps": () => ({ items: [dinner, supper] }) });
    await renderMobile(<RsvpsScreen />);
    await screen.findByText("Supper");
    expect(screen.getAllByText("rsvpAnswersClosed")).toHaveLength(1);
    expect(screen.queryByText(/^rsvpAnswerBy/)).toBeNull();
  });

  it("leaves three filled pills only where an answer is missing", async () => {
    await renderMobile(<RsvpsScreen />);
    await screen.findByText("Workshop");
    const filled = (name: string) =>
      ["rsvpYes", "rsvpNo", "rsvpUnsure"].filter((answer) => {
        const pill = within(screen.getByLabelText(`${name}: ${answer}`)).getByText(answer).parent;
        return StyleSheet.flatten(pill?.props.style).backgroundColor !== "transparent";
      });
    expect(filled("Workshop")).toHaveLength(3);
    await fireEvent.press(screen.getByLabelText("Workshop: rsvpNo"));
    expect(filled("Workshop")).toEqual(["rsvpNo"]);
    expect(haptic).toHaveBeenCalledWith("selection");
  });

  it("keeps the description closed until asked, then formats it (H48)", async () => {
    const described = { ...lunch, description: "# Refuel\n\n- Have your **badge** ready" };
    routeApi({ "GET /api/me/rsvps": () => ({ items: [described] }) });
    await renderMobile(<RsvpsScreen />);
    const toggle = await screen.findByRole("button", { name: "scheduleDescription: Lunch" });
    expect(screen.queryByText(/Refuel/)).toBeNull();
    await act(async () => fireEvent.press(toggle));
    expect(screen.getByRole("header", { name: "Refuel" })).toBeTruthy();
    expect(screen.queryByText(/[#*]/)).toBeNull();
  });

  it("opens the description from the whole header, which still says when and where", async () => {
    const described = { ...lunch, description: "Paella", location: "Hall" };
    routeApi({ "GET /api/me/rsvps": () => ({ items: [described, workshop] }) });
    await renderMobile(<RsvpsScreen />);
    const header = await screen.findByRole("button", { name: "scheduleDescription: Lunch" });
    expect(within(header).getByText("Lunch")).toBeTruthy();
    expect(header.props.accessibilityValue.text).toMatch(/, Hall$/);
    expect(header).toBeCollapsed();
    await fireEvent.press(within(header).getByText(/Hall/));
    expect(header).toBeExpanded();
    expect(screen.queryByRole("button", { name: "scheduleDescription: Workshop" })).toBeNull();
  });

  it("keeps 44 pt targets, and stacks the card at accessibility text sizes", async () => {
    const window = jest.spyOn(Dimensions, "get");
    const metrics = { width: 390, height: 844, scale: 2 };
    routeApi({ "GET /api/me/rsvps": () => ({ items: [{ ...lunch, description: "Paella" }] }) });
    const directions = async () => {
      const header = await screen.findByRole("button", { name: "scheduleDescription: Lunch" });
      expect(StyleSheet.flatten(header.props.style).minHeight).toBeGreaterThanOrEqual(44);
      const pill = screen.getByLabelText("Lunch: rsvpYes");
      const reach = StyleSheet.flatten(pill.props.style).paddingVertical * 2;
      const drawn = within(pill).getByText("rsvpYes").parent;
      expect(reach + StyleSheet.flatten(drawn?.props.style).minHeight).toBeGreaterThanOrEqual(44);
      const line = within(header).getByText("Lunch").parent?.parent;
      return [line, pill.parent].map((row) => StyleSheet.flatten(row?.props.style).flexDirection);
    };
    window.mockReturnValue({ ...metrics, fontScale: 1 });
    await renderMobile(<RsvpsScreen />);
    expect(await directions()).toEqual(["row", "row"]);
    await screen.unmount();
    window.mockReturnValue({ ...metrics, fontScale: 3 });
    await renderMobile(<RsvpsScreen />);
    expect(await directions()).toEqual([undefined, "column"]);
    window.mockRestore();
  });

  it("floats Save only while there are changes, without moving the page", async () => {
    let finish = () => {};
    routeApi({
      "PUT /api/me/rsvps": () =>
        new Promise((resolve) => {
          finish = () => resolve({ items: [{ ...lunch, answer: "yes" }, dinner, workshop] });
        }),
    });
    await renderMobile(<RsvpsScreen />);
    await screen.findByText("Workshop");
    const room = () =>
      StyleSheet.flatten(
        screen.container.queryAll((node) => node.props.contentContainerStyle)[0]?.props
          .contentContainerStyle,
      ).paddingBottom;
    const before = room();
    expect(before).toBeGreaterThan(54);
    expect(screen.queryByTestId("floating-dock")).toBeNull();

    await fireEvent.press(screen.getByLabelText("Lunch: rsvpYes"));
    const save = within(screen.getByTestId("floating-dock")).getByRole("button", { name: "save" });
    expect(room()).toBe(before);
    await fireEvent.press(save);
    expect(screen.getByRole("button", { name: "save" })).toBeBusy();
    await act(async () => finish());
    expect(screen.queryByTestId("floating-dock")).toBeNull();
    expect(room()).toBe(before);
  });

  it("keeps Save in sight but disabled when the connection drops with changes", async () => {
    await renderMobile(<RsvpsScreen />);
    const lunchYes = await screen.findByLabelText("Lunch: rsvpYes");
    await fireEvent.press(lunchYes);
    mockMeContext.offline = true;
    await fireEvent.press(screen.getByLabelText("Workshop: rsvpNo"));
    expect(screen.getByRole("button", { name: "save" })).toBeDisabled();
  });

  it("reports a rejected save over the page, keeps the answers and reloads the offers", async () => {
    let closed = false;
    routeApi({
      "GET /api/me/rsvps": () => ({ items: [{ ...lunch, locked: closed }, workshop] }),
      "PUT /api/me/rsvps": () => {
        closed = true;
        throw new Error("rsvp_locked");
      },
    });
    await renderMobile(
      <>
        <RsvpsScreen />
        <ErrorToastHost />
      </>,
    );
    await fireEvent.press(await screen.findByLabelText("Lunch: rsvpYes"));
    await fireEvent.press(screen.getByLabelText("Workshop: rsvpNo"));
    await fireEvent.press(screen.getByRole("button", { name: "save" }));
    expect(await screen.findByText("couldNotSaveRsvps")).toBeTruthy();
    expect(screen.getByLabelText("Lunch: rsvpYes")).toBeDisabled();
    expect(screen.getByLabelText("Workshop: rsvpNo")).toBeChecked();
    expect(screen.getByRole("button", { name: "save" })).toBeEnabled();
  });

  it("keeps cached answers visible and read-only offline", async () => {
    mockCache.set("user:7:rsvps", { data: plan, updatedAt: "2026-10-09T08:00:00.000Z" });
    mockMeContext.offline = true;
    routeApi({
      "GET /api/me/rsvps": () => {
        throw new Error("offline");
      },
    });
    await renderMobile(<RsvpsScreen />);
    await screen.findByText("Workshop");
    expect(screen.getByLabelText("Workshop: rsvpYes")).toBeDisabled();
  });

  it("says there is nothing to answer instead of making the destination disappear", async () => {
    routeApi({ "GET /api/me/rsvps": () => ({ items: [] }) });
    await renderMobile(<RsvpsScreen />);
    expect(await screen.findByText("rsvpNoItems")).toBeTruthy();
    expect(screen.queryByText("rsvpLead")).toBeNull();
  });
});

describe("Food intolerances page (H7, #933)", () => {
  const save = () => screen.getByRole("button", { name: "save" });

  it("opens from Account", async () => {
    await renderMobile(<AccountScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: /^accountFoodIntolerances/ }));
    expect(mockPush).toHaveBeenCalledWith("/others/dietary");
  });

  it("floats Save only once there is something to save, then returns to Account", async () => {
    await renderMobile(<DietaryScreen />);
    await fireEvent(await screen.findByLabelText("Gluten"), "valueChange", true);
    expect(within(screen.getByTestId("floating-dock")).getByText("save")).toBeTruthy();
    await fireEvent(screen.getByLabelText("Gluten"), "valueChange", false);
    expect(screen.queryByTestId("floating-dock")).toBeNull();

    await fireEvent(screen.getByLabelText("Gluten"), "valueChange", true);
    await fireEvent.changeText(screen.getByLabelText("accountDietaryNotes"), " no peanuts ");
    await fireEvent.press(save());
    expect(bodyOf("PATCH", "/api/me")).toEqual({
      foodIntolerances: [3],
      foodIntoleranceNotes: "no peanuts",
    });
    expect(mockMeContext.refetch).toHaveBeenCalled();
    expect(mockBack).toHaveBeenCalled();
  });

  it("records No restrictions as an answer and hides the notes", async () => {
    await renderMobile(<DietaryScreen />);
    await fireEvent(await screen.findByLabelText("noRestrictions"), "valueChange", true);
    expect(screen.queryByLabelText("accountDietaryNotes")).toBeNull();
    await fireEvent.press(save());
    expect(bodyOf("PATCH", "/api/me")).toEqual({
      foodIntolerances: [],
      foodIntoleranceNotes: null,
    });
  });

  it("does not save an answer taken away without giving another", async () => {
    mockMeContext.me = { ...baseMe, foodIntolerances: [3] };
    await renderMobile(<DietaryScreen />);
    await fireEvent(await screen.findByLabelText("Gluten"), "valueChange", false);
    expect(save()).toBeDisabled();
  });

  it("says why over the page and keeps the answer when the save fails", async () => {
    routeApi({
      "PATCH /api/me": () => {
        throw new Error("profile_locked");
      },
    });
    await renderMobile(
      <>
        <DietaryScreen />
        <ErrorToastHost />
      </>,
    );
    await fireEvent(await screen.findByLabelText("Gluten"), "valueChange", true);
    await fireEvent.press(save());
    expect(await screen.findByText("dietarySaveError")).toBeTruthy();
    expect(screen.getByLabelText("Gluten").props.value).toBe(true);
    expect(save()).toBeEnabled();
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("only shows an answer that staff alone can change now", async () => {
    mockMeContext.me = { ...baseMe, dietaryLocked: true, foodIntolerances: [3] };
    await renderMobile(<DietaryScreen />);
    expect((await screen.findByLabelText("Gluten")).props.disabled).toBe(true);
    expect(screen.getByLabelText("noRestrictions").props.disabled).toBe(true);
    expect(screen.getByLabelText("accountDietaryNotes").props.editable).toBe(false);
    expect(screen.getByText("onboardingDietaryReviewHelp")).toBeTruthy();
  });

  it("offers Retry when the list of intolerances cannot be read", async () => {
    routeApi({
      "GET /api/public/food-intolerances": () => {
        throw new Error("network");
      },
    });
    await renderMobile(<DietaryScreen />);
    await screen.findByText("network");
    routeApi();
    await fireEvent.press(screen.getByRole("button", { name: "retry" }));
    expect(await screen.findByLabelText("Gluten")).toBeTruthy();
  });
});
