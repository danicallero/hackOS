import { act } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";

const mockPush = jest.fn();
const mockRead = jest.fn();
let mockPathname = "/schedule";
let mockMe: Record<string, unknown> = {};

jest.mock("expo-router", () => ({
  usePathname: () => mockPathname,
  useRootNavigationState: () => ({ key: "root" }),
  useRouter: () => ({ push: mockPush }),
}));
jest.mock("@/lib/api", () => ({ apiFetch: () => mockRead() }));
jest.mock("@/lib/me-context", () => ({ useMeContext: () => ({ me: mockMe, offline: false }) }));
jest.mock("@/lib/networking-profile", () => ({ fetchNetworkingProfile: async () => null }));
jest.mock("@/lib/onboarding-device", () => ({
  readDeviceSteps: async () => ["dietary_review", "notifications"],
}));

import { OnboardingPrompts } from "@/components/onboarding-prompts";
import { resetNotificationOnboardingHandled } from "@/lib/notification-onboarding";
import { resetOnboardingHandled } from "@/lib/onboarding-journey";
import { renderMobile } from "./render";

// #933, H59: what is asked on entry, and when it may open.

const journey = (rsvp: string) => ({
  eventKey: "e",
  revision: 1,
  steps: [{ step: "rsvp", status: rsvp }],
});
const prompts = () => <OnboardingPrompts authenticated sessionPending={false} />;

let changeAppState: ((state: AppStateStatus) => void)[] = [];
async function leaveAndComeBack() {
  for (const state of ["background", "active"] as const)
    await act(async () => {
      for (const change of changeAppState) change(state);
    });
}

beforeEach(() => {
  jest.clearAllMocks();
  resetOnboardingHandled();
  resetNotificationOnboardingHandled();
  mockPathname = "/schedule";
  mockMe = { id: 7, hasEventAccess: true, accountState: "active", foodIntolerances: [] };
  changeAppState = [];
  AppState.currentState = "active";
  jest.spyOn(AppState, "addEventListener").mockImplementation((_event, listener) => {
    changeAppState.push(listener as (state: AppStateStatus) => void);
    return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>;
  });
});

it("asks about an activity offered after the onboarding was finished, in the onboarding", async () => {
  mockRead.mockResolvedValue(journey("completed"));
  await renderMobile(prompts());
  expect(mockPush).not.toHaveBeenCalled();
  mockRead.mockResolvedValue(journey("pending"));
  await leaveAndComeBack();
  expect(mockPush.mock.calls).toEqual([["/onboarding"]]);
});

it("does not open over the page where the person answers, nor when they leave it", async () => {
  mockRead.mockResolvedValue(journey("completed"));
  const { rerender } = await renderMobile(prompts());
  mockPathname = "/others/rsvps";
  await rerender(prompts());
  mockRead.mockResolvedValue(journey("pending"));
  await leaveAndComeBack();
  mockPathname = "/others/account";
  await rerender(prompts());
  expect(mockPush).not.toHaveBeenCalled();
});

it("still asks later when the page was visited with nothing pending", async () => {
  mockRead.mockResolvedValue(journey("completed"));
  mockPathname = "/others/rsvps";
  const { rerender } = await renderMobile(prompts());
  mockPathname = "/schedule";
  await rerender(prompts());
  mockRead.mockResolvedValue(journey("pending"));
  await leaveAndComeBack();
  expect(mockPush.mock.calls).toEqual([["/onboarding"]]);
});

it("stands in with the email question only while the onboarding cannot be read", async () => {
  mockMe = { ...mockMe, notificationOnboardingRequired: true };
  mockRead.mockRejectedValue(new Error("network"));
  await renderMobile(prompts());
  expect(mockPush.mock.calls).toEqual([["/notification-onboarding"]]);
});
