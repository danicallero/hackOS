import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logisticsApi, type PublicScheduleItem, type ScheduleInput } from "@/lib/logistics";
import type { RsvpKind } from "@/lib/rsvp";
import {
  cleanScheduleForm,
  EMPTY_SCHEDULE_FORM,
  mergeScheduleTranslationsRefresh,
  ScheduleFormModal,
  scheduleDuplicateForm,
} from "./schedule-form-modal";

// #966: any activity can show its audience a Live Activity, with or without audience roles.

vi.mock("@/lib/logistics", () => ({
  logisticsApi: {
    scheduleTranslateAvailability: vi.fn().mockResolvedValue({ available: false }),
    saveScheduleTranslations: vi.fn(),
    scheduleOwnerCandidates: vi.fn().mockResolvedValue({ users: [] }),
  },
}));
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
  RsvpAudienceSelect: ({ id, onChange }: { id: string; onChange: (roleIds: number[]) => void }) => (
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
const t = (key: string) => key;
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
  ...EMPTY_SCHEDULE_FORM,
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
    ) => Promise<{ id: number }>
  >
>;

async function render(
  initial: ScheduleInput,
  scheduleId?: number,
  initialSpeakers: { userId: number; name: string; avatarUrl: null }[] = [],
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
        onSubmit={onSubmit}
      />,
    );
  });
}

const audienceSwitch = () => document.querySelector<HTMLButtonElement>("#live-activity-audience");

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
      ) => Promise<{ id: number }>
    >()
    .mockResolvedValue({ id: 1 });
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
    expect(toggle?.getAttribute("aria-checked")).toBe("false");
    await act(async () => user.click(toggle as HTMLButtonElement));
    const save = [...document.querySelectorAll("button")].find((b) => b.textContent === "save");
    await act(async () => user.click(save as HTMLButtonElement));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ liveActivityAudience: true }),
      [],
    );
  });

  it("marks a new activity as asking attendance to the chosen roles", async () => {
    const user = userEvent.setup();
    await render(base);
    const more = [...document.querySelectorAll("button")].find(
      (b) => b.textContent === "moreOptions",
    );
    await act(async () => user.click(more as HTMLButtonElement));
    const enabled = document.querySelector<HTMLButtonElement>("#schedule-rsvp-enabled");
    await act(async () => user.click(enabled as HTMLButtonElement));
    await act(async () => user.click(document.querySelector("#schedule-rsvp-audience") as Element));
    const save = [...document.querySelectorAll("button")].find((b) => b.textContent === "save");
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
    const title = document.querySelector<HTMLInputElement>("#schedule-title");
    const location = document.querySelector<HTMLInputElement>("#schedule-location");
    await act(async () => {
      await user.clear(title as HTMLInputElement);
      await user.type(title as HTMLInputElement, "Local title");
    });

    await render({ ...base, title: "Server title", location: "Main hall" }, 1);

    expect(title?.value).toBe("Local title");
    expect(location?.value).toBe("Main hall");
  });
});

describe("ScheduleFormModal writing language", () => {
  it("writes the title in the chosen language and saves it as a translation", async () => {
    const user = userEvent.setup();
    await render(base);
    const menu = document.querySelector<HTMLButtonElement>(
      'button[aria-label="scheduleWritingLanguage"]',
    );
    await act(async () => user.click(menu as HTMLButtonElement));
    const galician = [...document.querySelectorAll('[role="menuitem"]')].find((item) =>
      item.textContent?.includes("galicianTag"),
    );
    await act(async () => user.click(galician as HTMLElement));
    const title = document.querySelector<HTMLInputElement>("#schedule-title");
    expect(title?.value).toBe("");
    await act(async () => user.type(title as HTMLInputElement, "Obradoiro"));
    const save = [...document.querySelectorAll("button")].find((b) => b.textContent === "save");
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
  const save = () => [...document.querySelectorAll("button")].find((b) => b.textContent === "save");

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

  it("cleanScheduleForm always sends both lists", () => {
    const cleaned = cleanScheduleForm(base);
    expect(cleaned.speakerUserIds).toEqual([]);
    expect(cleaned.enterpriseIds).toEqual([]);
  });
});

describe("ScheduleFormModal RSVP on an existing item", () => {
  it("saves the RSVP settings together with the item from the one Save", async () => {
    const user = userEvent.setup();
    rsvpMocks.save.mockReset().mockResolvedValue({});
    await render(base, 3);
    const more = [...document.querySelectorAll("button")].find(
      (b) => b.textContent === "moreOptions",
    );
    await act(async () => user.click(more as HTMLButtonElement));
    const enabled = document.querySelector<HTMLButtonElement>(
      'button[role="switch"][id$="-enabled"]',
    );
    await act(async () => user.click(enabled as HTMLButtonElement));
    const save = [...document.querySelectorAll("button")].find((b) => b.textContent === "save");
    expect(save?.disabled).toBe(true);
    await act(async () =>
      user.click(document.querySelector('button:not([role="switch"])[id$="-audience"]') as Element),
    );
    await act(async () => user.click(save as HTMLButtonElement));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(rsvpMocks.save).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: true, roleIds: [5] }),
    );
  });
});
