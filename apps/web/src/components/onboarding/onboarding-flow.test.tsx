import type { OnboardingAction, ResolvedOnboardingStep } from "@hackos/shared/onboarding";
import { act, useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import type { OnboardingState } from "@/lib/onboarding";
import { setupBrowserStorage } from "@/test/memory-storage";

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  decide: vi.fn(),
  replace: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  dirty: false,
  toastError: vi.fn(),
  role: "Participant" as string | null,
  locks: { profileLocked: false, dietaryLocked: false },
  attendance: {} as Record<string, unknown>,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace, push: mocks.push }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    t: (key: string, values?: Record<string, string | number>) =>
      values ? `${key}:${JSON.stringify(values)}` : key,
    language: "es",
  }),
  pickText: (text: Record<string, string>, language: string) => text[language] ?? "",
}));
vi.mock("@/lib/toast", () => ({ toast: { error: mocks.toastError } }));
vi.mock("@/lib/session", () => ({
  useSessionContext: () => ({
    me: {
      id: 7,
      edition: { eventKey: "hacktest", name: "HackTest" },
      visibleRoleName: mocks.role,
      hasEventAccess: true,
      roles: [],
      ...mocks.locks,
      ...mocks.attendance,
    },
    refresh: mocks.refresh,
  }),
}));
vi.mock("@/lib/onboarding", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/onboarding")>()),
  readOnboarding: mocks.read,
  decideStep: mocks.decide,
}));
vi.mock("@/hooks/use-server-resource", () => ({
  useServerResource: (_key: unknown, fetcher: (s: AbortSignal) => Promise<OnboardingState>) => {
    const [data, setData] = useState<OnboardingState | null>(null);
    const [nonce, setNonce] = useState(0);
    // biome-ignore lint/correctness/useExhaustiveDependencies: nonce reloads.
    useEffect(() => {
      void fetcher(new AbortController().signal).then(setData);
    }, [nonce]);
    return {
      data,
      error: null,
      loading: !data,
      reload: () => setNonce((n) => n + 1),
      mutate: setData,
    };
  },
}));
// Step bodies are exercised in their own tests; here each exposes the decision callbacks.
vi.mock("@/components/onboarding/onboarding-steps", async () => {
  const React = await import("react");
  const LeaveContext = React.createContext<{ current: unknown } | null>(null);
  return {
    LeaveContext,
    STEP_TITLES: new Proxy({}, { get: (_t, name) => `title:${String(name)}` }),
    STEP_LEADS: new Proxy({}, { get: (_t, name) => `lead:${String(name)}` }),
    STEP_DESCRIPTIONS: new Proxy({}, { get: (_t, name) => `desc:${String(name)}` }),
    ProfileStep: function ProfileStep({
      allowed,
      decide,
    }: {
      allowed: string[];
      decide: (a: OnboardingAction) => void;
    }) {
      const leave = React.useContext(LeaveContext);
      React.useEffect(() => {
        if (!leave) return;
        leave.current = { dirty: mocks.dirty, submit: () => decide("complete") };
        return () => {
          leave.current = null;
        };
      }, [leave, decide]);
      return (
        <div>
          {allowed.includes("skip") && (
            <button type="button" onClick={() => decide("skip")}>
              skip
            </button>
          )}
          {allowed.includes("defer") && (
            <button type="button" onClick={() => decide("defer")}>
              later
            </button>
          )}
        </div>
      );
    },
    NotificationsStep: () => <p>notifications-body</p>,
    ShareStep: () => <p>share-body</p>,
    CompletionStep: () => <p>completion-body</p>,
  };
});
vi.mock("@/components/onboarding/networking-step", () => ({
  NetworkingStep: ({ decide }: { decide: (a: OnboardingAction) => void }) => (
    <div>
      <button type="button" onClick={() => decide("complete")}>
        create
      </button>
      <button type="button" onClick={() => decide("decline")}>
        decline
      </button>
      <button type="button" onClick={() => decide("defer")}>
        later
      </button>
    </div>
  ),
}));
vi.mock("@/components/onboarding/mentor-step", () => ({ MentorStep: () => <p>mentor-body</p> }));
vi.mock("@/components/onboarding/both-profiles-step", () => ({
  BothProfilesStep: () => <p>both-body</p>,
}));
vi.mock("@/components/onboarding/rsvp-step", () => ({ RsvpStep: () => <p>rsvp-body</p> }));

