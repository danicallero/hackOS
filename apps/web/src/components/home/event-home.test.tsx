import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Read = { data?: unknown; error?: Error; loading?: boolean };
const mocks = vi.hoisted(() => ({
  me: {} as Record<string, unknown>,
  companyItems: null as unknown,
  live: {} as Record<string, unknown>,
  resources: {} as Record<string, unknown>,
  refetch: vi.fn(),
}));
const read = (source: Record<string, unknown>, key: readonly unknown[], enabled = true) => {
  const state = (enabled ? source[String(key[0])] : undefined) as Read | undefined;
  return {
    data: state?.data ?? null,
    error: state?.error ?? null,
    loading: state?.loading ?? false,
    refetch: mocks.refetch,
    reload: mocks.refetch,
  };
};
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: React.ComponentProps<"a">) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/i18n", async (original) => ({
  ...(await original<typeof import("@/lib/i18n")>()),
  useLocale: () => ({
    language: "es",
    t: (key: string, vars?: Record<string, string>) =>
      vars ? `${key}(${Object.values(vars).join("|")})` : key,
  }),
}));
vi.mock("@/lib/session", () => ({
  useSessionContext: () => ({ me: mocks.me, can: () => false }),
}));
vi.mock("@/components/sponsors/company-data", () => ({
  useCompanyPending: () => ({ items: mocks.companyItems }),
}));
vi.mock("@/hooks/use-now", () => ({ useNow: () => Date.parse("2027-02-20T12:00:00Z") }));
vi.mock("@/hooks/use-live-query", () => ({
  useLiveQuery: (
    _fetch: unknown,
    _scope: unknown,
    _events: unknown,
    options: { resourceKey: readonly unknown[]; enabled?: boolean },
  ) => read(mocks.live, options.resourceKey, options.enabled),
}));
vi.mock("@/hooks/use-server-resource", () => ({
  useServerResource: (key: readonly unknown[], _fetch: unknown, options?: { enabled?: boolean }) =>
    read(mocks.resources, key, options?.enabled),
}));
vi.mock("@/components/public/public-page", () => ({ PublicPage: () => <p>event information</p> }));

import { setEventTimeZone } from "@/lib/event-time";
import { MY_PROJECTS_KEY } from "@/lib/native-projects";
import { PUBLIC_APPLICATIONS_KEY, PUBLIC_EVENT_KEY } from "@/lib/public-content";
import { EventHome } from "./event-home";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const applications = (...responses: Record<string, unknown>[]) => ({
  data: {
    responses: responses.map((response) => ({
      application_id: 1,
      application_name: "Participantes",
      can_delete_draft: true,
      closed: false,
      ...response,
    })),
  },
});
const projects = (status: string | null, submissionStatus = "submitted") => ({
  data: {
    projects: [
      {
        id: 3,
        name: "SafeWalk",
        canSubmit: true,
        submissionStatus,
        challenges: [
          { id: 8, title: { es: "Mejor IA", en: "Best AI" }, status, assignedRoomName: "Aula 1" },
        ],
      },
    ],
  },
});
const activity = (id: number, title: string, startsAt: string, endsAt: string) => ({
  id,
  title,
  type: "talk",
  location: "Salón de actos",
  startsAt,
  endsAt,
});

let container: HTMLDivElement;
let root: Root;
const render = () => act(async () => root.render(<EventHome />));
const links = () =>
  [...container.querySelectorAll("a")].map((link) => [link.textContent, link.getAttribute("href")]);

beforeEach(() => {
  mocks.me = { hasEventAccess: true, hasProject: true, capabilities: [] };
  mocks.live = {
    "me-applications": applications(),
    [String(MY_PROJECTS_KEY[0])]: projects(null),
    "viewer-schedule": { data: { items: [] } },
  };
  mocks.resources = {};
  mocks.companyItems = null;
  mocks.refetch.mockClear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  setEventTimeZone(null);
  act(() => root.unmount());
  container.remove();
});

