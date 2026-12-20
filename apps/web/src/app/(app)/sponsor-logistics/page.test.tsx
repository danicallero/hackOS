import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { HeaderHostContext } from "@/components/common/header-actions";
import { PageHeader } from "@/components/common/page-header";
import { askedActivities, type Member, RsvpMatrix } from "@/components/logistics/rsvp-matrix";
import { FilteredMatrix } from "./rsvp-tab";

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/lib/session", () => ({ useMe: () => ({ id: 2 }) }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key, language: "en" }) }));
vi.mock("@/components/common/user-avatar", () => ({ UserAvatar: () => null }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const item = (activityId: number, answer: "yes" | "no" | "unsure" | null, startsAt: string) => ({
  activityId,
  name: `a${activityId}`,
  date: startsAt,
  startsAt,
  isMeal: true,
  answer,
});

const members: Member[] = [
  {
    userId: 1,
    name: "Ada",
    surname: null,
    items: [item(2, "yes", "2027-01-02T12:00:00Z"), item(1, "unsure", "2027-01-01T12:00:00Z")],
  },
  { userId: 2, name: "Bea", surname: null, items: [item(2, null, "2027-01-02T12:00:00Z")] },
];

describe("company RSVP matrix (H43)", () => {
  it("totals each activity by state, ordered by start", () => {
    expect(askedActivities(members).map((r) => [r.item.activityId, r.totals])).toEqual([
      [1, { yes: 0, no: 0, unsure: 1, unanswered: 0 }],
      [2, { yes: 1, no: 0, unsure: 0, unanswered: 1 }],
    ]);
  });

  it("puts the viewer first with the only link, and names every cell's state", () => {
    const container = document.createElement("div");
    const root = createRoot(container);
    act(() => root.render(<RsvpMatrix companies={[{ id: 1, name: null, members }]} />));
    const rows = [...container.querySelectorAll("tbody tr")];
    expect(rows.map((row) => row.querySelector("th")?.textContent)).toEqual([
      expect.stringContaining("Bea"),
      "Ada",
    ]);
    expect(rows[0]?.textContent).toContain("sponsorRsvpNotAsked");
    expect(rows[0]?.textContent).toContain("rsvpUnanswered");
    // Blank cells stay blank on screen (docs/ui-standard.md §3): only the answers are drawn.
    const visible = [...(rows[0]?.querySelectorAll("td") ?? [])].map((cell) =>
      [...cell.childNodes].filter((node) => !(node as Element).classList?.contains("sr-only")),
    );
    expect(visible.flat()).toHaveLength(0);
    expect(container.querySelector("tfoot")?.textContent).toContain("1 rsvpUnanswered");
    expect(container.querySelector("tfoot")?.textContent).not.toContain("0 rsvpNo");
    expect(container.querySelectorAll("a")).toHaveLength(1);
    expect(container.querySelector("select, button")).toBeNull();
    act(() => root.unmount());
  });
});

describe("every company's RSVPs (H43, H55)", () => {
  const cleo = {
    userId: 3,
    name: "Cleo",
    surname: null,
    items: [item(2, "no", "2027-01-02T12:00:00Z")],
  };
  const companies = [
    { id: 1, name: "Acme", members },
    { id: 2, name: "Globex", members: [cleo, members[0] as Member] },
    { id: 3, name: "Empty", members: [] },
  ];
  const render = (companyId?: number) => {
    window.sessionStorage.clear();
    const container = document.createElement("div");
    const root = createRoot(container);
    act(() => root.render(<FilteredMatrix companies={companies} companyId={companyId} />));
    const groups = [...container.querySelectorAll('[scope="rowgroup"]')].map((g) => g.textContent);
    const people = [...container.querySelectorAll('tbody [scope="row"]')].map((p) => p.textContent);
    act(() => root.unmount());
    return { groups, people };
  };

  it("groups people by company, leaving out companies with nobody", () => {
    expect(render()).toEqual({
      groups: ["Acme", "Globex"],
      people: [expect.stringContaining("Bea"), "Ada", "Cleo", "Ada"],
    });
  });

  it("opens on the company a link names", () => {
    expect(render(2)).toEqual({ groups: ["Globex"], people: ["Cleo", "Ada"] });
  });

  it("counts a person of two companies once", () => {
    const everyone = companies.flatMap((company) => company.members);
    expect(askedActivities(everyone).map((r) => r.totals.yes)).toEqual([0, 1]);
  });
});

describe("a view under the shared header (H55)", () => {
  it("puts only its action, handler attached, on that header's row", () => {
    const host = document.body.appendChild(document.createElement("div"));
    const container = document.body.appendChild(document.createElement("div"));
    const add = vi.fn();
    const root = createRoot(container);
    act(() =>
      root.render(
        <HeaderHostContext value={host}>
          <PageHeader
            title="Merch"
            state="2 items"
            primaryAction={
              <button type="button" onClick={add}>
                Add
              </button>
            }
          />
        </HeaderHostContext>,
      ),
    );
    expect(container.querySelector("header, button")).toBeNull();
    expect(host.textContent).toBe("Add");
    act(() => host.querySelector("button")?.click());
    expect(add).toHaveBeenCalledOnce();
    act(() => root.unmount());
    host.remove();
    container.remove();
  });
});
