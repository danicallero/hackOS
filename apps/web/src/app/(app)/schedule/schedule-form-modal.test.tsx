import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logisticsApi, type PublicScheduleItem, type ScheduleInput } from "@/lib/logistics";
import type { RsvpKind } from "@/lib/rsvp";
import {
  cleanScheduleForm,
  emptyScheduleForm,
  mergeScheduleTranslationsRefresh,
  ScheduleFormModal,
  scheduleDuplicateForm,
} from "./schedule-form-modal";

// #966

vi.mock("@/lib/logistics", () => ({
  logisticsApi: {
    scheduleTranslateAvailability: vi.fn().mockResolvedValue({ available: false }),
    saveScheduleTranslations: vi.fn(),
    scheduleOwnerCandidates: vi.fn().mockResolvedValue({ users: [] }),
  },
}));
const slotMocks = vi.hoisted(() => ({ assignmentOptions: vi.fn(), assignAsStaff: vi.fn() }));
vi.mock("@/lib/sponsor-slots", () => ({ sponsorSlotsApi: slotMocks }));
vi.mock("@/lib/queue", () => ({
  listEnterprises: vi.fn().mockResolvedValue([{ id: 7, name: "Acme" }]),
}));
vi.mock("@/hooks/use-audience-roles", () => ({
  useAudienceRoles: () => ({
    roles: [{ id: 5, name: "Speaker" }],
    names: new Map([[5, "Speaker"]]),
  }),
}));
vi.mock("@/components/common/rsvp-audience-select", () => ({
  AudienceRolesStatus: () => null,
  RsvpAudienceRows: ({ id, onChange }: { id: string; onChange: (roleIds: number[]) => void }) => (
    <button type="button" id={id} onClick={() => onChange([5])}>
      pick-role
    </button>
  ),
}));
const rsvpMocks = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("@/hooks/use-rsvp-settings", () => ({
  useRsvpSettings: () => ({
    settings: {
      activityId: 9,
      scheduleId: 3,
      isMeal: false,
      enabled: false,
      kinds: [],
      roleIds: [],
      nameI18n: null,
      descriptionI18n: null,
      rsvpDate: null,
      closesAt: null,
      defaults: { name: "Workshop", description: null, date: "x", closesAt: "x" },
      counts: null,
    },
    loadError: false,
    reload: vi.fn(),
    save: rsvpMocks.save,
  }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const t = (key: string, values?: { language?: string }) => values?.language ?? key;
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t, language: "en" }) }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;
class StubResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as typeof globalThis & { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
  StubResizeObserver as unknown as typeof ResizeObserver;

const base: ScheduleInput = {
  ...emptyScheduleForm("en"),
  title: "Workshop",
  startsAt: "2026-10-11T10:00",
  endsAt: "2026-10-11T11:00",
};

let container: HTMLDivElement;
let root: Root;
let onSubmit: ReturnType<
  typeof vi.fn<
    (
      values: ScheduleInput,
      owners: unknown[],
      rsvp?: { enabled: true; kinds: RsvpKind[] },
    ) => Promise<PublicScheduleItem>
  >
>;

async function render(
  initial: ScheduleInput,
  scheduleId?: number,
  initialSpeakers: { userId: number; name: string; avatarUrl: null }[] = [],
  claim?: { id: number; name: string },
) {
  await act(async () => {
    root.render(
      <ScheduleFormModal
        open
        onOpenChange={vi.fn()}
        title="edit"
        initial={initial}
        scheduleId={scheduleId}
        initialSpeakers={initialSpeakers}
        claim={claim}
        onSubmit={onSubmit}
      />,
    );
  });
}

const audienceSwitch = () => document.querySelector<HTMLInputElement>("#live-activity-audience");

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  onSubmit = vi
    .fn<
      (
        values: ScheduleInput,
        owners: unknown[],
        rsvp?: { enabled: true; kinds: RsvpKind[] },
      ) => Promise<PublicScheduleItem>
    >()
    .mockResolvedValue({ id: 1 } as PublicScheduleItem);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("ScheduleFormModal Live Activity audience switch", () => {
  it("is offered for an item without audience roles", async () => {
    await render(base);
    expect(audienceSwitch()).not.toBeNull();
  });

  it("submits the audience Live Activity choice", async () => {
    const user = userEvent.setup();
    await render({ ...base, audiences: ["role:5"] });
    const toggle = audienceSwitch();
    expect(toggle?.checked).toBe(false);
    await act(async () => user.click(toggle as HTMLInputElement));
    const save = [...document.querySelectorAll("button")].find(
      (b) => b.textContent === "saveChanges",
    );
    await act(async () => user.click(save as HTMLButtonElement));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ liveActivityAudience: true }),
      [],
    );
  });

  it("marks a new activity as asking attendance to the chosen roles", async () => {
    const user = userEvent.setup();
    await render(base);
    const enabled = document.querySelector<HTMLButtonElement>("#schedule-rsvp-enabled");
    await act(async () => user.click(enabled as HTMLButtonElement));
    await act(async () => user.click(document.querySelector("#schedule-rsvp-audience") as Element));
    const save = [...document.querySelectorAll("button")].find(
      (b) => b.textContent === "saveChanges",
    );
    await act(async () => user.click(save as HTMLButtonElement));
    expect(onSubmit).toHaveBeenCalledWith(expect.anything(), [], {
      enabled: true,
      kinds: [],
      roleIds: [5],
    });
  });

  it("keeps the Live Activity choice whether or not the item names roles", () => {
    expect(cleanScheduleForm({ ...base, liveActivityAudience: true }).liveActivityAudience).toBe(
      true,
    );
    expect(
      cleanScheduleForm({ ...base, audiences: ["role:5"], liveActivityAudience: true })
        .liveActivityAudience,
    ).toBe(true);
  });

  it("refreshes untouched fields while preserving edits to the open item", async () => {
    const user = userEvent.setup();
    await render(base, 1);
    const title = document.querySelector<HTMLTextAreaElement>("#schedule-title");
    const location = document.querySelector<HTMLInputElement>("#schedule-location");
    await act(async () => {
      await user.clear(title as HTMLTextAreaElement);
      await user.type(title as HTMLTextAreaElement, "Local title");
    });

    await render(
      {
        ...base,
        title: "Server title",
        locationI18n: { en: "Main hall", es: "Main hall", gl: "" },
      },
      1,
    );

    expect(title?.value).toBe("Local title");
    expect(location?.value).toBe("Main hall");
  });
});

