import { act, useEffect, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const mocks = vi.hoisted(() => ({
  me: {} as Record<string, unknown>,
  patch: vi.fn(),
  refresh: vi.fn().mockResolvedValue(undefined),
  saved: vi.fn(),
  getPreferences: vi.fn(),
  completeOnboarding: vi.fn(),
}));
vi.mock("@/lib/notifications", () => ({
  notificationsApi: {
    getPreferences: mocks.getPreferences,
    completeOnboarding: mocks.completeOnboarding,
  },
}));

vi.mock("@/lib/session", () => ({
  useSessionContext: () => ({ me: mocks.me, refresh: mocks.refresh }),
}));
vi.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {},
  api: { get: vi.fn(), patch: mocks.patch },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/i18n", () => ({
  languageName: (language: string) => language,
  pickText: (text: Record<string, string>) => text.en,
  useLocale: () => ({ language: "en", t: (key: string) => key }),
}));
vi.mock("@/hooks/use-unsaved-changes-guard", () => ({ useUnsavedChangesGuard: () => {} }));
vi.mock("@/hooks/use-shirt-sizes", () => ({ useShirtSizes: () => ({ sizes: [], error: null }) }));
vi.mock("@/hooks/use-food-intolerances", () => ({
  useFoodIntolerances: () => ({ intolerances: [{ id: 3, label: { en: "Gluten" } }], error: null }),
}));
vi.mock("@/hooks/use-own-helper-profile", () => ({
  useOwnHelperProfile: () => ({ data: null }),
}));
vi.mock("@/components/help-desk/availability-editor", () => ({ AvailabilityEditor: () => null }));
vi.mock("@/components/onboarding/social-sharing", () => ({ SocialSharing: () => null }));
vi.mock("@/components/profile/public-profile-card", () => ({ PublicProfileCard: () => null }));
vi.mock("@/components/common/multi-select", () => ({ MultiSelect: () => null }));
vi.mock("@/components/profile/mentor-profile-editor", () => ({
  MentorProfileEditor: function Editor({
    onSaved,
    onDirtyChange,
    publishOnSave,
  }: {
    onSaved: () => void;
    onDirtyChange: (dirty: boolean) => void;
    publishOnSave: boolean;
  }) {
    useEffect(() => onDirtyChange(true), [onDirtyChange]);
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          mocks.saved(publishOnSave);
          onSaved();
        }}
      />
    );
  },
}));

import { DietaryStep } from "./dietary-step";
import {
  LeaveContext,
  type LeaveHandle,
  MentorStep,
  NotificationsStep,
  type StepProps,
} from "./onboarding-steps";

let container: HTMLDivElement;
let root: Root;
const decide = vi.fn();
const props = (overrides: Partial<StepProps> = {}): StepProps => ({
  allowed: ["complete", "defer", "skip", "decline"],
  status: "pending",
  pending: false,
  decide,
  ...overrides,
});
const titleOf = (button: Element) => {
  const title = button.getAttribute("aria-labelledby");
  return (title ? document.getElementById(title) : button)?.textContent;
};
const button = (label: string) =>
  [
    ...container.querySelectorAll<HTMLButtonElement | HTMLInputElement>(
      "button, input[type=radio]",
    ),
  ].find((item) => titleOf(item) === label);
const chosen = (label: string) => (button(label) as HTMLInputElement).checked;
const click = (label: string) =>
  act(async () => {
    const found = button(label);
    if (!found) throw new Error(`no button ${label}`);
    found.click();
  });

