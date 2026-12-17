import { act, fireEvent, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { Pressable as MockPressable, Switch as MockSwitch, View as MockView } from "react-native";

// H61, H65: a company's representative can take only the requests about its own challenges.

const mockApiFetch = jest.fn();
const mockHelpMutation = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn() }),
  useFocusEffect: (effect: () => void) => require("react").useEffect(effect, [effect]),
}));
jest.mock("@/lib/api", () => ({ apiFetch: (...args: unknown[]) => mockApiFetch(...args) }));
jest.mock("@/lib/help-desk", () => ({
  helpMutation: (...args: unknown[]) => mockHelpMutation(...args),
  planDays: () => [],
}));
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
jest.mock("@/components/native-ui", () => ({
  FloatingGlassButton: () => null,
  Section: ({ children }: { children: ReactNode }) => <MockView>{children}</MockView>,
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
const OWN = "helpDeskOwnChallengesOnly Acme";

beforeEach(() => {
  mockHelpMutation.mockReset();
  mockApiFetch.mockReset().mockResolvedValue(profile);
});

it("saves the choice without touching the stored challenges and hides their picker", async () => {
  mockHelpMutation.mockResolvedValue({ ...profile, ownChallengesOnly: true });
  await renderMobile(<HelperProfileSection />);
  expect(await screen.findByLabelText("helpChallengeAlerts")).toBeTruthy();
  await act(async () => fireEvent(screen.getByLabelText(OWN), "valueChange", true));
  expect(mockHelpMutation).toHaveBeenCalledWith(
    "/api/me/helper-profile",
    { published: true, topicIds: [4], ownChallengesOnly: true },
    "PUT",
  );
  expect(screen.getByLabelText(OWN).props.value).toBe(true);
  expect(screen.queryByLabelText("helpChallengeAlerts")).toBeNull();
});

it("puts the switch back when saving fails", async () => {
  mockHelpMutation.mockRejectedValue(new Error("down"));
  await renderMobile(<HelperProfileSection />);
  await act(async () => fireEvent(await screen.findByLabelText(OWN), "valueChange", true));
  expect(screen.getByLabelText(OWN).props.value).toBe(false);
});

it("is offered to a company without challenges yet", async () => {
  mockApiFetch.mockResolvedValue({ ...profile, challengeOptions: [], challenges: [] });
  await renderMobile(<HelperProfileSection />);
  expect(await screen.findByLabelText(OWN)).toBeTruthy();
});

it("is not offered to someone who represents no company", async () => {
  mockApiFetch.mockResolvedValue({ ...profile, company: null });
  await renderMobile(<HelperProfileSection />);
  expect(await screen.findByLabelText("helpChallengeAlerts")).toBeTruthy();
  expect(screen.queryByLabelText(/helpDeskOwnChallengesOnly/)).toBeNull();
});