describe("ScheduleFormModal writing language", () => {
  it("writes the title in the chosen language and saves it as a translation", async () => {
    const user = userEvent.setup();
    await render(base);
    const menu = [...document.querySelectorAll("button")].find((button) =>
      button.textContent?.startsWith("titleLabel, writingLanguage: "),
    );
    await act(async () => user.click(menu as HTMLButtonElement));
    const galician = [...document.querySelectorAll('[role="menuitemradio"]')].find((item) =>
      item.textContent?.includes("galicianTag"),
    );
    await act(async () => user.click(galician as HTMLElement));
    const title = document.querySelector<HTMLTextAreaElement>("#schedule-title");
    expect(title?.value).toBe("");
    await act(async () => user.type(title as HTMLTextAreaElement, "Obradoiro"));
    const save = [...document.querySelectorAll("button")].find(
      (b) => b.textContent === "saveChanges",
    );
    await act(async () => user.click(save as HTMLButtonElement));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ title: "Workshop" }), []);
    expect(logisticsApi.saveScheduleTranslations).toHaveBeenCalledWith(1, {
      gl: { title: "Obradoiro" },
    });
  });
});

describe("schedule translation refresh merge", () => {
  it("preserves a locally edited translation field and accepts untouched updates", () => {
    expect(
      mergeScheduleTranslationsRefresh(
        { es: { title: "Local title", description: "Old description" } },
        { es: { title: "Old title", description: "Old description" } },
        { es: { title: "Server title", description: "New description" } },
      ),
    ).toEqual({ es: { title: "Local title", description: "New description" } });
  });
});

describe("scheduleDuplicateForm", () => {
  it("marks the copy through the localized title and keeps it off the public agenda", () => {
    const item = {
      id: 1,
      title: "Workshop",
      titleI18n: {},
      primaryLanguage: "en",
      startsAt: "2026-10-11T10:00:00.000Z",
      endsAt: "2026-10-11T11:00:00.000Z",
      visibility: "shown",
      publishAt: "2026-10-01T00:00:00.000Z",
    } as unknown as PublicScheduleItem;
    const form = scheduleDuplicateForm(item, "en", (key, params) =>
      key === "scheduleCopyTitle" ? `${params?.title} (copy)` : key,
    );
    expect(form).toMatchObject({ title: "Workshop (copy)", visibility: "hidden", publishAt: null });
  });
});

