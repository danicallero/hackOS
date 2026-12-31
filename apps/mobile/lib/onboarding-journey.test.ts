jest.mock("./api", () => ({ apiFetch: jest.fn() }));

import type { ResolvedOnboardingStep } from "@hackos/shared/onboarding";
import { apiFetch } from "./api";
import {
  noteOpenedLink,
  noteOpenedNotification,
  resetLaunchDestination,
} from "./launch-destination";
import {
  decideStep,
  journeySteps,
  markOnboardingHandled,
  type OnboardingJourney,
  resetOnboardingHandled,
  shouldPresentOnboarding,
} from "./onboarding-journey";
import { notifySignOut } from "./sign-out-events";
import type { Me } from "./types";

type Profile = NonNullable<NonNullable<Parameters<typeof journeySteps>[2]>["profile"]>;

const me = { id: 1, hasEventAccess: true, accountState: "active", dietaryLocked: false } as Me;
const step = (
  name: ResolvedOnboardingStep["step"],
  status: ResolvedOnboardingStep["status"],
): ResolvedOnboardingStep => ({
  step: name,
  status,
  required: false,
  deferredUntil: null,
  decided: true,
  actions: [],
});
const local = { answered: ["notifications" as const], profile: null };
const journey = (...steps: ResolvedOnboardingStep[]): OnboardingJourney => ({
  eventKey: "default",
  revision: 1,
  steps,
});

beforeEach(() => {
  resetOnboardingHandled();
  resetLaunchDestination();
  jest.mocked(apiFetch).mockReset();
});

describe("journeySteps", () => {
  it("lists what still awaits an answer, put off with Later included", () => {
    expect(
      journeySteps(
        journey(
          step("dietary", "completed"),
          step("networking", "declined"),
          step("mentor_profile", "skipped"),
          step("rsvp", "deferred"),
          step("notifications", "pending"),
        ),
        me,
        { answered: [], profile: null },
      ),
    ).toEqual(["rsvp", "notifications"]);
  });

  it("asks about both profiles in one step until either is answered (H55, H61)", () => {
    const both = journey(step("networking", "pending"), step("mentor_profile", "deferred"));
    expect(journeySteps(both, me, local)).toEqual(["both"]);
    const shared = { ...local, profile: { directoryVisible: true } as Profile };
    expect(journeySteps(both, me, shared)).toEqual(["mentor_profile"]);
    expect(
      journeySteps(
        journey(step("networking", "pending"), step("mentor_profile", "declined")),
        me,
        local,
      ),
    ).toEqual(["networking"]);
  });

  it("asks each phone about notifications only where the server has that step (#1965)", () => {
    const fresh = { answered: [], profile: null };
    expect(journeySteps(journey(step("notifications", "completed")), me, fresh)).toEqual([
      "notifications",
    ]);
    expect(journeySteps(journey(step("mentor_profile", "declined")), me, fresh)).toEqual([]);
  });

  it("leaves identity, share and completion to the web", () => {
    expect(
      journeySteps(
        journey(
          step("profile", "pending"),
          step("share", "pending"),
          step("completion", "pending"),
        ),
        me,
        local,
      ),
    ).toEqual([]);
  });

  it("does not ask for dietary data the person can no longer change", () => {
    const locked = { ...me, dietaryLocked: true } as Me;
    expect(journeySteps(journey(step("dietary", "pending")), locked, local)).toEqual([]);
  });

  it("reads dietary data back only when it was not answered for this edition and can change", () => {
    const answered = {
      ...me,
      foodIntolerances: [],
      dietaryConfirmedAt: "2026-01-01",
    } as unknown as Me;
    const undecided = journey({ ...step("dietary", "completed"), decided: false });
    expect(journeySteps(undecided, answered, local)).toEqual(["dietary_review"]);
    expect(journeySteps(journey(step("dietary", "completed")), answered, local)).toEqual([]);
    expect(journeySteps(undecided, { ...answered, dietaryLocked: true } as Me, local)).toEqual([]);
  });

  it("is empty until the journey and the person are known", () => {
    expect(journeySteps(null, me, local)).toEqual([]);
    expect(journeySteps(journey(step("dietary", "pending")), null, local)).toEqual([]);
  });
});

describe("shouldPresentOnboarding", () => {
  const ready = {
    me,
    offline: false,
    navigationReady: true,
    sessionPending: false,
    foreground: true,
    pathname: "/schedule",
    steps: ["dietary" as const],
  };

  it("opens once per session while steps are open", () => {
    expect(shouldPresentOnboarding(ready)).toBe(true);
    markOnboardingHandled(1);
    expect(shouldPresentOnboarding(ready)).toBe(false);
    void notifySignOut();
    expect(shouldPresentOnboarding(ready)).toBe(true);
  });

  it("brings a step put off back in a new process, not on return from the background", () => {
    const steps = journeySteps(journey(step("rsvp", "deferred")), me, local);
    markOnboardingHandled(1);
    expect(shouldPresentOnboarding({ ...ready, steps, foreground: false })).toBe(false);
    expect(shouldPresentOnboarding({ ...ready, steps })).toBe(false);
    resetOnboardingHandled();
    expect(shouldPresentOnboarding({ ...ready, steps })).toBe(true);
  });

  it.each([
    ["a notification", () => noteOpenedNotification()],
    ["a link", () => noteOpenedLink("hackos:///schedule")],
  ])("never covers what %s opened", (_, open) => {
    open();
    expect(shouldPresentOnboarding(ready)).toBe(false);
    resetLaunchDestination();
    expect(shouldPresentOnboarding(ready)).toBe(true);
  });

  it("stays away without steps, without event access, offline and over scanners", () => {
    expect(shouldPresentOnboarding({ ...ready, steps: [] })).toBe(false);
    expect(shouldPresentOnboarding({ ...ready, me: { ...me, hasEventAccess: false } as Me })).toBe(
      false,
    );
    expect(shouldPresentOnboarding({ ...ready, offline: true })).toBe(false);
    expect(shouldPresentOnboarding({ ...ready, pathname: "/scan" })).toBe(false);
    expect(shouldPresentOnboarding({ ...ready, pathname: "/onboarding" })).toBe(false);
  });

  it.each([
    "/others/rsvps",
    "/others/dietary",
    "/notification-onboarding",
  ])("never opens over %s, where the person is already answering", (pathname) => {
    expect(shouldPresentOnboarding({ ...ready, pathname })).toBe(false);
  });
});

describe("decideStep", () => {
  it("puts the decision to the step endpoint", async () => {
    jest.mocked(apiFetch).mockResolvedValue({});
    await decideStep("networking", "decline");
    expect(apiFetch).toHaveBeenCalledWith(
      "/api/me/onboarding/networking",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ action: "decline" }) }),
    );
  });
});
