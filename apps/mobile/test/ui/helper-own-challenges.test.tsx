import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { Pressable as MockPressable, Switch as MockSwitch, View as MockView } from "react-native";

// H61, H65, H66: which requests alert a helper, chosen in one select.

const mockApiFetch = jest.fn();
const mockHelpMutation = jest.fn();
const mockPush = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
  useFocusEffect: (effect: () => void) => require("react").useEffect(effect, [effect]),
}));
jest.mock("@/lib/api", () => ({
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
  ApiError: class extends Error {},
}));
jest.mock("@/lib/api-mutation", () => ({
  apiMutation: (...args: unknown[]) => mockHelpMutation(...args),
}));
jest.mock("@/lib/help-desk", () => ({ planDays: () => [] }));
jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    language: "en",
    t: (key: string, values?: { company?: string }) =>
      values?.company ? `${key} ${values.company}` : key,
  }),
}));
jest.mock("@/theme/colors", () => ({
  colors: new Proxy({}, { get: (_target, key) => (key === "__esModule" ? false : "black") }),
}));
jest.mock("@/components/adaptive-frame", () => ({ AdaptiveFrame: () => null }));
jest.mock("@/components/app-sheet", () => ({ SheetModal: () => null }));
jest.mock("@/components/date-time-field", () => ({ DateTimeField: () => null }));
jest.mock("@/components/RequestFeedback", () => ({ RequestFeedback: () => null }));
jest.mock("@/components/help-desk/availability-timeline", () => ({
  AvailabilityTimeline: () => null,
}));
jest.mock("@/components/help-desk/primitives", () => ({ TopicField: () => null }));
jest.mock("@/components/app-text", () => ({ AppText: () => null }));
jest.mock("@/components/project-ui", () => ({
  NavRow: ({ title }: { title: string }) => <MockPressable accessibilityLabel={title} />,
}));
jest.mock("@/components/app-menu", () => ({
  MenuView: ({
    actions,
    onPressAction,
    children,
  }: {
    actions: { id: string; title: string; state?: string }[];
    onPressAction: (event: { nativeEvent: { event: string } }) => void;
    children: ReactNode;
  }) => (
    <MockView>
      {children}
      {actions.map((action) => (
        <MockPressable
          key={action.id}
          accessibilityLabel={action.title}
          accessibilityState={{ checked: action.state === "on" }}
          onPress={() => onPressAction({ nativeEvent: { event: action.id } })}
        />
      ))}
    </MockView>
  ),
}));
jest.mock("@/components/native-ui", () => ({
  FloatingGlassButton: () => null,
  MenuRow: ({
    accessibilityLabel,
    value,
    menu,
  }: {
    accessibilityLabel: string;
    value: string;
    menu: (trigger: ReactNode) => ReactNode;
  }) =>
    menu(
      <MockPressable
        accessibilityLabel={accessibilityLabel}
        accessibilityValue={{ text: value }}
      />,
    ),
  Section: ({ title, children }: { title?: string; children: ReactNode }) => (
    <MockView testID={title}>{children}</MockView>
  ),
  Separator: () => null,
  ToggleRow: ({
    label,
    value,
    onChange,
  }: {
    label: string;
    value: boolean;
    onChange: (on: boolean) => void;
  }) => <MockSwitch accessibilityLabel={label} value={value} onValueChange={onChange} />,
}));

import { HelperProfileSection } from "@/components/help-desk/helper-profile-section";
import { currentError } from "@/lib/error-toast";
import { renderMobile } from "./render";

const profile = {
  eligible: true,
  published: true,
  topics: [{ id: 4, name: "Docker" }],
  availability: [],
  suggestedInterval: null,
  challengeIds: [2],
  challenges: [{ id: 2, name: "Best Use of AI" }],
  challengeOptions: [{ id: 2, name: "Best Use of AI" }],
  company: "Acme" as string | null,
  ownChallengesOnly: false,
};
const SCOPE = "helpAlertScope";
const OWN = "helpDeskAlertOwn Acme";

