import type {
  JudgingPlannerData,
  PastEditionShape,
  PlannerQueue,
  PlannerRoom,
} from "@hackos/shared/judging-plan";
import { describe, expect, it } from "vitest";
import {
  activeGuess,
  addTrialQueue,
  addTrialRoom,
  backToGuess,
  changesToApply,
  dayInput,
  EMPTY_PLAN,
  editQueue,
  eventChanges,
  hidesGuess,
  isConflict,
  isNameTaken,
  moveRoom,
  newRoomName,
  type PlanDraft,
  planFromPast,
  planView,
  removeTrial,
  rename,
  setRoomCount,
  settleConflicts,
  suggestRooms,
  withDoorPlaces,
  withoutApplied,
  withRoomCount,
} from "./plan-model";

const upTo = (count: number) => Array.from({ length: count }, (_, index) => index + 1);

const queue = (id: number, teams: number, own: Partial<PlannerQueue> = {}): PlannerQueue => ({
  id,
  name: `Queue ${id}`,
  enterpriseId: id,
  enterpriseName: `Company ${id}`,
  mandatory: false,
  challenges: 1,
  presentationMinutes: 5,
  preparationMinutes: 1,
  observed: null,
  doorPlaces: 2,
  placed: [],
  toPlace: upTo(teams),
  ...own,
});

const room = (id: number, queueId: number | null, own: Partial<PlannerRoom> = {}): PlannerRoom => ({
  id,
  name: `Room ${id}`,
  enterpriseId: queueId,
  queueId,
  doorPlaces: null,
  busy: false,
  stopped: false,
  inside: null,
  ...own,
});

const event = (own: Partial<JudgingPlannerData> = {}): JudgingPlannerData => ({
  eventKey: "now",
  pastEditions: [],
  startsAt: "2027-02-28T10:00:00.000Z",
  endsAt: "2027-02-28T14:00:00.000Z",
  now: "2027-02-20T10:00:00.000Z",
  started: false,
  handoffMinutes: 5,
  projects: 40,
  drafts: 10,
  submissionsOpen: true,
  people: null,
  peoplePerTeam: 3,
  defaults: { presentationMinutes: 5, preparationMinutes: 2, doorPlaces: 2 },
  queues: [queue(1, 40, { mandatory: true }), queue(2, 12)],
  rooms: [room(11, 1), room(12, 2), room(13, null)],
  teams: upTo(40).map((id) => ({ id, wish: "no_preference" })),
  sharedPeople: [],
  ...own,
});

const view = (data: JudgingPlannerData, draft: PlanDraft, past: PastEditionShape | null = null) =>
  planView(data, past, draft, (own) => own.name);
const roomNumber = (number: number) => `Room ${number}`;
const suggested = (data: JudgingPlannerData, draft: PlanDraft) =>
  suggestRooms(draft, data, view(data, draft), roomNumber);

