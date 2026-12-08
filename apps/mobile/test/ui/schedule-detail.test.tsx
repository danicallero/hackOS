import { fireEvent, screen } from "@testing-library/react-native";
import type { ScheduleItem } from "@/lib/schedule";

const mockLoad = jest.fn();
const mockNotificationLoad = jest.fn();
const mockFetchAdminSchedule = jest.fn();
const mockStackScreen = jest.fn();
const mockAvatarRows: { key: string; subtitle?: string | null }[][] = [];
const mockRouter = {
  back: jest.fn(),
  canGoBack: jest.fn(() => true),
  replace: jest.fn(),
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
jest.mock("expo-router", () => ({
  useFocusEffect: (callback: () => undefined | (() => void)) => {
    const { useEffect } = jest.requireActual("react");
    useEffect(callback, [callback]);
  },
  useLocalSearchParams: () => ({ id: "1" }),
  useRouter: () => mockRouter,
}));
jest.mock("expo-router/stack", () => ({
  __esModule: true,
  default: {
    Screen: (props: unknown) => {
      mockStackScreen(props);
      return null;
    },
  },
}));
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
jest.mock("@/components/floating-back-button", () => ({
  FloatingBackButton: ({ onPress }: { onPress: () => void }) => {
    const { Pressable } = require("react-native");
    return <Pressable accessibilityLabel="back" onPress={onPress} />;
  },
}));
jest.mock("@/components/glass-view", () => ({
  GlassView: () => null,
  isRealLiquidGlassAvailable: () => false,
}));
jest.mock("@/components/native-ui", () => ({
  EmptyState: () => null,
  LegacyHeaderIconButton: () => null,
  Separator: () => null,
}));
jest.mock("@/components/RequestFeedback", () => ({ RequestFeedback: () => null }));
jest.mock("@/components/schedule-form-modal", () => ({
  ScheduleFormModal: () => null,
  scheduleItemToForm: jest.fn(),
  scheduleItemToTranslations: jest.fn(),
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
        schedulePublishAtLabel: "Scheduled publish time",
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
    ready: false,
    load: mockNotificationLoad,
    isEntrySubscribed: () => false,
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
    expect(mockAvatarRows.at(-1)?.map((item) => item.subtitle)).toEqual(["Acme · Globex", null]);
  });

  it("draws the activity name as the large title without a native bar", async () => {
    await renderMobile(<ScheduleDetailScreen />);

    await screen.findByLabelText(/^Date,/);
    expect(screen.getAllByText(mockActivity.title).length).toBeGreaterThan(0);
    const options = (mockStackScreen.mock.calls.at(-1)?.[0] as { options: Record<string, unknown> })
      .options;
    // No native bar: a populated one would take the touches of the buttons drawn over it.
    expect(options.headerShown).toBe(false);
  });

  it("draws the back button in the screen and pops when there is history", async () => {
    await renderMobile(<ScheduleDetailScreen />);

    const options = (mockStackScreen.mock.calls.at(-1)?.[0] as { options: Record<string, unknown> })
      .options;
    expect(options.headerShown).toBe(false);
    await fireEvent.press(screen.getByLabelText("back"));
    expect(mockRouter.back).toHaveBeenCalled();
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
    expect(screen.queryByText("Scheduled publish time")).toBeNull();
  });
});