beforeEach(() => {
  mockHelpMutation.mockReset();
  mockPush.mockReset();
  mockApiFetch.mockReset().mockResolvedValue(profile);
});

// H66: one stored pair; none of the two is every request.
it("shows the stored choice as the select's value", async () => {
  await renderMobile(<HelperProfileSection />);
  expect(await screen.findByLabelText(`${SCOPE}, helpDeskAlertSome`)).toBeTruthy();
  expect(screen.getByLabelText("helpChallengeAlerts")).toBeTruthy();
});

it("limits alerts to the company without touching the stored challenges", async () => {
  mockHelpMutation.mockResolvedValue({ ...profile, ownChallengesOnly: true });
  await renderMobile(<HelperProfileSection />);
  await act(async () => fireEvent.press(await screen.findByLabelText(OWN)));
  expect(mockHelpMutation).toHaveBeenCalledWith(
    "/api/me/helper-profile",
    { published: true, topicIds: [4], ownChallengesOnly: true },
    "PUT",
  );
  expect(screen.getByLabelText(`${SCOPE}, ${OWN}`).props.accessibilityValue.text).toBe("Acme");
  expect(screen.queryByLabelText("helpChallengeAlerts")).toBeNull();
});

it("clears both limits for every challenge", async () => {
  mockApiFetch.mockResolvedValue({ ...profile, ownChallengesOnly: true });
  mockHelpMutation.mockResolvedValue({ ...profile, challengeIds: [], challenges: [] });
  await renderMobile(<HelperProfileSection />);
  await act(async () => fireEvent.press(await screen.findByLabelText("helpDeskAlertAll")));
  expect(mockHelpMutation).toHaveBeenCalledWith(
    "/api/me/helper-profile",
    { published: true, topicIds: [4], ownChallengesOnly: false, challengeIds: [] },
    "PUT",
  );
});

it("opens the challenge picker for some challenges", async () => {
  mockApiFetch.mockResolvedValue({ ...profile, challengeIds: [], challenges: [] });
  await renderMobile(<HelperProfileSection />);
  await act(async () => fireEvent.press(await screen.findByLabelText("helpDeskAlertSome")));
  expect(mockPush).toHaveBeenCalledWith("/help-helper-challenges");
  expect(mockHelpMutation).not.toHaveBeenCalled();
});

it("puts the choice back when saving fails", async () => {
  mockHelpMutation.mockRejectedValue(new Error("down"));
  await renderMobile(<HelperProfileSection />);
  await act(async () => fireEvent.press(await screen.findByLabelText(OWN)));
  expect(screen.getByLabelText(`${SCOPE}, helpDeskAlertSome`)).toBeTruthy();
  expect(currentError()?.message).toBe("changesNotSaved");
});

it("is offered to a company without challenges yet", async () => {
  mockApiFetch.mockResolvedValue({ ...profile, challengeOptions: [], challenges: [] });
  await renderMobile(<HelperProfileSection />);
  expect(await screen.findByLabelText(OWN)).toBeTruthy();
  expect(screen.queryByLabelText("helpDeskAlertSome")).toBeNull();
});

it("offers no company option to someone who represents no company", async () => {
  mockApiFetch.mockResolvedValue({ ...profile, company: null });
  await renderMobile(<HelperProfileSection />);
  expect(await screen.findByLabelText("helpDeskAlertSome")).toBeTruthy();
  expect(screen.queryByLabelText(/helpDeskAlertOwn/)).toBeNull();
});