describe("planView (H29, H39)", () => {
  it("is the event while nothing changes, with a margin of a sixth of the time", () => {
    const now = view(event(), EMPTY_PLAN);
    expect(now).toMatchObject({ projects: 40, length: 240, marginMinutes: 40 });
    expect(now.queues.map(({ teams, real }) => ({ teams, real }))).toEqual([
      { teams: 40, real: {} },
      { teams: 12, real: {} },
    ]);
    expect(now.plan.finishesIn).toBe(240);
    expect(now.spareRooms.map((own) => own.id)).toEqual([13]);
  });

  it("keeps the event's figure next to each one that changes", () => {
    const data = event();
    let draft: PlanDraft = { ...EMPTY_PLAN, projects: 100 };
    draft = editQueue(draft, data, 2, "presentationMinutes", 8);
    const [everyone, prize] = view(data, draft).queues;
    expect(everyone).toMatchObject({ teams: 100, real: { teams: 40 } });
    expect(prize).toMatchObject({ teams: 30, real: { teams: 12, presentationMinutes: 5 } });
    draft = editQueue(draft, data, 2, "teams", 25);
    expect(view(data, draft).queues[1]).toMatchObject({ teams: 25, real: { teams: 12 } });
  });

  it("counts what is left at the real pace once it has started", () => {
    const data = event({
      started: true,
      now: "2027-02-28T12:00:00.000Z",
      queues: [
        queue(1, 10, {
          observed: { presentationMinutes: 7, preparationMinutes: 1 },
          placed: [50],
        }),
      ],
      rooms: [room(11, 1, { busy: true, inside: { teamId: 51, minutesLeft: 3 } })],
    });
    const now = view(data, { ...EMPTY_PLAN, projects: 500 });
    expect(now).toMatchObject({ projects: 40, length: 120, origin: data.now });
    expect(now.queues[0]).toMatchObject({ teams: 11, observed: true, presentationMinutes: 7 });
    expect(now.plan.finishesIn).toBe(3 + 11 * 8);
    expect(moveRoom(EMPTY_PLAN, data, 11, null)).toBe(EMPTY_PLAN);
  });

  it("follows the queue's places at the door, except in rooms with their own", () => {
    const data = event({ rooms: [room(11, 1), room(12, 1, { doorPlaces: 0 })] });
    const draft = editQueue(EMPTY_PLAN, data, 1, "doorPlaces", 3);
    const places = (own: JudgingPlannerData) =>
      view(own, draft).queues[0]?.rooms.map((item) => item.doorPlaces);
    expect(places(data)).toEqual([3, 0]);
    expect(places({ ...data, rooms: [room(12, 1, { doorPlaces: 0 })] })).toEqual([3]);
  });

  it("works from typed numbers when nobody has entered", () => {
    const data = event({ projects: 0, queues: [], rooms: [], teams: [] });
    const typed = addTrialQueue(
      { ...EMPTY_PLAN, projects: 60 },
      { name: "Open", teams: 60, ...data.defaults },
    );
    expect(view(data, typed).plan.finishesIn).toBeNull();
    const draft = suggested(data, typed);
    const planned = view(data, draft);
    expect(planned.plan.finishesIn).toBeLessThanOrEqual(200);
    expect(planned.queues[0]?.rooms).toHaveLength(3);
    const input = dayInput(data, null, planned, draft, { late: 0, missing: 0 });
    expect(input.queues[0]).toMatchObject({ teams: 60, toPlace: [] });
  });
});

describe("trial queues and rooms", () => {
  it("are renamed and removed, and their rooms are left without a queue", () => {
    const data = event();
    let draft = addTrialQueue(EMPTY_PLAN, { name: "New", teams: 9, ...data.defaults });
    const queueId = draft.trialQueues[0]!.id;
    draft = addTrialRoom(draft, "Tent", queueId);
    const roomId = draft.trialRooms[0]!.id;
    expect(queueId).toBeLessThan(0);
    expect(roomId).not.toBe(queueId);
    draft = rename(moveRoom(draft, data, 13, queueId), queueId, "Newer");
    const trial = view(data, draft).queues.at(-1);
    expect(trial).toMatchObject({ name: "Newer", trial: true, teams: 9 });
    expect(trial?.rooms.map((own) => own.id)).toEqual([13, roomId]);
    draft = removeTrial(draft, queueId);
    expect(view(data, draft).spareRooms.map((own) => own.id)).toEqual([13, roomId]);
    expect(removeTrial(draft, roomId).trialRooms).toEqual([]);
  });

  it("copy an earlier edition, which scales with the number of projects", () => {
    const past: PastEditionShape = {
      projects: 20,
      queues: [queue(7, 20, { mandatory: true }), queue(8, 5)],
      teams: upTo(20).map((id) => ({ id, wish: "early" })),
      sharedPeople: [],
      people: null,
      peoplePerTeam: null,
      rooms: { 7: 2, 8: 1 },
    };
    const data = event();
    const draft = { ...planFromPast("before", past, roomNumber), projects: 60 };
    const planned = view(data, draft, past);
    expect(planned.queues.map((own) => [own.teams, own.rooms.length, own.trial])).toEqual([
      [60, 2, true],
      [15, 1, true],
    ]);
    expect(planned.spareRooms.map((own) => own.id)).toEqual([11, 12, 13]);
    expect(eventChanges(data, moveRoom(draft, data, 11, planned.queues[0]!.id))).toEqual([]);
    const input = dayInput(data, past, planned, draft, { late: 0.1, missing: 0 });
    expect(input.queues[1]?.toPlace).toEqual(upTo(5));
    expect(input.teams).toBe(past.teams);
  });
});

