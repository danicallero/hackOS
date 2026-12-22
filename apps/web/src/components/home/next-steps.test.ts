import { describe, expect, it } from "vitest";
import type { MyResponseSummary, PublicForm } from "@/lib/my-applications";
import type { NativeProject } from "@/lib/native-projects";
import { mayNeedPlace, nextSteps } from "@/lib/next-steps";
import type { RsvpItem } from "@/lib/rsvp";
import type { Me } from "@/lib/types";

const NOW = Date.parse("2027-02-20T12:00:00Z");
const LATER = "2027-02-21T09:00:00Z";
const EARLIER = "2027-02-20T09:00:00Z";

const account = (facts: Partial<Me> = {}) =>
  ({
    hasEventAccess: false,
    isEnterpriseJudge: false,
    isSponsorRep: false,
    capabilities: [],
    ...facts,
  }) as unknown as Me;
const participant = account({ hasEventAccess: true });
const response = (status: string, facts: Partial<MyResponseSummary> = {}) =>
  ({
    application_id: 1,
    application_name: "Participantes",
    status,
    can_delete_draft: true,
    closed: false,
    ...facts,
  }) as MyResponseSummary;
const form = { id: 1, name: "Participantes", close_at: LATER } as PublicForm;
const project = (
  submissionStatus: string,
  statuses: (string | null)[] = [],
  facts: Partial<NativeProject> = {},
) =>
  ({
    id: 3,
    name: "SafeWalk",
    canSubmit: true,
    submissionStatus,
    challenges: statuses.map((status, id) => ({ id, status, assignedRoomName: "Aula 1" })),
    ...facts,
  }) as unknown as NativeProject;

type Input = Parameters<typeof nextSteps>[0];
const steps = (input: Partial<Input>) =>
  nextSteps({
    me: participant,
    responses: [],
    forms: [],
    projects: [],
    rsvps: [],
    event: { hackingEndsAt: LATER, projectSubmissionsCloseAt: null },
    now: NOW,
    ...input,
  });
const kinds = (input: Partial<Input>) => steps(input).map((step) => step.kind);

describe("nextSteps (H12, H15, H20, H38)", () => {
  it("puts the judging call first, then the place, then the project", () => {
    expect(
      kinds({
        responses: [response("accepted")],
        projects: [project("draft", ["waiting", "called"])],
      }),
    ).toEqual(["called", "confirm", "submit"]);
  });

  it.each(["called", "in_room", "presenting"])("keeps the call while the team is %s", (status) => {
    expect(kinds({ projects: [project("submitted", [status])] })).toEqual(["called"]);
  });

  it("has nothing for a submitted project that only waits its turn", () => {
    expect(steps({ projects: [project("submitted", ["waiting", "finished", null])] })).toEqual([]);
  });

  it.each(["draft", "review", "waitlist"])("tells an applicant their %s application", (status) => {
    expect(kinds({ me: account(), responses: [response(status)], forms: [form] })).toEqual([
      status,
    ]);
  });

  it("gives an unsent application its form's deadline", () => {
    expect(steps({ me: account(), responses: [response("draft")], forms: [form] })).toMatchObject([
      { kind: "draft", deadline: LATER },
    ]);
    expect(steps({ me: account(), responses: [response("draft")] })).toMatchObject([
      { kind: "draft", deadline: null },
    ]);
  });

  it("separates an application returned for changes from a first draft", () => {
    expect(
      kinds({ me: account(), responses: [response("draft", { can_delete_draft: false })] }),
    ).toEqual(["returned"]);
  });

  it("asks a new account to apply only while a form is open", () => {
    expect(kinds({ me: account(), forms: [form] })).toEqual(["apply"]);
    expect(kinds({ me: account() })).toEqual([]);
  });

  it("offers open forms again when the earlier application expired unsent", () => {
    expect(
      kinds({ me: account(), forms: [form], responses: [response("draft", { closed: true })] }),
    ).toEqual(["apply"]);
  });

  it("does not ask someone who was turned down to apply again", () => {
    expect(kinds({ me: account(), forms: [form], responses: [response("rejected")] })).toEqual([]);
  });

  it.each([
    ["a volunteer", account({ hasEventAccess: true })],
    ["a judge without access", account({ isEnterpriseJudge: true })],
    ["a sponsor representative without access", account({ isSponsorRep: true })],
    ["staff without access", account({ capabilities: ["judge:panel"] as Me["capabilities"] })],
  ])("never asks %s to apply", (_who, me) => {
    expect(mayNeedPlace(me)).toBe(false);
    expect(kinds({ me, forms: [form] })).toEqual([]);
  });

  it("drops undecided applications once the person already has access", () => {
    expect(kinds({ responses: [response("review"), response("draft")] })).toEqual([]);
  });

  it("takes the submission deadline, then the end of hacking, and hides a past one", () => {
    const deadline = (event: Input["event"]) =>
      steps({ projects: [project("draft")], event }).map(
        (step) => step.kind === "submit" && step.deadline,
      );
    expect(deadline({ hackingEndsAt: EARLIER, projectSubmissionsCloseAt: LATER })).toEqual([LATER]);
    expect(deadline({ hackingEndsAt: LATER, projectSubmissionsCloseAt: null })).toEqual([LATER]);
    expect(deadline({ hackingEndsAt: LATER, projectSubmissionsCloseAt: EARLIER })).toEqual([null]);
    expect(deadline(null)).toEqual([null]);
  });

  it("asks for the RSVPs still open and unanswered, soonest to close first (H59)", () => {
    const rsvp = (activityId: number, facts: Partial<RsvpItem> = {}) =>
      ({ activityId, answer: null, locked: false, closesAt: LATER, ...facts }) as RsvpItem;
    const [step] = steps({
      rsvps: [
        rsvp(1),
        rsvp(2, { closesAt: "2027-02-20T18:00:00Z" }),
        rsvp(3, { answer: "unsure" }),
        rsvp(4, { locked: true }),
        rsvp(5, { closesAt: EARLIER }),
      ],
    });
    expect(step.kind === "rsvp" && step.items.map((item) => item.activityId)).toEqual([2, 1]);
    expect(kinds({ rsvps: [rsvp(3, { answer: "no" }), rsvp(4, { locked: true })] })).toEqual([]);
  });

  it("does not ask for a submission the person cannot make", () => {
    expect(kinds({ projects: [project("draft", [], { canSubmit: false })] })).toEqual([]);
  });
});