vi.mock("@/components/onboarding/dietary-step", () => ({
  DietaryStep: ({ decide }: { decide: (a: OnboardingAction) => void }) => (
    <button type="button" onClick={() => decide("complete")}>
      dietary-correct
    </button>
  ),
}));

import { OnboardingFlow } from "@/components/onboarding/onboarding-flow";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const step = (
  name: ResolvedOnboardingStep["step"],
  status: ResolvedOnboardingStep["status"],
  actions: OnboardingAction[] = status === "pending"
    ? ["complete", "defer", "skip", "decline"]
    : [],
  required = false,
): ResolvedOnboardingStep => ({
  step: name,
  status,
  required,
  deferredUntil: null,
  decided: status !== "pending",
  actions,
});

const journey = (
  overrides: Partial<Record<string, ResolvedOnboardingStep>> = {},
): OnboardingState => ({
  eventKey: "hackudc-2027",
  revision: 1,
  steps: (
    [
      step("welcome", "completed"),
      step("profile", "completed"),
      step("networking", "pending"),
      step("rsvp", "pending"),
      step("completion", "pending"),
    ] as ResolvedOnboardingStep[]
  ).flatMap((s) => (s.step in overrides ? (overrides[s.step] ?? []) : s)),
});

let container: HTMLDivElement;
let root: Root;

async function mountIntro() {
  await act(async () => root.render(<OnboardingFlow />));
  await act(async () => undefined);
}
async function mount() {
  await mountIntro();
  for (const start of ["onboardingStart", "onboardingContinue"])
    if ([...container.querySelectorAll("button")].some((b) => b.textContent === start))
      return click(start);
}
const address = () => `${window.location.pathname}${window.location.search}`;
const click = async (label: string) => {
  const button = [...container.querySelectorAll("button")].find((b) => b.textContent === label);
  if (!button) throw new Error(`no button ${label}`);
  await act(async () => button.click());
};

setupBrowserStorage();