describe("suggestRooms", () => {
  it("uses the rooms without a queue first and frees the ones that are not needed", () => {
    const data = event({
      queues: [queue(1, 66), queue(2, 5)],
      rooms: [room(11, 1), room(12, 2), room(13, 2), room(14, null)],
    });
    const draft = suggested(data, EMPTY_PLAN);
    const planned = view(data, draft);
    expect(planned.queues.map((own) => own.rooms.length)).toEqual([2, 1]);
    expect(planned.plan).toMatchObject({ rooms: 3, roomsNeeded: 3 });
    expect(draft.trialRooms).toEqual([]);

    const more = suggested(data, editQueue(draft, data, 1, "teams", 160));
    expect(more.trialRooms).toHaveLength(2);
    expect(suggested(data, { ...more, queues: {} }).trialRooms).toEqual([]);
  });
});

describe("applying (H29)", () => {
  const data = event();
  function changed() {
    let draft = addTrialQueue(EMPTY_PLAN, { name: "New", teams: 9, ...data.defaults });
    const trial = draft.trialQueues[0]!.id;
    draft = addTrialRoom(draft, "Tent", 2);
    draft = addTrialRoom(draft, "Attic", trial);
    draft = moveRoom(draft, data, 11, trial);
    draft = moveRoom(draft, data, 13, 1);
    draft = editQueue(draft, data, 1, "teams", 90);
    draft = editQueue(draft, data, 2, "doorPlaces", 1);
    return editQueue(draft, data, 2, "preparationMinutes", 2);
  }

  it("writes only what differs in real queues and rooms, and the trial rooms chosen", () => {
    const draft = changed();
    const [tent, attic] = draft.trialRooms.map((own) => own.id) as [number, number];
    expect(changesToApply(data, draft, new Set())).toEqual({
      rooms: [{ roomId: 13, from: null, to: 1 }],
      newRooms: [],
      doorPlaces: [{ queueId: 2, from: 2, to: 1 }],
      times: [
        {
          queueId: 2,
          from: { presentationSeconds: 300, preparationSeconds: 60 },
          to: { presentationSeconds: 300, preparationSeconds: 120 },
        },
      ],
    });
    expect(changesToApply(data, draft, new Set([tent, attic])).newRooms).toEqual([
      { name: "Tent", queueId: 2 },
      { name: "Attic", queueId: null },
    ]);
    const left = withoutApplied(draft, new Set([tent]));
    expect(eventChanges(data, left)).toEqual([]);
    expect(left.trialRooms.map((own) => own.name)).toEqual(["Attic"]);
    expect(left.trialQueues).toHaveLength(1);
    expect(left.queues).toEqual({ 1: { teams: { from: 40, to: 90 } } });
  });

  it("holds back what the event changed meanwhile until somebody decides", () => {
    const draft = changed();
    const later = event({
      queues: [queue(1, 40, { mandatory: true }), queue(2, 12, { doorPlaces: 4 })],
      rooms: [room(11, 1), room(12, 2), room(13, 2)],
    });
    expect(eventChanges(later, draft).filter(isConflict)).toHaveLength(2);
    expect(changesToApply(later, draft, new Set())).toMatchObject({ rooms: [], doorPlaces: [] });
    const kept = settleConflicts(draft, later, "plan");
    expect(changesToApply(later, kept, new Set())).toMatchObject({
      rooms: [{ roomId: 13, from: 2, to: 1 }],
      doorPlaces: [{ queueId: 2, from: 4, to: 1 }],
    });
    expect(eventChanges(later, settleConflicts(draft, later, "event"))).toHaveLength(1);
  });
});