describe("ScheduleFormModal speakers and companies", () => {
  const save = () =>
    [...document.querySelectorAll("button")].find((b) => b.textContent === "saveChanges");

  it("shows the item's speakers and removes one on submit", async () => {
    const user = userEvent.setup();
    await render({ ...base, speakerUserIds: [3, 4], enterpriseIds: [7] });
    expect(document.body.textContent).toContain("scheduleSpeakersLabel");
    const remove = document.querySelectorAll<HTMLButtonElement>(
      '[aria-label^="removeSpeakerAria"]',
    );
    expect(remove).toHaveLength(2);
    await act(async () => user.click(remove[0] as HTMLButtonElement));
    await act(async () => user.click(save() as HTMLButtonElement));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ speakerUserIds: [4], enterpriseIds: [7] }),
      [],
    );
  });

  it("keeps 15 speakers in a bounded list and reorders them with the move buttons", async () => {
    const user = userEvent.setup();
    const ids = Array.from({ length: 15 }, (_, i) => i + 1);
    const speakers = ids.map((userId) => ({ userId, name: `Speaker ${userId}`, avatarUrl: null }));
    await render({ ...base, speakerUserIds: ids }, undefined, speakers);
    const list = document.querySelector<HTMLElement>('ul[aria-label="scheduleSpeakersLabel"]');
    expect(list?.children).toHaveLength(15);
    expect(list?.className).toContain("overflow-y-auto");
    expect(list?.className).toContain("max-h-");
    const button = (label: string) =>
      document.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`) as HTMLButtonElement;
    expect(button("moveUp: Speaker 1").disabled).toBe(true);
    expect(button("moveDown: Speaker 15").disabled).toBe(true);
    await act(async () => user.click(button("moveDown: Speaker 1")));
    await act(async () => user.click(button("moveUp: Speaker 15")));
    await act(async () => user.click(save() as HTMLButtonElement));
    const sent = onSubmit.mock.calls[0][0].speakerUserIds;
    expect(sent).toHaveLength(15);
    expect(sent?.slice(0, 3)).toEqual([2, 1, 3]);
    expect(sent?.slice(-2)).toEqual([15, 14]);
  });
});

describe("ScheduleFormModal RSVP on an existing item", () => {
  it("saves the RSVP settings together with the item from the one Save", async () => {
    const user = userEvent.setup();
    rsvpMocks.save.mockReset().mockResolvedValue({});
    await render(base, 3);
    const enabled = document.querySelector<HTMLInputElement>(
      '#schedule-view-attendance input[id$="-enabled"]',
    );
    await act(async () => user.click(enabled as HTMLInputElement));
    const save = [...document.querySelectorAll("button")].find(
      (b) => b.textContent === "saveChanges",
    );
    await act(async () => user.click(save as HTMLButtonElement));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(document.querySelector("#schedule-view-attendance")?.hasAttribute("hidden")).toBe(false);
    await act(async () =>
      user.click(
        document.querySelector('#schedule-view-attendance button[id$="-audience"]') as Element,
      ),
    );
    const confirm = [...document.querySelectorAll("button")].find((b) => b.textContent === "done");
    await act(async () => user.click(confirm as HTMLButtonElement));
    const again = [...document.querySelectorAll("button")].find(
      (b) => b.textContent === "saveChanges",
    );
    await act(async () => user.click(again as HTMLButtonElement));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(rsvpMocks.save).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: true, roleIds: [5] }),
    );
  });
});

describe("ScheduleFormModal sponsorship (H68)", () => {
  const button = (text: string) =>
    [...document.querySelectorAll("button")].find((b) => b.textContent === text);
  const click = async (element: Element | undefined | null) => {
    await act(async () => userEvent.setup().click(element as Element));
  };
  const choose = async (trigger: string, option: string) => {
    await click(document.querySelector(trigger));
    await click(
      [...document.querySelectorAll('[role="option"]')].find((o) => o.textContent === option),
    );
  };

  beforeEach(() => {
    Element.prototype.hasPointerCapture ??= () => false;
    Element.prototype.scrollIntoView ??= () => {};
    slotMocks.assignAsStaff.mockReset().mockResolvedValue({ id: 3 });
    slotMocks.assignmentOptions.mockReset().mockResolvedValue({
      companies: [
        {
          id: 7,
          name: "Acme",
          activities: [
            {
              id: 21,
              title: "Acme talk",
              scheduleId: 3,
              content: {
                title: "Acme talk",
                description: null,
                type: "talk",
                primaryLanguage: "en",
                titleI18n: {},
                descriptionI18n: {},
                guestSpeakers: [],
                speakers: [],
              },
            },
          ],
        },
        {
          id: 8,
          name: "Globex",
          activities: [
            {
              id: 22,
              title: "Globex demo",
              scheduleId: null,
              content: {
                title: "Globex demo",
                description: "What we build",
                type: "talk",
                primaryLanguage: "en",
                titleI18n: {},
                descriptionI18n: {},
                guestSpeakers: ["Guest Example"],
                speakers: [],
              },
            },
          ],
        },
      ],
      emptyContent: null,
    });
  });

  it.each([
    ["none", false, false],
    ["slot", true, false],
    ["reference", false, true],
  ])("submits sponsorship mode %s", async (mode, sponsorSlot, sponsorReference) => {
    await render({
      ...base,
      sponsorSlot: mode === "none",
      sponsorReference: false,
    });
    await click(document.querySelector(`#schedule-sponsor-mode-${mode}`));
    await click(button("saveChanges"));
    expect(cleanScheduleForm(onSubmit.mock.calls[0][0])).toMatchObject({
      sponsorSlot,
      sponsorReference,
    });
    expect(slotMocks.assignAsStaff).not.toHaveBeenCalled();
  });

  it("assigns a free slot, with an activity, before saving the item", async () => {
    await render({ ...base, sponsorSlot: true }, 3);
    await choose("#schedule-slot-company", "Globex");
    await choose("#schedule-slot-activity", "Globex demo");
    await click(button("saveChanges"));
    expect(slotMocks.assignAsStaff).toHaveBeenCalledWith(3, { enterpriseId: 8, activityId: 22 });
    expect(slotMocks.assignAsStaff.mock.invocationCallOrder[0]).toBeLessThan(
      onSubmit.mock.invocationCallOrder[0],
    );
  });

  it("takes on what the chosen activity says, with its company, and gives it back", async () => {
    await render({ ...base, sponsorSlot: true, title: "Sponsored slot" }, 3);
    const title = () => document.querySelector<HTMLTextAreaElement>("#schedule-title")?.value;
    await choose("#schedule-slot-company", "Globex");
    await choose("#schedule-slot-activity", "Globex demo");
    expect(title()).toBe("Globex demo");
    await choose("#schedule-slot-company", "slotUnclaimed");
    expect(title()).toBe("Sponsored slot");
    await choose("#schedule-slot-company", "Globex");
    await choose("#schedule-slot-activity", "Globex demo");
    await click(button("saveChanges"));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Globex demo",
        description: "What we build",
        guestSpeakers: ["Guest Example"],
        enterpriseIds: [8],
      }),
      [],
    );
  });

  it("shows the holder and its activity, and does not reassign on an unrelated save", async () => {
    await render({ ...base, sponsorSlot: true }, 3, [], { id: 7, name: "Acme" });
    expect(document.querySelector("#schedule-slot-company")?.textContent).toContain("Acme");
    expect(document.querySelector("#schedule-slot-activity")?.textContent).toContain("Acme talk");
    expect(document.querySelector<HTMLInputElement>("#schedule-sponsor-mode-none")?.disabled).toBe(
      true,
    );
    await click(button("saveChanges"));
    expect(slotMocks.assignAsStaff).not.toHaveBeenCalled();
  });

  it.each([
    ["slotUnclaimed", "slotRelease", { enterpriseId: null, activityId: null }],
    ["Globex", "slotReassign", { enterpriseId: 8, activityId: null }],
  ])("names the consequence and saves with the verb when taking the slot away (%s)", async (option, verb, expected) => {
    await render({ ...base, sponsorSlot: true }, 3, [], { id: 7, name: "Acme" });
    await choose("#schedule-slot-company", option);
    expect(document.body.textContent).toMatch(/slotReleaseConsequence|slotReassignConsequence/);
    expect(button("saveChanges")).toBeUndefined();
    await click(button(verb));
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(slotMocks.assignAsStaff).toHaveBeenCalledWith(3, expected);
    expect(onSubmit).toHaveBeenCalled();
  });

  it("asks to save a new slot before assigning it", async () => {
    await render({ ...base, sponsorSlot: true });
    expect(document.body.textContent).toContain("slotAssignAfterSave");
    expect(slotMocks.assignmentOptions).not.toHaveBeenCalled();
  });
});

