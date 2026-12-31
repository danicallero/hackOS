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
  scoring: "each_judge",
  judging_panel_criteria: [{ key: "impact", label: "Impact", kind: "scale" }] as never,
  target_seconds_per_team: null,
  presentation_seconds: 480,
  preparation_seconds: 120,
  max_in_waiting_area: null,
  visibility: "hidden",
  available_from: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  ...values,
});

const input = (values: Partial<CompanyPendingInput> = {}): CompanyPendingInput => ({
  hasDescription: true,
  challenges: [],
  canPublish: false,
  talks: null,
  hourToGive: true,
  merchCount: 0,
  posts: [],
  helper: null,
  dueDate: { challenges: null, merch: null, schedule: null },
  hrefs: { description: "/description", talks: "/talks", merch: "/merch", helper: "/helper" },
  ...values,
});

const slot = { id: 19 } as never;

describe("companyPending (H73)", () => {
  it("asks for each post that waits for the company, before the day it is planned (#2207)", () => {
    const post = { id: 5, network: "LinkedIn", dueDate: "2027-01-10", href: "/post" };
    expect(companyPending(input({ posts: [post] }))[0]).toMatchObject({
      ...{ key: "post-5", done: false, href: "/post", dueDate: "2027-01-10" },
      ...{ status: "companyPostWaiting", statusVars: { network: "LinkedIn" } },
    });
  });

  it("leaves a representative's finished hidden challenge done, waiting for the reveal (H45)", () => {
    const item = companyPending(input({ challenges: [challenge()] })).find(
      (entry) => entry.key === "challenge-3",
    );
    expect(item).toMatchObject({
      done: true,
      status: "companyChallengeReady",
      href: "/challenges/3",
    });
  });

  it("asks staff to publish the same challenge", () => {
    const [item] = companyPending(
      input({ challenges: [challenge()], canPublish: true, merchCount: 1 }),
    );
    expect(item).toMatchObject({
      done: false,
      status: "nextActionChallengePublish",
      href: "/challenges/3",
    });
  });

  it("names the missing step with the challenges page deadline", () => {
    const [item] = companyPending(
      input({
        challenges: [challenge({ prizes: [] })],
        merchCount: 1,
        dueDate: { challenges: "2027-02-01", merch: null, schedule: null },
      }),
    );
    expect(item).toMatchObject({
      done: false,
      status: "nextActionChallengePrize",
      href: "/challenges/3",
      dueDate: "2027-02-01",
    });
  });

  it("tells a talk to book, to place and to fill apart", () => {
    const talk = (talks: CompanyPendingInput["talks"]) =>
      companyPending(input({ talks })).find((item) => item.key === "talk");
    expect(talk(null)).toBeUndefined();
    expect(talk([])?.status).toBe("sponsorBookHour");
    expect(talk([{ slot: null, activity: { id: 1 } }])?.status).toBe("companyTalkPlace");
    expect(talk([{ slot, activity: null }])?.status).toBe("companyTalkFill");
    expect(talk([{ slot, activity: { id: 1 } }])).toMatchObject({ done: true, dueDate: null });
  });

  it("asks for an hour only while the company can give the talk one (H68)", () => {
    const draft = { slot: null, activity: { id: 1 } };
    const talk = (talks: CompanyPendingInput["talks"]) =>
      companyPending(
        input({
          talks,
          hourToGive: false,
          dueDate: { challenges: null, merch: null, schedule: "2027-01-15" },
        }),
      ).find((item) => item.key === "talk");
    expect(talk([draft])).toMatchObject({ done: true, status: "sponsorNoHour", dueDate: null });
    expect(talk([{ slot, activity: { id: 2 } }, draft])).toMatchObject({
      done: true,
      status: "sponsorTalkReady",
    });
    expect(talk([{ slot, activity: null }, draft])?.status).toBe("companyTalkFill");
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
    expect(keys).toEqual(["merch", "challenge-3", "talk", "description"]);
    const done = companyPending(input({ merchCount: 2, talks: [] }));
    expect(done.map((item) => [item.key, item.done])).toEqual([
      ["talk", false],
      ["description", true],
      ["merch", true],
    ]);
  });
});

describe("only what the company itself fills in (H61, H73)", () => {
  const find = (values: Partial<CompanyPendingInput>, key: string) =>
    companyPending(input({ merchCount: 1, ...values })).find((item) => item.key === key);

  it("says what to do next, in the imperative, for the talk and the merchandising", () => {
    expect(find({ talks: [] }, "talk")?.status).toBe("sponsorBookHour");
    expect(find({ talks: [{ slot: null, activity: { id: 1 } }] }, "talk")?.status).toBe(
      "companyTalkPlace",
    );
    expect(find({ talks: [{ slot, activity: null }] }, "talk")?.status).toBe("companyTalkFill");
    expect(find({ merchCount: 0 }, "merch")?.status).toBe("companyMerchAdd");
  });

  it("calls a representative's finished challenge ready, and shows staff its state (H45)", () => {
    expect(find({ challenges: [challenge()] }, "challenge-3")?.status).toBe(
      "companyChallengeReady",
    );
    expect(
      find({ challenges: [challenge({ visibility: "visible" })] }, "challenge-3")?.status,
    ).toBe("challengeState_public");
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
        helper: { published: false },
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
