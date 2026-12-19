import { describe, expect, it } from "vitest";
import type { Challenge } from "./challenges";
import {
  type CompanyPendingInput,
  companyPending,
  isOverdue,
  nextPending,
} from "./company-pending";

const challenge = (values: Partial<Challenge> = {}): Challenge => ({
  id: 3,
  title: "Orbit",
  title_i18n: null,
  description: "Detect fires",
  description_i18n: null,
  criteria: "Impact",
  criteria_i18n: null,
  prizes: [{ name: "Drone" }],
  judging_panel_criteria: [{ key: "impact", label: "Impact", kind: "scale" }] as never,
  target_seconds_per_team: null,
  max_in_waiting_area: null,
  visibility: "hidden",
  available_from: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  ...values,
});

const input = (values: Partial<CompanyPendingInput> = {}): CompanyPendingInput => ({
  challenges: [],
  canPublish: false,
  talks: null,
  merchCount: 0,
  team: null,
  self: null,
  helper: null,
  dueDate: { challenges: null, merch: null, schedule: null },
  hrefs: {
    talks: "/talks",
    merch: "/merch",
    rsvp: "/rsvp",
    team: "/team",
    dietary: "/dietary",
    attendance: "/attendance",
    helper: "/helper",
  },
  ...values,
});

const slot = { id: 19 } as never;

describe("companyPending (H73)", () => {
  it("leaves a representative's finished hidden challenge done, waiting for the reveal (H45)", () => {
    const item = companyPending(input({ challenges: [challenge()] })).find(
      (entry) => entry.key === "challenge-3",
    );
    expect(item).toMatchObject({ done: true, status: "hiddenOption", href: "/challenges/3" });
  });

  it("asks staff to publish the same challenge", () => {
    const [item] = companyPending(
      input({ challenges: [challenge()], canPublish: true, merchCount: 1 }),
    );
    expect(item).toMatchObject({
      done: false,
      status: "nextActionChallengePublish",
      href: "/challenges/3?tab=publish",
    });
  });

  it("names the missing step with the challenges page deadline", () => {
    const [item] = companyPending(
      input({
        challenges: [challenge({ judging_panel_criteria: [] })],
        merchCount: 1,
        dueDate: { challenges: "2027-02-01", merch: null, schedule: null },
      }),
    );
    expect(item).toMatchObject({
      done: false,
      status: "nextActionChallengeJudging",
      href: "/challenges/3?tab=judging",
      dueDate: "2027-02-01",
    });
  });

  it("tells a talk to book, to place and to fill apart", () => {
    const talk = (talks: CompanyPendingInput["talks"]) =>
      companyPending(input({ talks })).find((item) => item.key === "talk");
    expect(talk(null)).toBeUndefined();
    expect(talk([])?.status).toBe("sponsorBookHour");
    expect(talk([{ slot: null, activity: { id: 1 } }])?.status).toBe("sponsorNoHour");
    expect(talk([{ slot, activity: null }])?.status).toBe("sponsorTalkMissing");
    expect(talk([{ slot, activity: { id: 1 } }])).toMatchObject({ done: true, dueDate: null });
  });

  it("counts colleagues who still owe an answer, among those asked", () => {
    const team = {
      members: [
        { userId: 1, items: [{ answer: "yes" }] },
        { userId: 2, items: [{ answer: null }, { answer: "no" }] },
        { userId: 3, items: [] },
      ],
    };
    const rsvp = companyPending(input({ team })).find((item) => item.key === "rsvp");
    expect(rsvp).toMatchObject({
      done: false,
      status: "pendingTeamSilent",
      statusVars: { count: 1, total: 2 },
      href: "/rsvp",
    });
    expect(
      companyPending(input({ team: { members: [{ userId: 1, items: [] }] } })).some(
        (i) => i.key === "rsvp",
      ),
    ).toBe(false);
  });

  it("puts pending items first, nearest deadline first", () => {
    const keys = companyPending(
      input({
        challenges: [challenge({ description: "" })],
        talks: [],
        merchCount: 0,
        dueDate: { challenges: "2027-02-01", merch: "2027-01-15", schedule: null },
      }),
    ).map((item) => item.key);
    expect(keys).toEqual(["merch", "challenge-3", "talk"]);
    const done = companyPending(input({ merchCount: 2, talks: [] }));
    expect(done.map((item) => [item.key, item.done])).toEqual([
      ["talk", false],
      ["merch", true],
    ]);
  });
});

describe("a member's own steps (H43, H61, #933)", () => {
  const team = (...answers: (string | null)[][]) => ({
    members: answers.map((items, index) => ({
      userId: index + 1,
      items: items.map((answer) => ({ answer })),
    })),
  });
  const find = (values: Partial<CompanyPendingInput>, key: string) =>
    companyPending(input({ merchCount: 1, ...values })).find((item) => item.key === key);

  it("asks a member alone in the company to invite colleagues, then counts them", () => {
    const self = { userId: 1, dietaryMissing: false };
    expect(find({ team: team([]), self }, "team")).toMatchObject({
      done: false,
      status: "companyTeamInvite",
      href: "/team",
    });
    expect(find({ team: team([], []), self }, "team")).toMatchObject({
      done: true,
      status: "companyTeamMembers",
      statusVars: { count: 2 },
    });
  });

  it("leaves the team and personal steps out for staff", () => {
    const keys = companyPending(input({ team: team([], []) })).map((item) => item.key);
    expect(keys).not.toContain("team");
    expect(keys).not.toContain("self");
  });

  it("asks for allergies first, then the member's own unanswered activities", () => {
    expect(
      find({ self: { userId: 1, dietaryMissing: true }, team: team([null]) }, "self"),
    ).toMatchObject({
      done: false,
      status: "companySelfDietary",
      href: "/dietary",
    });
    expect(
      find({ self: { userId: 1, dietaryMissing: false }, team: team([null], ["yes"]) }, "self"),
    ).toMatchObject({
      done: false,
      status: "companySelfRsvp",
      href: "/attendance",
    });
    expect(
      find({ self: { userId: 2, dietaryMissing: false }, team: team([null], ["yes"]) }, "self"),
    ).toMatchObject({
      done: true,
      status: "companySelfDone",
    });
  });

  it("asks a helper to publish their profile to get the teams' requests", () => {
    expect(find({ helper: { published: false } }, "helper")).toMatchObject({
      done: false,
      status: "companyHelpOff",
      href: "/helper",
    });
    expect(find({ helper: { published: true } }, "helper")).toMatchObject({ done: true });
    expect(find({}, "helper")).toBeUndefined();
  });

  it("picks the nearest deadline as the next step, and nothing once all is done", () => {
    const items = companyPending(
      input({
        self: { userId: 1, dietaryMissing: true },
        talks: [],
        dueDate: { challenges: null, merch: null, schedule: "2027-01-20" },
      }),
    );
    expect(nextPending(items)?.key).toBe("talk");
    expect(nextPending(companyPending(input({ merchCount: 1 })))).toBeNull();
    expect(nextPending(null)).toBeNull();
  });
});

describe("isOverdue", () => {
  it("is past only after the due day", () => {
    expect(isOverdue("2027-02-01", "2027-02-01")).toBe(false);
    expect(isOverdue("2027-02-01", "2027-02-02")).toBe(true);
    expect(isOverdue(null, "2027-02-02")).toBe(false);
  });
});