beforeEach(() => {
  decide.mockReset();
  mocks.patch.mockReset().mockResolvedValue({});
  mocks.saved.mockReset();
  mocks.me = {
    id: 7,
    name: "Ana",
    surname: "Pérez",
    language: "en",
    shirtSize: "M",
    foodIntolerances: [],
    foodIntoleranceNotes: null,
    dietaryConfirmedAt: null,
    profileLocked: false,
    dietaryLocked: false,
  };
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("DietaryStep (#933, H7)", () => {
  it("never takes an untouched question for an answer", async () => {
    await act(async () => root.render(<DietaryStep {...props()} />));
    expect(button("onboardingContinue")?.disabled).toBe(false);
    await click("onboardingContinue");
    expect(mocks.patch).not.toHaveBeenCalled();
    expect(decide).not.toHaveBeenCalled();
    const group = container.querySelector('[role="radiogroup"]');
    expect(group?.getAttribute("aria-invalid")).toBe("true");
    expect(group?.textContent).toContain("onboardingDietaryChoose");
    await act(async () => new Promise(requestAnimationFrame));
    expect(group?.contains(document.activeElement)).toBe(true);

    await click("onboardingDietaryNone");
    expect(group?.getAttribute("aria-invalid")).toBeNull();
    await click("onboardingContinue");
    expect(mocks.patch).toHaveBeenCalledWith(
      "/api/me",
      expect.objectContaining({ foodIntolerances: [], foodIntoleranceNotes: null }),
    );
    expect(decide).toHaveBeenCalledWith("complete");
  });

  it("asks which restrictions there are before it moves on", async () => {
    await act(async () => root.render(<DietaryStep {...props()} />));
    await click("onboardingDietarySome");
    await click("onboardingContinue");
    expect(mocks.patch).not.toHaveBeenCalled();
    expect(container.textContent).toContain("dietaryRestrictionsMissing");
  });

  it("reads back what the invite form recorded, to confirm or change", async () => {
    Object.assign(mocks.me, {
      foodIntolerances: [3],
      foodIntoleranceNotes: "No nuts",
      dietaryConfirmedAt: "2026-10-01T00:00:00.000Z",
    });
    await act(async () => root.render(<DietaryStep {...props({ allowed: [] })} />));
    expect(container.textContent).toContain("Gluten");
    expect(container.textContent).toContain("No nuts");
    await click("onboardingDietaryChange");
    expect(chosen("onboardingDietarySome")).toBe(true);
    await click("cancel");
    await click("onboardingContinue");
    expect(mocks.patch).not.toHaveBeenCalled();
    expect(decide).toHaveBeenCalledWith("complete");
  });

  it("offers no change once locked, and says who can fix it", async () => {
    Object.assign(mocks.me, { dietaryLocked: true });
    await act(async () => root.render(<DietaryStep {...props({ allowed: [] })} />));
    expect(button("onboardingDietaryChange")).toBeUndefined();
    expect(container.textContent).toContain("onboardingDietaryLocked");
    await click("onboardingContinue");
    expect(decide).toHaveBeenCalledWith("complete");
  });
});

describe("MentorStep (H61, H62)", () => {
  let leave: { current: LeaveHandle | null };
  function Host(step: StepProps) {
    const ref = useRef<LeaveHandle | null>(null);
    leave = ref;
    return (
      <LeaveContext.Provider value={ref}>
        <MentorStep {...step} />
      </LeaveContext.Provider>
    );
  }

  it("shows each option with its consequence, and only the ones the server allows", async () => {
    await act(async () => root.render(<Host {...props()} />));
    expect(container.textContent).toContain("onboardingNotTechnicalBody");
    await click("onboardingContinue");
    expect(container.textContent).toContain("onboardingMentorChoose");
    expect(decide).not.toHaveBeenCalled();
    await click("onboardingNotTechnical");
    expect(chosen("onboardingNotTechnical")).toBe(true);
    expect(decide).not.toHaveBeenCalled();
    await click("onboardingContinue");
    expect(decide).toHaveBeenCalledWith("decline");
  });

  it("turns a question with one allowed answer into that answer's action", async () => {
    await act(async () => root.render(<Host {...props({ allowed: ["complete", "defer"] })} />));
    expect(button("onboardingNotTechnical")).toBeUndefined();
    expect(container.querySelector("input[type=radio]")).toBeNull();
    const yes = button("onboardingMentorYes");
    expect(yes?.disabled).toBe(false);
    await click("onboardingMentorYes");
    expect(container.textContent).toContain("onboardingMentorWhat");
    expect(decide).not.toHaveBeenCalled();
  });

  it("publishes only from its last button; leaving early keeps the edits unpublished", async () => {
    await act(async () => root.render(<Host {...props()} />));
    await click("onboardingMentorYes");
    await click("onboardingContinue");
    let left: boolean | undefined;
    await act(async () => {
      left = await leave.current?.draft?.();
    });
    expect(left).toBe(true);
    expect(mocks.saved).toHaveBeenLastCalledWith(false);
    expect(decide).not.toHaveBeenCalled();

    await click("onboardingContinue");
    await click("onboardingMentorPublish");
    expect(mocks.saved).toHaveBeenLastCalledWith(true);
    expect(decide).toHaveBeenCalledWith("complete");
  });

  it("reopens a finished profile on its fields and keeps it published", async () => {
    await act(async () => root.render(<Host {...props({ status: "completed", allowed: [] })} />));
    expect(container.textContent).not.toContain("onboardingMentorQuestion");
    await click("onboardingContinue");
    await click("onboardingContinue");
    expect(mocks.saved).toHaveBeenLastCalledWith(true);
  });
});

describe("NotificationsStep (H51)", () => {
  it("finishes with the defaults even when the choices could not load", async () => {
    mocks.getPreferences.mockRejectedValue(new Error("Offline"));
    mocks.completeOnboarding.mockResolvedValue({});
    await act(async () => root.render(<NotificationsStep {...props()} />));
    expect(button("onboardingContinue")?.disabled).toBe(false);
    await click("onboardingContinue");
    expect(mocks.completeOnboarding).toHaveBeenCalledWith([]);
    expect(decide).toHaveBeenCalledWith("complete");
  });
});
