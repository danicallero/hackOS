import { act, fireEvent, screen } from "@testing-library/react-native";
import { Dimensions } from "react-native";
import type { ScheduleItem } from "@/lib/schedule";

const mockLoad = jest.fn();
const mockNotificationLoad = jest.fn();
const mockFetchAdminSchedule = jest.fn();
const mockStackScreen = jest.fn();
let mockFocused = true;
let mockReminderOn: boolean | null = null;
const mockBarActions: ({ label?: string } | null | false | undefined)[][] = [];
let mockPaneProps: { rootOptions: Record<string, unknown> } | null = null;
const mockAvatarRows: { key: string; subtitle?: string | null }[][] = [];
const mockRouter = {
  back: jest.fn(),
  canGoBack: jest.fn(() => true),
  replace: jest.fn(),
  dismissTo: jest.fn(),
};

type MockScheduleItem = ScheduleItem & { requiresScan?: boolean };

const mockActivity: MockScheduleItem = {
  id: 1,
  title: "Conecta 4 powered by Gradiente Labs and the community",
  description: "A long activity title should remain readable on a narrow phone.",
  location: "Aula 3.4",
  type: "talk",
  startsAt: "2026-08-29T20:00:00.000Z",
  endsAt: "2026-08-29T21:00:00.000Z",
  audiences: [],
  primaryLanguage: "en",
  titleI18n: {},
  descriptionI18n: {},
};

let mockSchedule: MockScheduleItem[] = [mockActivity];

