import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/lib/i18n";
import type { SponsorWorkspace } from "@/lib/sponsor-slots";
import { SponsorSlotsView } from "./sponsor-slots-view";

const slotsApi = vi.hoisted(() => ({ claim: vi.fn(), workspace: vi.fn() }));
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
  activities: [],
  slots: [
    {
      id: 10,
      ...times,
      location: "Room 1",
      claimedBy: null,
      content: { ...text, title: "Open talk", activityId: null },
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
    [...container.querySelectorAll("button")].filter((b) => b.textContent === name);

  it("offers a claim only on free slots and names other holders", async () => {
    act(() => root.render(view));
    expect(container.textContent).toContain("Globex");
    expect(buttons("Reservar")).toHaveLength(1);

    await act(async () => buttons("Reservar")[0]?.click());
    expect(slotsApi.claim).toHaveBeenCalledWith(1, 10);
  });

  it("disables claiming once the company reached its limit", () => {
    query.data = {
      ...workspace,
      slots: [
        ...workspace.slots,
        {
          id: 12,
          ...times,
          location: null,
          claimedBy: { id: 1, name: "Acme" },
          content: { ...text, title: "Ours", activityId: null },
        },
      ],
    };
    act(() => root.render(view));
    expect(buttons("Reservar")[0]?.disabled).toBe(true);
    expect(buttons("Liberar")).toHaveLength(1);
  });
});