describe("two quick changes (H61, H66)", () => {
  const PUBLISHED = "helpMentorAvailable";
  /** What the API holds; each save waits for its answer before it is applied or refused. */
  let server: typeof profile;
  let waiting: Array<(outcome: "saved" | "refused") => void>;

  beforeEach(() => {
    server = profile;
    waiting = [];
    mockHelpMutation.mockImplementation(async (path: string, body: Partial<typeof profile>) => {
      if (path === "/api/me/mentor-profile") return body;
      const outcome = await new Promise((resolve) => waiting.push(resolve));
      if (outcome === "refused") throw new Error("refused");
      server = {
        ...server,
        published: body.published ?? server.published,
        ownChallengesOnly: body.ownChallengesOnly ?? server.ownChallengesOnly,
      };
      return server;
    });
  });

  it.each([
    ["refused", "saved"],
    ["refused", "refused"],
    ["saved", "refused"],
    ["saved", "saved"],
  ] as const)("shows what was saved when the first is %s and the second %s", async (...outcomes) => {
    await renderMobile(<HelperProfileSection />);
    await act(async () => fireEvent(await screen.findByLabelText(PUBLISHED), "valueChange", false));
    await act(async () => fireEvent.press(screen.getByLabelText(OWN)));
    const shown = () => ({
      published: screen.getByLabelText(PUBLISHED).props.value,
      ownChallengesOnly: screen.queryByLabelText(`${SCOPE}, ${OWN}`) !== null,
    });
    expect(shown()).toEqual({ published: false, ownChallengesOnly: true });

    for (const outcome of outcomes) await act(async () => waiting.shift()?.(outcome));

    const { published, ownChallengesOnly } = server;
    expect({ published, ownChallengesOnly }).toEqual({
      published: outcomes[0] === "refused",
      ownChallengesOnly: outcomes[1] === "saved",
    });
    expect(shown()).toEqual({ published, ownChallengesOnly });
  });
});

const mentorProfile = (stored: { eligible: boolean; published: boolean }) =>
  mockApiFetch.mockImplementation((path: string) =>
    Promise.resolve(path === "/api/me/mentor-profile" ? stored : { ...profile, published: false }),
  );
const mentorWrites = () =>
  mockHelpMutation.mock.calls.filter(([path]) => path === "/api/me/mentor-profile");

async function switchMentoring(on: boolean) {
  mockHelpMutation.mockResolvedValue({ ...profile, published: on });
  await renderMobile(<HelperProfileSection />);
  const control = await screen.findByLabelText("helpMentorAvailable");
  await act(async () => fireEvent(control, "valueChange", on));
}

it.each([true, false])("sets the mentor profile with the same switch: %s (H61)", async (on) => {
  mentorProfile({ eligible: true, published: !on });
  await switchMentoring(on);
  await waitFor(() =>
    expect(mentorWrites()).toEqual([["/api/me/mentor-profile", { published: on }, "PUT"]]),
  );
});

it("leaves the mentor profile alone for someone who cannot have one yet (H61)", async () => {
  mentorProfile({ eligible: false, published: false });
  await switchMentoring(true);
  await waitFor(() => expect(mockApiFetch).toHaveBeenCalledWith("/api/me/mentor-profile"));
  expect(mentorWrites()).toEqual([]);
});

it("keeps the switch on and says why when only the mentor profile fails (H61)", async () => {
  mockApiFetch.mockImplementation((path: string) =>
    path === "/api/me/mentor-profile"
      ? Promise.reject(new Error("offline"))
      : Promise.resolve({ ...profile, published: false }),
  );
  await switchMentoring(true);
  expect(screen.getByLabelText("helpMentorAvailable").props.value).toBe(true);
  await waitFor(() => expect(currentError()).not.toBeNull());
});

it("offers no hours until the event has dates or some are stated (H62)", async () => {
  await renderMobile(<HelperProfileSection />);
  expect(await screen.findByTestId("helpDesk")).toBeTruthy();
  expect(screen.queryByTestId("helpHoursTitle")).toBeNull();
  const interval = { startsAt: "2026-11-27T19:00:00.000Z", endsAt: "2026-11-28T15:00:00.000Z" };
  for (const known of [{ suggestedInterval: interval }, { availability: [interval] }]) {
    mockApiFetch.mockResolvedValue({ ...profile, ...known });
    const { unmount } = await renderMobile(<HelperProfileSection />);
    expect(await screen.findByTestId("helpHoursTitle")).toBeTruthy();
    await unmount();
  }
});
