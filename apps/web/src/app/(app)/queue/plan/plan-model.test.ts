import { judgingOutlook } from "@hackos/shared/judging-day";
import type { JudgingPlannerData, PlannerQueue, PlannerRoom } from "@hackos/shared/judging-plan";
import { describe, expect, it } from "vitest";
import {
  addTrialQueue,
  addTrialRoom,
  changesToApply,
  dayInput,
  EMPTY_PLAN,
  editQueue,
  eventChanges,
  expectedProjects,
  hasPlan,
  isConflict,
  isNameTaken,
  markPopular,
  moveRoom,
  newRoomName,
  type PlanDraft,
  planView,
  queueEnd,
  queueLack,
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
  past: null,
  startsAt: "2027-02-28T10:00:00.000Z",
  endsAt: "2027-02-28T14:00:00.000Z",
  now: "2027-02-20T10:00:00.000Z",
  started: false,
  handoffMinutes: 5,
  projects: 40,
  submissionsOpen: true,
  people: null,
  peoplePerTeam: 3,
  defaults: { presentationMinutes: 5, preparationMinutes: 2, doorPlaces: 2 },
  queues: [queue(1, 40, { mandatory: true }), queue(2, 12)],
  rooms: [room(11, 1), room(12, 2), room(13, null)],
  sharedPeople: [],
  ...own,
});

const view = (data: JudgingPlannerData, draft: PlanDraft) =>
  planView(data, draft, (own) => own.name);
const roomNumber = (number: number) => `Room ${number}`;
const suggested = (data: JudgingPlannerData, draft: PlanDraft) =>
  suggestRooms(draft, data, view(data, draft), roomNumber);

