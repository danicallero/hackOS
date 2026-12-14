import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/lib/i18n";
import type { SponsorWorkspace } from "@/lib/sponsor-slots";
import { SponsorSlotsView } from "./sponsor-slots-view";

const slotsApi = vi.hoisted(() => ({
  claim: vi.fn(),
  createActivity: vi.fn(),
  place: vi.fn(),
  updateActivity: vi.fn(),
  workspace: vi.fn(),
}));
const query = vi.hoisted(() => ({ data: null as unknown }));

vi.mock("@/lib/session", () => ({ useMe: () => null }));
vi.mock("next/navigation", () => ({ usePathname: () => "/schedule" }));
vi.mock("@/lib/sponsor-slots", () => ({ sponsorSlotsApi: slotsApi }));
vi.mock("@/hooks/use-live-query", () => ({
  useLiveQuery: () => ({ data: query.data, error: null, refetch: vi.fn() }),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const times = { startsAt: "2030-05-01T10:00:00.000Z", endsAt: "2030-05-01T11:00:00.000Z" };
const text = {
  description: null,
  primaryLanguage: "en" as const,
  titleI18n: {},
  descriptionI18n: {},
};

const workspace: SponsorWorkspace = {
  enterpriseId: 1,
  representatives: [],
  claimLimit: 1,
  references: [],
  activities: [],
  slots: [
    {
      id: 10,
      ...times,
      location: "Room 1",
      claimedBy: null,
      content: { ...text, title: "Open talk", type: "talk", activityId: null },
    },
    { id: 11, ...times, location: "Room 2", claimedBy: { id: 2, name: "Globex" }, content: null },
  ],
};

const view = (
  <LocaleProvider>
    <SponsorSlotsView />
  </LocaleProvider>
);

describe("SponsorSlotsView (H68)", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    slotsApi.claim.mockReset().mockResolvedValue({ id: 10 });
    query.data = workspace;
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const buttons = (name: string) =>
    [...document.body.querySelectorAll("button")].filter((b) => b.textContent === name);

  const held = (activity: boolean): SponsorWorkspace => ({
    ...workspace,
    activities: activity
      ? [
          {
            ...text,
            id: 7,
            scheduleId: 12,
            title: "Our talk",
            type: "talk",
            guestSpeakers: ["Grace Guest"],
            speakers: [],
          },
        ]
      : [],
    slots: [
      ...workspace.slots,
      {
        id: 12,
        ...times,
        location: null,
        claimedBy: { id: 1, name: "Acme" },
        content: {
          ...text,
          title: "Sponsor workshop",
          type: "workshop",
          activityId: activity ? 7 : null,
        },
      },
    ],
  });

  it("offers a claim only on free slots and names other holders", async () => {
    act(() => root.render(view));
    expect(container.textContent).toContain("Globex");
    expect(buttons("Reservar")).toHaveLength(0);

    await act(async () =>
      document.body.querySelector<HTMLButtonElement>('button[aria-label*="Libre"]')?.click(),
    );
    expect(buttons("Reservar")).toHaveLength(1);
    await act(async () => buttons("Reservar")[0]?.click());
    expect(slotsApi.claim).toHaveBeenCalledWith(1, 10);
  });

  it("stops offering claims at the limit and says why", async () => {
    query.data = held(true);
    act(() => root.render(view));
    await act(async () =>
      document.body.querySelector<HTMLButtonElement>('button[aria-label*="Libre"]')?.click(),
    );
    expect(buttons("Reservar")).toHaveLength(0);
    expect(container.textContent).toContain("Libera uno de tus huecos");
    expect(container.textContent).toContain("Our talk");
    expect(container.textContent).toContain("Grace Guest");
    expect(document.body.querySelector("button[aria-label='Más acciones']")).not.toBeNull();
  });

  it("places an activity written from a pending slot, in the slot's category", async () => {
    query.data = held(false);
    slotsApi.createActivity.mockResolvedValue({ id: 8 });
    slotsApi.place.mockResolvedValue({ id: 12 });
    act(() => root.render(view));

    await act(async () => buttons("Nueva actividad").at(-1)?.click());
    const title = document.querySelector<HTMLInputElement>("#activity-title");
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
        title,
        "Soldering",
      );
      title?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => buttons("Guardar")[0]?.click());

    expect(slotsApi.createActivity).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ title: "Soldering", type: "workshop" }),
    );
    expect(slotsApi.place).toHaveBeenCalledWith(1, 12, 8);
  });

  it("edits the claimed activity in place, sending only the company's fields (H69)", async () => {
    query.data = held(true);
    slotsApi.updateActivity.mockResolvedValue({ id: 7 });
    act(() => root.render(view));

    await act(async () => buttons("Editar")[0]?.click());
    await act(async () => buttons("Guardar")[0]?.click());

    expect(slotsApi.updateActivity).toHaveBeenCalledWith(1, 7, {
      title: "Our talk",
      description: null,
      type: "talk",
      guestSpeakers: ["Grace Guest"],
      speakerUserIds: [],
    });
  });
});