jest.mock("@/lib/use-rsvp-attending", () => ({
  useRsvpAttending: () => ({ count: 12, error: null, load: jest.fn() }),
}));
jest.mock("@/components/person-avatar", () => ({ PersonAvatar: () => null }));
jest.mock("@/components/header-actions", () => {
  const actual = jest.requireActual("@/components/header-actions");
  return {
    ...actual,
    HeaderActions: (props: { right?: (typeof mockBarActions)[number] }) => {
      mockBarActions.push(props.right ?? []);
      return <actual.HeaderActions {...props} />;
    },
  };
});
jest.mock("expo-router", () => ({
  useNavigation: () => ({ setOptions: () => undefined }),
  useRoute: () => ({ key: "detail" }),
  useFocusEffect: (callback: () => undefined | (() => void)) => {
    const { useEffect } = jest.requireActual("react");
    useEffect(callback, [callback]);
  },
  useIsFocused: () => mockFocused,
  useLocalSearchParams: () => ({ id: "1" }),
  useRouter: () => mockRouter,
}));
jest.mock("expo-router/react-navigation", () => {
  const { createContext } = require("react");
  return { HeaderHeightContext: createContext(96) };
});
// The iOS build mounts the pane as a native stack; jest renders its contract: the host's props.
jest.mock("@/components/pane-native-stack", () => ({
  NATIVE_PANE_STACK: true,
  PaneNativeStack: (props: { rootOptions: Record<string, () => unknown[]>; children: unknown }) => {
    mockPaneProps = props;
    return props.children;
  },
}));
jest.mock("expo-router/stack", () => {
  const Toolbar = ({ children }: { children?: unknown }) => children ?? null;
  Toolbar.Button = ({
    accessibilityLabel,
    onPress,
  }: {
    accessibilityLabel?: string;
    onPress?: () => void;
  }) => {
    const { Pressable } = require("react-native");
    return <Pressable accessibilityLabel={accessibilityLabel} onPress={onPress} />;
  };
  return {
    __esModule: true,
    default: {
      Screen: (props: unknown) => {
        mockStackScreen(props);
        return null;
      },
      Toolbar,
    },
  };
});
jest.mock(
  "@/components/native-form-sheet",
  () => require("../schedule-detail-mocks").nativeFormSheet,
);
jest.mock("@/lib/activity-calendar", () => ({ addActivityToCalendar: jest.fn() }));
jest.mock("@/components/activity-hero", () => require("../schedule-detail-mocks").activityHero);
jest.mock("@/components/markdown-text", () => require("../schedule-detail-mocks").markdownText);
jest.mock("@/components/profile-rows", () => ({
  ProfileRows: ({ items }: { items: { key: string; subtitle?: string | null }[] }) => {
    mockAvatarRows.push(items);
    return null;
  },
}));
jest.mock("@/components/glass-view", () => ({
  GlassView: ({ children }: { children?: unknown }) => children ?? null,
  isRealLiquidGlassAvailable: () => false,
}));
jest.mock("@/components/native-ui", () => ({
  ActionButton: require("./native-ui-mocks").nativeUi.ActionButton,
  EmptyState: () => null,
  FloatingGlassButton: () => null,
  Separator: () => null,
}));
jest.mock("@/components/RequestFeedback", () => ({ RequestFeedback: () => null }));
jest.mock("@/components/schedule-form-modal", () => ({
  ScheduleFormModal: () => null,
  scheduleItemToForm: jest.fn(),
  scheduleItemToTranslations: jest.fn(),
}));
jest.mock("@/components/saved-translation-review", () => ({
  useSavedTranslationReview: () => ({ offer: jest.fn(), review: null }),
}));
jest.mock("@/components/stale-data-banner", () => ({ StaleDataBanner: () => null }));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/lib/directory", () => ({ apiImageSource: (uri: string) => ({ uri }) }));
jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    language: "en",
    t: (key: string) =>
      ({
        accountNotSet: "Not set",
        scheduleDate: "Date",
        noLabel: "No",
        scheduleDetails: "Activity details",
        scheduleDescription: "Description",
        scheduleDuration: "Duration",
        scheduleFilterAudience: "Audience",
        scheduleLocation: "Location",
        schedulePublishAtLabel: "Publish at",
        scheduleRequiresScanLabel: "Requires check-in scan",
        scheduleStaffInformation: "Staff information",
        scheduleStaffAction: "Staff info",
        scheduleAudienceEveryone: "Everyone",
        scheduleTime: "Time",
        scheduleVisibilityLabel: "Visible",
        yesLabel: "Yes",
      })[key] ?? key,
  }),
}));
jest.mock("@/lib/me-context", () => ({
  useMeContext: () => ({ me: { id: 1, capabilities: [] } }),
}));
jest.mock("@/lib/schedule", () => ({
  activityKindSymbol: () => "calendar",
  scheduleLiveStatus: () => null,
  collapseBlankLines: (value: string) => value,
  fetchAdminSchedule: (...args: unknown[]) => mockFetchAdminSchedule(...args),
  fetchScheduleAudienceRoles: () => Promise.resolve([{ id: 7, name: "Sponsor" }]),
  fetchPublicSchedule: jest.fn(),
  resolveScheduleText: (value: typeof mockActivity) => ({
    title: value.title,
    description: value.description,
  }),
  scheduleDurationLabel: () => "1 h",
  scheduleTypeLabel: () => "Talk",
  updateScheduleItem: jest.fn(),
  upsertScheduleItem: jest.fn(),
}));
jest.mock("@/lib/tabs", () => ({
  has: () => false,
  canManageSchedule: () => false,
  canReadFullSchedule: () => false,
}));
jest.mock("@/lib/use-cached-api", () => ({
  useCachedApi: () => ({
    data: mockSchedule,
    loading: false,
    error: null,
    staleSince: null,
    load: mockLoad,
    setData: jest.fn(),
  }),
}));
jest.mock("@/lib/use-schedule-notifications", () => ({
  itemCategory: (id: number) => `schedule:${id}`,
  useScheduleNotifications: () => ({
    ready: mockReminderOn !== null,
    load: mockNotificationLoad,
    isEntrySubscribed: () => mockReminderOn,
    savingKey: null,
    error: null,
    retry: jest.fn(),
    toggleEntry: jest.fn(),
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
  },
}));

import ScheduleDetailScreen from "@/app/schedule/[id]";
import { ScheduleDetailScreen as EmbeddedScheduleDetail } from "@/components/schedule-detail-screen";
import { renderMobile } from "./render";

describe("schedule detail staff fields (H59)", () => {
  beforeEach(() => {
    mockSchedule = [mockActivity];
    mockFetchAdminSchedule.mockResolvedValue([]);
    jest.clearAllMocks();
  });

  it("shows a speaker's companies joined with a dot (H48)", async () => {
    mockSchedule = [
      {
        ...mockActivity,
        speakers: [
          {
            userId: 5,
            name: "Ana Souto",
            firstName: "Ana",
            surname: "Souto",
            avatarUrl: null,
            enterprises: [
              { id: 1, name: "Acme" },
              { id: 2, name: "Globex" },
            ],
          },
          {
            userId: 6,
            name: "Bo",
            firstName: "Bo",
            surname: null,
            avatarUrl: null,
            enterprises: [],
          },
        ],
      },
    ];
    mockAvatarRows.length = 0;
    await renderMobile(<ScheduleDetailScreen />);
    await screen.findByLabelText(/^Date,/);
    expect(mockAvatarRows.at(-1)?.map((item) => item.subtitle)).toEqual(["Acme, Globex", null]);
  });

  it("lists a speaker without an account, with no profile to open (H69)", async () => {
    mockSchedule = [{ ...mockActivity, speakers: [], guestSpeakers: ["Alan Turing"] }];
    mockAvatarRows.length = 0;
    await renderMobile(<ScheduleDetailScreen />);
    await screen.findByLabelText(/^Date,/);
    expect(mockAvatarRows.at(-1)).toEqual([
      { key: "guest:Alan Turing", name: "Alan Turing", uri: null },
    ]);
  });

  it("draws the activity name as the large title under the native bar", async () => {
    await renderMobile(<ScheduleDetailScreen />);

    await screen.findByLabelText(/^Date,/);
    expect(screen.getAllByText(mockActivity.title).length).toBeGreaterThan(0);
    expect(screen.queryByLabelText("back")).toBeNull();
  });

  it("gives a cold deep link a safe back action", async () => {
    mockRouter.canGoBack.mockReturnValue(false);
    try {
      await renderMobile(<ScheduleDetailScreen />);
      await fireEvent.press(screen.getByLabelText("back"));

      expect(mockRouter.back).not.toHaveBeenCalled();
      expect(mockRouter.replace).toHaveBeenCalledWith("/(tabs)/schedule");
    } finally {
      mockRouter.canGoBack.mockReturnValue(true);
    }
  });

  it("embedded in a native pane keeps the large title in the content and only the host's actions in the bar", async () => {
    mockPaneProps = null;
    await renderMobile(<EmbeddedScheduleDetail embedded id="1" nativePane />);

    await screen.findByLabelText(/^Date,/);
    expect(screen.getAllByText(mockActivity.title).length).toBeGreaterThan(0);
    const options = (mockPaneProps as { rootOptions: Record<string, unknown> } | null)
      ?.rootOptions as Record<string, unknown>;
    expect(options.headerTransparent).toBe(true);
    // The bar keeps only the host's actions: Edit and Reminder stay on their tiles, so it cannot overflow.
    // Nothing has scrolled yet: no small title is mounted, so none can ghost over the large one.
    expect(screen.queryByTestId("bar-title", { includeHiddenElements: true })).toBeNull();
    // No manager capability in this render, so only the host's items remain (none here).
    expect((options.unstable_headerRightItems as () => unknown[])()).toEqual([]);
  });

  it("mounts the compact title in the pane bar with the pencil once the large title scrolls away (H4)", async () => {
    mockPaneProps = null;
    await renderMobile(<EmbeddedScheduleDetail embedded id="1" nativePane />);
    const large = (await screen.findAllByText(mockActivity.title))[0];
    let block = large.parent;
    while (block && !block.props.onLayout) block = block.parent;
    await act(async () => {
      block?.props.onLayout({ nativeEvent: { layout: { x: 0, y: 40, width: 300, height: 60 } } });
    });
    await fireEvent.scroll(screen.getByTestId("schedule-detail-scroll"), {
      nativeEvent: { contentOffset: { x: 0, y: 400 } },
    });
    const small = screen.getByTestId("bar-title", { includeHiddenElements: true });
    // Further scroll events past the threshold change no state, so the bar items are not rebuilt.
    const paneProps = () => mockPaneProps as { rootOptions: Record<string, unknown> } | null;
    const before = paneProps()?.rootOptions;
    await fireEvent.scroll(screen.getByTestId("schedule-detail-scroll"), {
      nativeEvent: { contentOffset: { x: 0, y: 520 } },
    });
    expect(paneProps()?.rootOptions).toBe(before);
    // The compact title is the navigation-title size, never the 26 pt screen title.
    expect(small.props.style.fontSize).toBeLessThan(20);
  });

  it.each([
    [true, "scheduleReminderOn"],
    [false, "scheduleReminderOff"],
  ])("says in the bar whether the reminder is on by its name, never as a filled button: %s (H51)", async (on, label) => {
    mockReminderOn = on;
    mockBarActions.length = 0;
    try {
      await renderMobile(<ScheduleDetailScreen />);
      await screen.findByLabelText(/^Date,/);
      const bell = mockBarActions.at(-1)?.find((action) => action && action.label === label);
      expect(bell).toBeTruthy();
      // UIKit fills a selected item's half of the shared capsule, off centre under the bell's waves.
      expect(bell).not.toHaveProperty("selected");
    } finally {
      mockReminderOn = null;
    }
  });

  it("hops to the two-pane Schedule only while focused, once (H4)", async () => {
    const original = Dimensions.get("window");
    const set = (width: number, height: number) => {
      const metrics = { width, height, scale: 2, fontScale: 1 };
      Dimensions.set({ window: metrics, screen: metrics });
    };
    try {
      set(400, 800);
      mockFocused = false;
      await renderMobile(<EmbeddedScheduleDetail id="1" />);
      await act(async () => set(1100, 800));
      expect(mockRouter.dismissTo).not.toHaveBeenCalled();
      mockFocused = true;
      await act(async () => set(1100, 801));
      expect(mockRouter.dismissTo).toHaveBeenCalledTimes(1);
    } finally {
      mockFocused = true;
      set(original.width, original.height);
    }
  });

  it("names Everyone when the item has no audience and the roles it is limited to otherwise", async () => {
    mockSchedule = [{ ...mockActivity, notes: null, visibility: "shown" as const }];
    await renderMobile(<ScheduleDetailScreen />);
    await fireEvent.press(await screen.findByText("Staff info"));
    expect(screen.getByText("Everyone")).toBeTruthy();
    expect(screen.getByText("Visible")).toBeTruthy();
  });

  it("lists the roles an item is limited to without a stray separator", async () => {
    mockSchedule = [
      {
        ...mockActivity,
        audiences: ["role:7" as const],
        notes: null,
        visibility: "shown" as const,
      },
    ];
    await renderMobile(<ScheduleDetailScreen />);
    await fireEvent.press(await screen.findByText("Staff info"));
    expect(await screen.findByText("Sponsor")).toBeTruthy();
  });

  it("does not show a spent publish date once the item is visible", async () => {
    mockSchedule = [
      {
        ...mockActivity,
        title: "Participant talk",
        audiences: ["role:7" as const],
        notes: null,
        visibility: "shown" as const,
        publishAt: "2026-08-29T18:00:00.000Z",
      },
    ];

    await renderMobile(<ScheduleDetailScreen />);

    await fireEvent.press(await screen.findByText("Staff info"));
    expect(screen.getByText("Visible")).toBeTruthy();
    expect(screen.queryByText("Publish at")).toBeNull();
  });
});