describe("planView (H29, H39)", () => {
  it("is the event while nothing changes, with a sixth of the time to spare", () => {
    const now = view(event(), EMPTY_PLAN);
    expect(now).toMatchObject({ projects: 40, length: 240, simulated: false });
    expect(now.queues.map(({ teams, real }) => ({ teams, real }))).toEqual([
      { teams: 40, real: {} },
      { teams: 12, real: {} },
    ]);
    expect(now.plan).toMatchObject({ finishesIn: 240, roomsNeeded: 3 });
    expect(now.spareRooms.map((own) => own.id)).toEqual([13]);
  });

  it("keeps the event's figure next to each one that changes", () => {
    const data = event();
    let draft: PlanDraft = { ...EMPTY_PLAN, projects: 20 };
    draft = editQueue(draft, data, 2, "presentationMinutes", 8);
    const [everyone, prize] = view(data, draft).queues;
    expect(everyone).toMatchObject({ teams: 20, real: { teams: 40 } });
    expect(prize).toMatchObject({ teams: 6, real: { teams: 12, presentationMinutes: 5 } });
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
    expect(now.queues[0]).toMatchObject({ teams: 11, presentationMinutes: 7 });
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
    const data = event({ projects: 0, queues: [], rooms: [] });
    const typed = addTrialQueue(
      { ...EMPTY_PLAN, projects: 60 },
      { name: "Open", teams: null, ...data.defaults },
    );
    expect(view(data, typed).plan.finishesIn).toBeNull();
    const draft = suggested(data, typed);
    const planned = view(data, draft);
    expect(planned.plan.finishesIn).toBeLessThanOrEqual(200);
    expect(planned.queues[0]?.rooms).toHaveLength(3);
    expect(planned.queues[0]).toMatchObject({ teams: 60, simulated: true });
    const input = dayInput(data, planned);
    expect(input.days[0]).toEqual([60]);
    expect(input.queues[0]?.toPlace).toEqual([]);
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

describe("projects still to come (H29)", () => {
  const few = event({
    projects: 10,
    sharedPeople: [],
    queues: [queue(1, 10, { mandatory: true }), queue(2, 4), queue(3, 0)],
  });
  const expecting = (projects: number, own: Partial<PlanDraft> = {}) => ({
    ...EMPTY_PLAN,
    projects,
    ...own,
  });
  const teams = (draft: PlanDraft, data = few) => {
    const now = view(data, draft);
    return [now.projects, ...now.queues.map((own) => own.teams)];
  };

  it("spreads them over the queues, on top of the real ones", () => {
    const now = view(few, expecting(100));
    const [general, second, third] = now.queues;
    expect(now.simulated).toBe(true);
    expect(general?.teams).toBe(100);
    expect(second?.teams).toBeGreaterThan(4);
    expect((second?.teams ?? 0) + (third?.teams ?? 0)).toBeGreaterThan(60);
    expect(new Set(now.days.map((day) => day[1])).size).toBeGreaterThan(1);
    expect(second?.fullTeams).toBeGreaterThanOrEqual(third?.teams ?? 0);
  });

  it("shows another spread when asked, without changing the ones it plans for", () => {
    const [one, other] = [view(few, expecting(100)), view(few, expecting(100, { seed: 3 }))];
    expect(other.queues.map((own) => own.teams)).not.toEqual(one.queues.map((own) => own.teams));
    expect(other.days).toEqual(one.days);
    expect(hasPlan({ ...EMPTY_PLAN, seed: 3 }, few)).toBe(false);
  });

  it("never touches a typed number", () => {
    const typed = editQueue(expecting(100), few, 2, "teams", 9);
    const now = view(few, typed);
    expect(now.queues[1]).toMatchObject({ teams: 9, fullTeams: 9, simulated: false });
    expect(now.days.every((day) => day[1] === 9)).toBe(true);
  });

  it("plans more teams for a queue that usually fills up", () => {
    const usual = view(few, expecting(100)).days.map((day) => day[2] ?? 0);
    const marked = markPopular(expecting(100), 3, true);
    const popular = view(few, marked).days.map((day) => day[2] ?? 0);
    expect(Math.min(...popular)).toBe(Math.max(...usual));
    expect(markPopular(marked, 3, false).popular).toEqual([]);
  });

  it("opens on the projects there are, and offers what the people expected would make", () => {
    const people = { ...few, people: 240 };
    expect(teams(EMPTY_PLAN, people)).toEqual([10, 10, 4, 0]);
    expect(view(people, EMPTY_PLAN).simulated).toBe(false);
    expect(expectedProjects(people)).toBe(80);
    expect(expectedProjects({ ...people, people: 12 })).toBeNull();
    expect(expectedProjects({ ...people, submissionsOpen: false })).toBeNull();
    expect(expectedProjects({ ...people, started: true })).toBeNull();
    expect(expectedProjects(few)).toBeNull();
    expect(teams(expecting(50), { ...people, started: true })).toEqual([10, 10, 4, 0]);
  });

  it("takes the spread of the last edition when there is one", () => {
    const past = {
      edition: "Before",
      peoplePerTeam: 4,
      byChallenges: [[2, 30]] as [number, number][],
      popularity: [30, 30],
      sharedProjects: 0,
    };
    const data = { ...few, past, people: 240 };
    expect(expectedProjects(data)).toBe(60);
    expect(view(data, expecting(60)).queues[2]?.teams).toBeGreaterThan(30);
  });

  it("is not something to apply, and the places at the door are", () => {
    const outlook = new Map([[1, { id: 1, rooms: 1, places: 3, usualEnd: 0 }]]);
    const draft = withDoorPlaces(expecting(100), few, view(few, expecting(100)), outlook);
    expect(eventChanges(few, expecting(100))).toEqual([]);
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
    const now = view(data, draft);
    const own = now.queues.find((item) => item.id === queueId);
    if (!own) throw new Error("no queue");
    return setRoomCount(draft, data, now, own, rooms, (number) => `Room ${number}`);
  };
  const roomsOf = (draft: PlanDraft, data: JudgingPlannerData, queueId: number) =>
    view(data, draft)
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
    const own = view(data, EMPTY_PLAN).queues[0];
    if (!own) throw new Error("no queue");
    const days = dayInput(data, view(data, EMPTY_PLAN));
    const compared = (rooms: number) => withRoomCount(days, own, rooms).queues[0]?.rooms;
    expect(compared(1)).toMatchObject([{ busyFor: 3 }]);
    expect(compared(3)).toHaveLength(3);
  });
});

describe("the end of each queue and of the whole (H29, H39)", () => {
  const general = (teams: number) => queue(1, teams, { mandatory: true });
  const trial = addTrialQueue(EMPTY_PLAN, {
    name: "New",
    teams: 25,
    presentationMinutes: 5,
    preparationMinutes: 2,
    doorPlaces: 2,
  });
  const trialId = trial.trialQueues[0]!.id;
  const inside = (teamId: number) => ({ busy: true, inside: { teamId, minutesLeft: 4 } });
  const started = { started: true, now: "2027-02-28T12:00:00.000Z" };
  const cases: [string, JudgingPlannerData, PlanDraft][] = [
    ["one room", event({ queues: [general(20)], rooms: [room(11, 1)] }), EMPTY_PLAN],
    ["a queue that does not fit", event(), EMPTY_PLAN],
    [
      "several rooms",
      event({
        queues: [general(40), queue(2, 28), queue(3, 27)],
        rooms: [room(11, 1), room(12, 1), room(13, 2), room(14, 3)],
      }),
      EMPTY_PLAN,
    ],
    [
      "people in two teams",
      event({
        sharedPeople: [
          [1, 2, 3],
          [7, 9],
        ],
      }),
      EMPTY_PLAN,
    ],
    ["a trial queue", event(), addTrialRoom(trial, "Tent", trialId)],
    ["projects to come", event(), { ...EMPTY_PLAN, projects: 90 }],
    ["another spread of them", event(), { ...EMPTY_PLAN, projects: 90, seed: 5 }],
    ["no hours", event({ startsAt: null, endsAt: null }), EMPTY_PLAN],
    [
      "during the judging",
      event({
        ...started,
        queues: [queue(1, 12, { mandatory: true, toPlace: [], placed: upTo(12) }), queue(2, 5)],
        rooms: [room(11, 1, inside(30)), room(12, 2)],
      }),
      EMPTY_PLAN,
    ],
    [
      "only the last team is left, inside",
      event({ ...started, queues: [general(0)], rooms: [room(11, 1, inside(30))] }),
      EMPTY_PLAN,
    ],
  ];

  it.each(cases)("agree with %s", (_name, data, draft) => {
    const now = view(data, draft);
    const plan = judgingOutlook(dayInput(data, now));
    const outlook = { status: "ready" as const, plans: [plan] };
    const ends = now.queues.map(({ id }) => queueEnd(now, id, outlook) ?? 0);
    expect(plan.usualEnd).toBeGreaterThan(0);
    expect(Math.max(...ends)).toBe(plan.usualEnd);
    expect(plan.badEnd).toBeGreaterThanOrEqual(plan.usualEnd);

    const lacks = now.queues.flatMap((own) => queueLack(now, own, outlook) ?? []);
    const { length } = now;
    if (length === null || plan.badEnd <= length) expect(lacks).toEqual([]);
    // Nobody is said to be late while the whole is in time.
    if (length !== null && plan.usualEnd <= length)
      expect(lacks.some((own) => own.late)).toBe(false);
  });

  it("lack as many rooms, one by one, as the whole", () => {
    const data = event({
      queues: [general(40), queue(2, 36), queue(3, 5)],
      rooms: [room(11, 1), room(12, 2), room(13, 3)],
    });
    const now = view(data, EMPTY_PLAN);
    const outlook = {
      status: "ready" as const,
      plans: [judgingOutlook(dayInput(data, now))],
    };
    const lacks = now.queues.map((own) => queueLack(now, own, outlook));
    expect(lacks).toEqual([
      { missing: 1, needed: 2, late: true },
      { missing: 1, needed: 2, late: false },
      null,
    ]);
    expect(now.plan.roomsNeeded).toBe(now.plan.rooms + 2);
  });

  it("are the same in the comparison, and hold still for a small change", () => {
    const data = event();
    const now = view(data, EMPTY_PLAN);
    const days = dayInput(data, now);
    const [first] = judgingOutlook(days).queues;
    expect(judgingOutlook(withRoomCount(days, now.queues[0]!, 1)).queues[0]).toEqual(first);
    const ends = [40, 41, 42, 43, 44].map((teams) => {
      const next = event({ queues: [general(teams), queue(2, 12)], projects: teams });
      return judgingOutlook(dayInput(next, view(next, EMPTY_PLAN))).queues[0]!.usualEnd;
    });
    ends.slice(1).forEach((end, index) => {
      const step = end - ends[index]!;
      // One team more is one turn of six minutes more.
      expect(step).toBeGreaterThanOrEqual(0);
      expect(step).toBeLessThanOrEqual(12);
    });
  });

  it("wait for the days instead of giving an hour that would change", () => {
    const now = view(event(), EMPTY_PLAN);
    expect(queueEnd(now, 1, { status: "working", plans: [] })).toBeUndefined();
    expect(queueEnd(now, 1, { status: "failed", plans: [] })).toBeNull();
    // The last days are from before it had a room.
    const before = {
      usualEnd: 0,
      badEnd: 0,
      queues: [{ id: 1, rooms: 0, usualEnd: 0, places: 1 }],
    };
    expect(queueEnd(now, 1, { status: "working", plans: [before] })).toBeUndefined();
    const roomless = view(event({ rooms: [] }), EMPTY_PLAN);
    expect(queueEnd(roomless, 1, { status: "working", plans: [] })).toBeNull();
  });
});

describe("when there is a plan (H29)", () => {
  const data = event();
  it.each<[string, Partial<PlanDraft>, boolean]>([
    ["nothing changed", {}, false],
    ["the projects of the event typed again", { projects: data.projects }, false],
    ["other projects", { projects: data.projects + 5 }, true],
    ["another end", { endsAt: "2030-01-01T10:00:00.000Z" }, true],
    ["a trial queue", addTrialQueue(EMPTY_PLAN, { name: "New", teams: 3, ...data.defaults }), true],
    ["a trial room", addTrialRoom(EMPTY_PLAN, "New", null), true],
    ["other teams in a queue", editQueue(EMPTY_PLAN, data, 1, "teams", 999), true],
    ["a room that moves", moveRoom(EMPTY_PLAN, data, 11, 2), true],
  ])("%s", (_name, own, planned) => {
    expect(hasPlan({ ...EMPTY_PLAN, ...own }, data)).toBe(planned);
  });

  it("is over when the changes are undone", () => {
    const moved = moveRoom(EMPTY_PLAN, data, 11, 2);
    expect(hasPlan(moveRoom(moved, data, 11, 1), data)).toBe(false);
  });
});