beforeEach(() => {
  mocks.dirty = false;
  for (const mock of Object.values(mocks)) if (typeof mock === "function") mock.mockReset();
  mocks.role = "Participant";
  mocks.locks = { profileLocked: false, dietaryLocked: false };
  window.history.replaceState(null, "", "/onboarding");
  mocks.read.mockResolvedValue(journey());
  mocks.decide.mockResolvedValue(undefined);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("OnboardingFlow", () => {
  it("resumes at the first pending step and marks it as the current one", async () => {
    await mount();
    expect(container.querySelector("h1")?.textContent).toBe("title:networking");
    const current = container.querySelector('[aria-current="step"]');
    expect(current?.getAttribute("aria-label")).toBe("title:networking");
    // Finished steps stay listed, so they can be reopened; welcome and completion only frame them.
    expect(container.querySelectorAll("nav li").length).toBe(3);
    expect(container.textContent).toContain("create");
  });

  it("persists create, decline and later as three distinct answers", async () => {
    const outcomes: Record<string, OnboardingAction> = {};
    for (const label of ["create", "decline", "later"]) {
      mocks.decide.mockClear();
      mocks.read.mockResolvedValue(journey());
      act(() => root.unmount());
      window.history.replaceState(null, "", "/onboarding");
      root = createRoot(container);
      await mount();
      await click(label);
      const [stepName, action] = mocks.decide.mock.calls[0];
      expect(stepName).toBe("networking");
      outcomes[label] = action;
    }
    expect(outcomes).toEqual({ create: "complete", decline: "decline", later: "defer" });
  });

  it("moves on to the next pending step after a decision and re-reads the server state", async () => {
    mocks.read
      .mockResolvedValueOnce(journey())
      .mockResolvedValueOnce(journey({ networking: step("networking", "declined") }));
    await mount();
    await click("decline");
    expect(mocks.decide).toHaveBeenCalledTimes(1);
    expect(address()).toBe("/onboarding?step=rsvp");
    expect(container.textContent).toContain("rsvp-body");
  });

  it("offers Skip only when the server allows it; a required step can only be put off", async () => {
    mocks.read.mockResolvedValue(
      journey({
        profile: step("profile", "pending", ["complete", "defer"], true),
        networking: step("networking", "completed"),
      }),
    );
    await mount();
    expect(container.textContent).toContain("title:profile");
    expect(container.textContent).toContain("later");
    expect(container.textContent).not.toContain("skip");
  });

  it("does not depend on the person's role: only the server's steps are rendered", async () => {
    const seen: string[] = [];
    for (const role of ["Participant", "Sponsor", null]) {
      mocks.role = role;
      mocks.read.mockResolvedValue(journey({ rsvp: undefined }));
      act(() => root.unmount());
      root = createRoot(container);
      await mount();
      seen.push(
        [...container.querySelectorAll("nav li")]
          .map((li) => li.textContent?.split(" ")[0])
          .join(","),
      );
    }
    expect(new Set(seen).size).toBe(1);
  });

  it("leaves the shell reachable after the last step and on a failed save keeps the step", async () => {
    mocks.decide.mockRejectedValueOnce(new Error("offline"));
    await mount();
    await click("create");
    expect(mocks.push).not.toHaveBeenCalledWith("/event");
    expect(mocks.toastError).toHaveBeenCalledWith("onboardingCouldNotSave", {
      compactTitle: "title:networking",
    });
    expect(container.querySelector("h1")?.textContent).toBe("title:networking");
  });

  it("moves on when saving the answers had already finished the step (409)", async () => {
    mocks.decide.mockRejectedValueOnce(new ApiError(409, "conflict", "Already decided"));
    mocks.read
      .mockResolvedValueOnce(journey())
      .mockResolvedValue(journey({ networking: step("networking", "completed") }));
    await mount();
    await click("create");
    expect(mocks.toastError).not.toHaveBeenCalled();
    expect(container.querySelector("h1")?.textContent).toBe("title:rsvp");
  });

  it("moves on when the step closed meanwhile (404)", async () => {
    mocks.decide.mockRejectedValueOnce(new ApiError(404, "not_found", "Not applicable"));
    mocks.read
      .mockResolvedValueOnce(journey())
      .mockResolvedValue(journey({ networking: undefined }));
    await mount();
    await click("create");
    expect(mocks.toastError).not.toHaveBeenCalled();
    expect(container.querySelector("h1")?.textContent).toBe("title:rsvp");
  });

  it("keeps the step when a conflict leaves the answer unrecorded", async () => {
    mocks.decide.mockRejectedValueOnce(new ApiError(409, "conflict", "Account closed"));
    await mount();
    await click("create");
    expect(mocks.toastError).toHaveBeenCalled();
    expect(container.querySelector("h1")?.textContent).toBe("title:networking");
  });

  it("moves on without writing when a step that was already answered is decided again", async () => {
    window.history.replaceState(null, "", "/onboarding?step=profile");
    mocks.read.mockResolvedValue(journey({ profile: step("profile", "completed", ["skip"]) }));
    await mount();
    expect(container.textContent).toContain("skip");
    await click("skip");
    expect(mocks.decide).not.toHaveBeenCalled();
    expect(container.querySelector("h1")?.textContent).toBe("title:networking");
  });

  it("marks completed steps with a done label", async () => {
    mocks.read
      .mockResolvedValueOnce(journey())
      .mockResolvedValueOnce(journey({ networking: step("networking", "completed") }));
    await mount();
    await click("create");
    const labels = [...container.querySelectorAll("nav button")].map((b) =>
      b.getAttribute("aria-label"),
    );
    expect(labels).toEqual([
      "title:profile, onboardingStatusDone",
      "title:networking, onboardingStatusDone",
      "title:rsvp",
    ]);
  });

  it("welcomes a first visit to the event and starts at the first step", async () => {
    mocks.read.mockResolvedValue(
      journey({ profile: { ...step("profile", "completed"), decided: false } }),
    );
    await mountIntro();
    expect(container.querySelector("h1")?.textContent).toBe(
      'onboardingWelcomeTitle:{"event":"HackTest"}',
    );
    const items = [...container.querySelectorAll("li")].map((li) => li.textContent);
    expect(items).toEqual([
      "title:profiledesc:profile",
      "title:networkingdesc:networking",
      "title:rsvpdesc:rsvp",
    ]);
    // Data from the invite is read back first, and confirming it is recorded.
    await click("onboardingStart");
    expect(container.querySelector("h1")?.textContent).toBe("title:profile");
  });

  it("resumes with what is done, and opens a finished step to edit it without losing the way", async () => {
    mocks.read.mockResolvedValue(journey({ rsvp: step("rsvp", "declined") }));
    await mountIntro();
    expect(container.querySelector("h1")?.textContent).toBe("onboardingResumeTitle");
    expect(container.textContent).toContain('onboardingResumeSub:{"done":2,"total":3}');
    await click("edit title:profile");
    expect(container.querySelector("h1")?.textContent).toBe("title:profile");
    expect(address()).toBe("/onboarding?step=profile");
    await act(async () =>
      container.querySelector<HTMLButtonElement>("[aria-label=onboardingBack]")?.click(),
    );
    expect(container.querySelector("h1")?.textContent).toBe("onboardingResumeTitle");
    await click("onboardingContinue");
    expect(container.querySelector("h1")?.textContent).toBe("title:networking");
  });

  it("records a change of mind on a step that had been turned down", async () => {
    window.history.replaceState(null, "", "/onboarding?step=networking");
    mocks.read.mockResolvedValue(journey({ networking: step("networking", "declined") }));
    await mountIntro();
    await click("create");
    expect(mocks.decide).toHaveBeenCalledWith("networking", "complete");
  });

  it("says who a first visit joins as, naming a representative's companies", async () => {
    mocks.attendance = {
      attendanceKind: "sponsor",
      roles: [{ name: "Sponsor", isVisible: true, seedKey: "sponsor" }],
    };
    mocks.read.mockResolvedValue({
      ...journey({ profile: { ...step("profile", "completed"), decided: false } }),
      companies: [
        { id: 1, name: "Faro Data" },
        { id: 2, name: "Orbital Labs" },
      ],
    });
    await mountIntro();
    expect(container.textContent).toContain(
      'onboardingJoiningAsRep:{"companies":"Faro Data y Orbital Labs"}',
    );
    mocks.attendance = {};
  });

  it("says the highest visible role a first visit joins with, not the attendance kind (H8)", async () => {
    mocks.attendance = { attendanceKind: "participant", visibleRoleName: "Mentor" };
    mocks.read.mockResolvedValue(
      journey({ profile: { ...step("profile", "completed"), decided: false } }),
    );
    await mountIntro();
    expect(container.textContent).toContain('onboardingJoiningAs:{"role":"Mentor"}');
    mocks.attendance = {};
  });

  it("lets the person leave the intro for the app", async () => {
    await mountIntro();
    await click("onboardingFinishLater");
    expect(mocks.push).toHaveBeenCalledWith("/event");
  });

  it("opens a step put off with Later instead of bouncing back from the banner", async () => {
    mocks.read.mockResolvedValue(
      journey({
        networking: step("networking", "deferred"),
        rsvp: step("rsvp", "completed"),
        completion: step("completion", "completed"),
      }),
    );
    await mountIntro();
    expect(mocks.replace).not.toHaveBeenCalledWith("/event");
    await click("onboardingContinue");
    expect(container.querySelector("h1")?.textContent).toBe("title:networking");
  });

  it("shows the two profiles as one step while neither is answered (H55, H61)", async () => {
    mocks.read.mockResolvedValue(journey({ rsvp: step("mentor_profile", "pending") }));
    await mountIntro();
    expect([...container.querySelectorAll("li")].map((li) => li.textContent)).toContain(
      "title:bothdesc:both",
    );
    await click("onboardingStart");
    expect(address()).toBe("/onboarding?step=both&part=ask");
    expect(container.textContent).toContain("both-body");
  });

  it("leaves the image to post for the end, unless the event requires it (H59)", async () => {
    const withShare = (required: boolean) => {
      const base = journey({
        networking: step("networking", "completed"),
        rsvp: step("rsvp", "completed"),
      });
      return {
        ...base,
        steps: [
          ...base.steps.filter((item) => item.step !== "completion"),
          step("share", "pending", ["complete", "defer"], required),
          step("completion", "pending"),
        ],
      };
    };
    mocks.read.mockResolvedValue(withShare(false));
    await mountIntro();
    expect(container.querySelector("h1")?.textContent).toBe("title:completion");

    act(() => root.unmount());
    root = createRoot(container);
    window.history.replaceState(null, "", "/onboarding?step=share");
    await mountIntro();
    expect(container.textContent).toContain("share-body");
    await act(async () =>
      container.querySelector<HTMLButtonElement>("[aria-label=onboardingBack]")?.click(),
    );
    expect(address()).toBe("/onboarding?step=completion");

    act(() => root.unmount());
    root = createRoot(container);
    window.history.replaceState(null, "", "/onboarding");
    mocks.read.mockResolvedValue(withShare(true));
    await mount();
    expect(container.querySelector("h1")?.textContent).toBe("title:share");
  });

  it("puts off a step the event needs, but not the image opened from the last page", async () => {
    const base = journey();
    mocks.read.mockResolvedValue({
      ...base,
      steps: [
        ...base.steps.filter((item) => item.step !== "completion"),
        step("share", "pending"),
        step("completion", "pending"),
      ],
    });
    await mount();
    expect(container.querySelector("h1")?.textContent).toBe("title:networking");
    const text = (label: string) =>
      [...container.querySelectorAll("button")].some((b) => b.textContent === label);
    expect(text("onboardingLater")).toBe(true);
    await click("onboardingLater");
    expect(mocks.decide).toHaveBeenCalledWith("networking", "defer");
    expect(mocks.push).not.toHaveBeenCalledWith("/event");

    expect(container.querySelector("h1")?.textContent).toBe("title:rsvp");
    act(() => root.unmount());
    root = createRoot(container);
    window.history.replaceState(null, "", "/onboarding?step=share");
    await mountIntro();
    expect(container.textContent).toContain("share-body");
    expect(text("onboardingLater")).toBe(false);
  });

  it("offers the way out only on the overview, returning where the person came from", async () => {
    const finishLater = () =>
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "onboardingFinishLater",
      );
    window.history.replaceState(null, "", "/onboarding?next=/event/7");
    await mountIntro();
    expect(finishLater()).toBeDefined();
    await click("onboardingStart");
    expect(container.querySelector("h1")?.textContent).toBe("title:networking");
    expect(finishLater()).toBeUndefined();

    act(() => root.unmount());
    window.history.replaceState(null, "", "/onboarding?next=/event/7");
    root = createRoot(container);
    await mountIntro();
    await click("onboardingFinishLater");
    expect(mocks.decide).not.toHaveBeenCalled();
    expect(mocks.push).toHaveBeenCalledWith("/event/7");
  });

  it("moves focus to the new step's title", async () => {
    await mountIntro();
    expect(document.activeElement).toBe(document.body);
    await click("onboardingStart");
    expect(document.activeElement?.textContent).toBe("title:networking");
  });

  it("goes straight home when nothing is left to answer", async () => {
    mocks.read.mockResolvedValue(
      journey({
        networking: step("networking", "completed"),
        rsvp: step("rsvp", "completed"),
        completion: step("completion", "completed"),
      }),
    );
    await mountIntro();
    expect(mocks.replace).toHaveBeenCalledWith("/event");
  });

  it("welcomes somebody whose invitation form already answered steps, and does not ask again (H9)", async () => {
    await mountIntro();
    expect(container.querySelector("h1")?.textContent).toContain("onboardingWelcomeTitle");
    expect(container.textContent).toContain("edit title:profile");
    await click("onboardingStart");
    expect(container.querySelector("h1")?.textContent).toBe("title:networking");
  });

  it("neither asks for locked data nor walks through it, but lets it be opened (H7)", async () => {
    mocks.locks = { profileLocked: true, dietaryLocked: true };
    mocks.read.mockResolvedValue(
      journey({ profile: step("dietary", "pending"), welcome: undefined }),
    );
    await mountIntro();
    const row = [...container.querySelectorAll("li")].find((li) =>
      li.textContent?.includes("title:dietary"),
    );
    expect(row?.querySelector("button")?.textContent).toBe("onboardingReview title:dietary");
    await click("onboardingStart");
    expect(container.querySelector("h1")?.textContent).toBe("title:networking");
  });

  it("shows the organizer's message on the welcome and records it on the way in", async () => {
    mocks.read.mockResolvedValue({
      ...journey({ welcome: step("welcome", "pending"), profile: undefined }),
      welcomeMessage: { es: "Hola" },
    });
    await mountIntro();
    expect(container.textContent).toContain("Hola");
    expect(container.querySelector("h1")?.textContent).toContain("onboardingWelcomeTitle");
    await click("onboardingStart");
    expect(mocks.decide).toHaveBeenCalledWith("welcome", "complete");
    expect(container.querySelector("h1")?.textContent).toBe("title:networking");
  });

  it("renders the completion step when it is requested", async () => {
    window.history.replaceState(null, "", "/onboarding?step=completion");
    mocks.read.mockResolvedValue(journey({ networking: step("networking", "completed") }));
    await mount();
    expect(container.textContent).toContain("completion-body");
  });

  it("saves a step's edits before moving to the marker the person chose", async () => {
    window.history.replaceState(null, "", "/onboarding?step=profile");
    mocks.read.mockResolvedValue(
      journey({ profile: step("profile", "pending", ["complete", "skip"]) }),
    );
    mocks.dirty = true;
    await mount();
    const markers = [...container.querySelectorAll("nav button")];
    // Markers: profile, networking, rsvp; head for the last one.
    await act(async () => (markers[2] as HTMLButtonElement).click());
    expect(mocks.decide).toHaveBeenCalledWith("profile", "complete");
    expect(address()).toBe("/onboarding?step=rsvp");
  });

  it("moves straight to the marker when the step has no unsaved edits", async () => {
    window.history.replaceState(null, "", "/onboarding?step=profile");
    mocks.read.mockResolvedValue(
      journey({ profile: step("profile", "pending", ["complete", "skip"]) }),
    );
    await mount();
    const markers = [...container.querySelectorAll("nav button")];
    await act(async () => (markers[2] as HTMLButtonElement).click());
    expect(mocks.decide).not.toHaveBeenCalled();
    expect(address()).toBe("/onboarding?step=rsvp");
  });
});