describe("ScheduleFormModal grouped rows", () => {
  const element = <T extends Element = HTMLElement>(selector: string) =>
    document.querySelector<T>(selector) as T;
  const row = (name: string) => element<HTMLButtonElement>(`#schedule-row-${name}`);
  const viewHidden = (name: string) => element(`#schedule-view-${name}`).hasAttribute("hidden");
  const button = (text: string) =>
    [...document.querySelectorAll("button")].find((b) => b.textContent === text) as Element;
  const click = async (target: Element) => {
    await act(async () => userEvent.setup().click(target));
  };

  it("summarises each group without opening it", async () => {
    await render({
      ...base,
      description: "**Bring** a laptop",
      audiences: ["role:5"],
      requiresScan: true,
      guestSpeakers: ["Ada", "Grace"],
      enterpriseIds: [7],
      contactNote: "Desk",
    });
    expect(row("description").textContent).toContain("Bring a laptop");
    expect(row("audience").textContent).toContain("Speaker");
    expect(row("publishing").textContent).toContain("scheduleDraftBadge");
    expect(row("attendance").textContent).toContain("QR");
    expect(row("people").textContent).toContain("Ada +2");
    expect(row("sponsorship").textContent).toContain("sponsorModeNone");
    expect(row("staff").textContent).toContain("Desk");
  });

  it("opens a group in the same panel and returns focus to its row", async () => {
    await render(base);
    await click(row("audience"));
    expect(viewHidden("audience")).toBe(false);
    expect(document.activeElement?.id).toBe("schedule-view-audience");
    await click(element("#schedule-audience-5"));
    await click(element('[aria-label="back"]'));
    expect(viewHidden("audience")).toBe(true);
    expect(document.activeElement).toBe(row("audience"));
    expect(row("audience").textContent).toContain("Speaker");
  });

  it("goes back on Escape instead of closing the editor", async () => {
    await render(base);
    await click(row("staff"));
    await act(async () => userEvent.setup().keyboard("{Escape}"));
    expect(viewHidden("staff")).toBe(true);
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it("shows why it cannot save and focuses the field", async () => {
    await render({ ...base, title: "", endsAt: "2026-10-11T09:00" });
    await click(button("saveChanges"));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("scheduleTitleRequired");
    expect(document.body.textContent).toContain("scheduleEndBeforeStart");
    expect(document.activeElement?.id).toBe("schedule-title");
  });

  it("opens the closed group that holds the error and marks its row", async () => {
    await render(base);
    await click(row("attendance"));
    await click(element("#schedule-rsvp-enabled"));
    await click(button("done"));
    await click(button("saveChanges"));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(viewHidden("attendance")).toBe(false);
    expect(document.activeElement?.id).toBe("schedule-rsvp-audience");
    expect(element("#schedule-row-attendance-error").textContent).toBe("rsvpKindsRequired");
  });

  it("picks draft, scheduled or published in one click, with the date under scheduled", async () => {
    await render(base);
    const choice = (value: string) => element<HTMLInputElement>(`input[value="${value}"]`);
    const publishAt = () => document.querySelector("#schedule-publication-publish-at");
    expect(choice("draft").checked).toBe(true);
    await click(choice("scheduled"));
    expect(publishAt()).not.toBeNull();
    expect(
      element<HTMLInputElement>('#schedule-view-publishing input[data-part="time"]').value,
    ).not.toBe("");
    expect(row("publishing").textContent).toContain("scheduleVisibilityScheduled");
    await click(choice("shown"));
    expect(publishAt()).toBeNull();
    await click(button("saveChanges"));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ visibility: "shown", publishAt: null }),
      [],
    );
  });

  it("asks before discarding edits", async () => {
    const onOpenChange = vi.fn();
    const answers: ((accepted: boolean) => void)[] = [];
    const listen = (event: Event) => answers.push((event as CustomEvent).detail);
    window.addEventListener("hackos:confirm-discard", listen);
    await act(async () => {
      root.render(
        <ScheduleFormModal
          open
          onOpenChange={onOpenChange}
          title="edit"
          initial={base}
          onSubmit={onSubmit}
        />,
      );
    });
    await click(button("cancel"));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    onOpenChange.mockClear();
    await act(async () =>
      userEvent.setup().type(element<HTMLInputElement>("#schedule-location"), "Hall"),
    );
    await click(button("cancel"));
    expect(answers).toHaveLength(1);
    await act(async () => answers[0]?.(false));
    expect(onOpenChange).not.toHaveBeenCalled();
    await act(async () => userEvent.setup().keyboard("{Escape}"));
    expect(answers).toHaveLength(2);
    expect(onOpenChange).not.toHaveBeenCalled();
    window.removeEventListener("hackos:confirm-discard", listen);
  });
});