describe("the guess from past years (H29)", () => {
  const years = [
    {
      year: 2026,
      projects: 100,
      people: null,
      peoplePerTeam: 3.5,
      challenges: [{ name: "Best of Company 2", enterprise: null, teams: 30 }],
      sharedProjects: 10,
      byChallenges: [[1, 100]] as [number, number][],
    },
  ];
  const few = event({ projects: 10, queues: [queue(1, 10, { mandatory: true }), queue(2, 4)] });
  const teams = (draft: PlanDraft, data = few) => {
    const now = planView(data, null, draft, (own) => own.name, activeGuess(data, years));
    return [now.projects, ...now.queues.map((own) => own.teams)];
  };

  it("adds to the real teams the share of the projects still to come", () => {
    expect(teams(EMPTY_PLAN)).toEqual([100, 100, 4 + 27]);
  });

  it("never touches a typed number, and comes back when asked", () => {
    const typed = { ...editQueue(EMPTY_PLAN, few, 2, "teams", 9), projects: 50 };
    expect(teams(typed)).toEqual([50, 50, 9]);
    expect(hidesGuess(typed)).toBe(true);
    expect(teams(backToGuess(typed))).toEqual([100, 100, 31]);
    expect(hidesGuess(backToGuess(typed))).toBe(false);
  });

  it("leaves when there are as many projects, or none can come", () => {
    const many = event({ projects: 100, queues: [queue(1, 100, { mandatory: true })] });
    expect(activeGuess(many, years)).toBeNull();
    expect(activeGuess({ ...few, submissionsOpen: false }, years)).toBeNull();
    expect(activeGuess({ ...few, started: true }, years)).toBeNull();
    expect(teams(EMPTY_PLAN, { ...few, submissionsOpen: false })).toEqual([10, 10, 4]);
  });

  it("is not something to apply, and the places at the door are", () => {
    const now = planView(few, null, EMPTY_PLAN, (own) => own.name, activeGuess(few, years));
    const advice = new Map([[1, { id: 1, places: 3, laterWithLess: 20 }]]);
    const draft = withDoorPlaces(EMPTY_PLAN, few, now, advice);
    expect(eventChanges(few, EMPTY_PLAN)).toEqual([]);
    expect(eventChanges(few, draft)).toMatchObject([{ queueId: 1, field: "doorPlaces", to: 3 }]);
  });
});

describe("names of what is on trial (H46)", () => {
  it("never gives or takes the name of another room or queue", () => {
    const data = event({ rooms: [room(11, 1, { name: "Trial room 1" })] });
    const name = (number: number) => `Trial room ${number}`;
    const draft = addTrialRoom(EMPTY_PLAN, newRoomName(EMPTY_PLAN, data, name), 1);
    const [trial] = draft.trialRooms;
    expect(trial?.name).toBe("Trial room 2");
    expect(isNameTaken(draft, data, trial?.id ?? 0, " trial ROOM 1 ")).toBe(true);
    expect(isNameTaken(draft, data, trial?.id ?? 0, "Trial room 2")).toBe(false);
  });
});

describe("setRoomCount (H39)", () => {
  const count = (draft: PlanDraft, data: JudgingPlannerData, queueId: number, rooms: number) => {
    const now = planView(data, null, draft, (own) => own.name);
    const own = now.queues.find((item) => item.id === queueId);
    if (!own) throw new Error("no queue");
    return setRoomCount(draft, data, now, own, rooms, (number) => `Room ${number}`);
  };
  const roomsOf = (draft: PlanDraft, data: JudgingPlannerData, queueId: number) =>
    planView(data, null, draft, (own) => own.name)
      .queues.find((item) => item.id === queueId)
      ?.rooms.map((own) => own.name);

  it("adds the free rooms of the event first, then trial ones with a name nobody has", () => {
    const data = event({ rooms: [room(11, 1), room(12, 2), room(13, null), room(4, null)] });
    const more = count(EMPTY_PLAN, data, 1, 4);
    expect(roomsOf(more, data, 1)).toEqual(["Room 11", "Room 13", "Room 4", "Room 1"]);
    expect(more.trialRooms).toHaveLength(1);
  });

  it("takes trial rooms away first, and gives a queue back the room it had", () => {
    const data = event();
    const more = count(EMPTY_PLAN, data, 1, 3);
    const back = count(more, data, 1, 2);
    expect(roomsOf(back, data, 1)).toEqual(["Room 11", "Room 13"]);
    expect(back.trialRooms).toEqual([]);
    const swapped = count(count(EMPTY_PLAN, data, 2, 0), data, 2, 1);
    expect(roomsOf(swapped, data, 2)).toEqual(["Room 12"]);
    expect(eventChanges(data, swapped)).toEqual([]);
  });

  it("never takes a room that has a team", () => {
    const busy = { busy: true, inside: { teamId: 1, minutesLeft: 3 } };
    const data = event({ rooms: [room(11, 1, busy), room(12, 1)] });
    expect(roomsOf(count(EMPTY_PLAN, data, 1, 0), data, 1)).toEqual(["Room 11"]);
    const own = planView(data, null, EMPTY_PLAN, (item) => item.name).queues[0];
    if (!own) throw new Error("no queue");
    expect(withRoomCount(own, 1).rooms).toMatchObject([{ busyFor: 3 }]);
    expect(withRoomCount(own, 3).rooms).toHaveLength(3);
  });
});