describe("Home (H12, H15, H20, H38, H47)", () => {
  it("lists the queues the team waits in, not the call that already leads the page (H38)", async () => {
    const entry = (entryId: number, status: string, position: number | null) => ({
      entryId,
      repoId: 3,
      repoName: "SafeWalk",
      challengeTitle: `Reto ${entryId}`,
      status,
      position,
      etaMinutes: position && position * 10,
      readAt: Date.parse("2027-02-20T11:50:00Z"),
      room: null,
      rooms: [{ id: 1, name: "Aula 1", location: null }],
    });
    mocks.live["my-queue"] = {
      data: [entry(1, "waiting", 4), entry(2, "called", null), entry(3, "completed", null)],
    };
    setEventTimeZone("Asia/Tokyo");
    await render();
    expect(container.textContent).toContain("4 queuePositionLabel");
    expect(container.textContent).toContain(
      "queueEtaLine(queueEtaAtTime(queueEtaMinutes(30)|21:30))",
    );
    expect(container.textContent).toContain("queuePresentInOne(Aula 1)");
    expect(container.textContent).not.toMatch(/Reto [23]/);
    expect(links().map(([, href]) => href)).toEqual(["/my-project/3"]);
  });

  it("shows only the event information when nothing is pending", async () => {
    await render();
    expect(container.textContent).toBe("event information");
  });

  it("announces the room as soon as the team is called, and drops it afterwards", async () => {
    await render();
    expect(container.querySelector('[role="alert"]')).toBeNull();

    mocks.live[String(MY_PROJECTS_KEY[0])] = projects("called");
    await render();
    const alert = container.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("queueGoToDoor(Aula 1)");
    expect(alert?.textContent).toContain("homeCalledDetail(SafeWalk|Mejor IA)");
    expect(links()).toEqual([["myProjectPage", "/my-project/3"]]);

    mocks.live[String(MY_PROJECTS_KEY[0])] = projects("finished");
    await render();
    expect(container.textContent).toBe("event information");
  });

  it("gives an accepted applicant the date to confirm by", async () => {
    mocks.me = { hasEventAccess: false, hasProject: false, capabilities: [] };
    mocks.live["me-applications"] = applications({ status: "accepted" });
    mocks.resources["me-application"] = {
      data: { confirmation_expires_at: "2027-02-22T09:00:00Z" },
    };
    await render();
    expect(container.textContent).toContain("youreInConfirmTitle");
    expect(container.textContent).toContain("deadlineLabel(");
    expect(links()).toEqual([["myApplication", "/my-applications/1"]]);
  });

  it("points to the unanswered RSVPs until none can be answered (H59)", async () => {
    const rsvp = (activityId: number, name: string, answer: string | null = null) => ({
      activityId,
      name,
      answer,
      locked: false,
      closesAt: "2027-02-25T20:00:00Z",
    });
    mocks.resources.me = { data: { items: [rsvp(1, "Cena"), rsvp(2, "Desayuno")] } };
    await render();
    expect(container.textContent).toContain("homeRsvpsPending(2)");
    expect(links()).toEqual([["scheduleMyAttendance", "/settings/profile?tab=attendance"]]);

    mocks.resources.me = { data: { items: [rsvp(1, "Cena"), rsvp(2, "Desayuno", "no")] } };
    await render();
    expect(container.textContent).toContain("homeRsvpPending(Cena)");

    mocks.resources.me = { data: { items: [rsvp(1, "Cena", "yes")] } };
    await render();
    expect(container.textContent).toBe("event information");
  });

  it("sends a new account straight to the only open form", async () => {
    mocks.me = { hasEventAccess: false, hasProject: false, capabilities: [] };
    mocks.resources[String(PUBLIC_APPLICATIONS_KEY[0])] = {
      data: { applications: [{ id: 4, name: "Participantes", close_at: null }] },
    };
    await render();
    expect(container.textContent).toContain("homeNoApplication");
    expect(links()).toEqual([["applyNow", "/my-applications/4"]]);
  });

  it("lists what is on now and what comes next, linked to the program", async () => {
    mocks.live["viewer-schedule"] = {
      data: {
        items: [
          activity(1, "Taller", "2027-02-20T11:00:00Z", "2027-02-20T13:00:00Z"),
          activity(2, "Cena", "2027-02-21T19:00:00Z", "2027-02-21T20:00:00Z"),
          activity(3, "Clausura", "2027-02-21T21:00:00Z", "2027-02-21T22:00:00Z"),
        ],
      },
    };
    await render();
    expect(container.textContent).toMatch(/scheduleNow.*Taller.*homeLater.*domingo.*Cena/);
    expect(container.textContent).not.toContain("Clausura");
    expect(links().map(([, href]) => href)).toEqual([
      "/timetable?activity=1",
      "/timetable?activity=2",
    ]);
  });

  it("says pending items failed to load instead of implying there are none", async () => {
    mocks.live["me-applications"] = { error: new Error("offline") };
    mocks.resources[String(PUBLIC_EVENT_KEY[0])] = { data: {} };
    await render();
    expect(container.querySelector("button")).not.toBeNull();
    await act(async () => container.querySelector("button")?.click());
    expect(mocks.refetch).toHaveBeenCalled();
    expect(container.textContent).toContain("event information");
  });

  it("waits for the personal reads before showing anything they could push down", async () => {
    mocks.live["me-applications"] = { loading: true };
    await render();
    expect(container.querySelector('[role="status"]')).not.toBeNull();
    expect(container.querySelector("[hidden]")?.textContent).toBe("event information");
  });

  it("opens a company representative's next step, nearest deadline first (H73)", async () => {
    mocks.me = {
      hasEventAccess: true,
      hasProject: false,
      capabilities: [],
      soleSponsorEnterpriseId: 13,
    };
    mocks.companyItems = [
      {
        key: "challenge-4",
        name: { text: "Orbital challenge" },
        status: "nextActionChallengeJudging",
        done: false,
        dueDate: "2027-02-01",
        href: "/challenges/4?tab=judging",
      },
      {
        key: "merch",
        name: { key: "sponsorMerch" },
        status: "merchEmpty",
        done: false,
        dueDate: "2027-02-15",
        href: "/sponsor-logistics?tab=merch",
      },
      { key: "talk", done: true, dueDate: null },
    ];
    await render();
    expect(container.textContent).toContain("Orbital challenge");
    expect(container.textContent).toContain(
      "homeStepWithDeadline(nextActionChallengeJudging|dueDateLabel",
    );
    expect(container.textContent).not.toContain("sponsorMerch");
    expect(links()).toContainEqual(["complete", "/challenges/4?tab=judging"]);

    mocks.companyItems = [{ key: "talk", done: true, dueDate: null }];
    await render();
    expect(container.textContent).not.toContain("Orbital challenge");
  });
});
