import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { beforeEach, describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { buildDemoContent } from "./content";
import { JudgingDemoEngine, type JudgingDemoEvent } from "./engine";

const t = (key: string) => key;
const MINUTE = 60_000;
let now: number;
let engine: JudgingDemoEngine;

beforeEach(() => {
  now = Date.parse("2030-03-01T10:00:00Z");
  engine = new JudgingDemoEngine(
    buildDemoContent(t),
    { id: 1, name: "Uxía", surname: "Rei" },
    () => now,
  );
});

function conflictOf(work: () => unknown): ApiError {
  try {
    work();
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError);
    return error as ApiError;
  }
  throw new Error("Expected a conflict");
}

const ids = () => {
  const { calledIds, waitingIds, activeId } = engine.getSnapshot();
  return { called: calledIds, waiting: waitingIds, active: activeId };
};

function present(entryId: number): void {
  engine.entryAction(entryId, "bring-in");
  engine.entryAction(entryId, "start");
}

describe("waiting room (H29, H30)", () => {
  it("starts with two teams called and the rest in order", () => {
    expect(ids()).toEqual({ called: [1, 2], waiting: [3, 4, 5, 6, 7], active: null });
    expect(engine.roomView().next.map((entry) => entry.position)).toEqual([3, 4, 5, 6, 7]);
    expect(engine.roomView().called.map((entry) => entry.position)).toEqual([1, 2]);
  });

  it("calls the next team once one goes in", () => {
    engine.entryAction(1, "bring-in");
    expect(ids()).toEqual({ called: [2, 3], waiting: [4, 5, 6, 7], active: 1 });
  });

  it("skips a busy team without losing its place, and calls it when it is free", () => {
    for (const id of [1, 2, 3]) {
      present(id);
      engine.entryAction(id, "complete");
    }
    expect(ids()).toEqual({ called: [4, 6], waiting: [5, 7], active: null });
    expect(engine.roomView().crossRoomSkips).toMatchObject([
      { entryId: 5, position: 3, reason: "busy_member" },
    ]);
    const refused = conflictOf(() =>
      engine.entryAction(5, "manual-call", { targetStatus: "called" }),
    );
    expect(refused.details).toMatchObject({ code: ERROR_REASONS.TEAM_MEMBER_BUSY });

    now += 6 * MINUTE;
    engine.entryAction(4, "bring-in");
    expect(ids().called).toEqual([6, 5]);
  });

  it("lets only one team in the room", () => {
    engine.entryAction(1, "bring-in");
    expect(conflictOf(() => engine.entryAction(2, "bring-in")).status).toBe(409);
    expect(ids().active).toBe(1);
  });

  it("calls by hand beyond the waiting room's capacity", () => {
    engine.entryAction(7, "manual-call", { targetStatus: "called" });
    expect(ids()).toMatchObject({ called: [1, 2, 7], waiting: [3, 4, 5, 6] });
    engine.entryAction(1, "bring-in");
    expect(ids().called).toEqual([2, 7]);
  });

  it("rejects actions that do not fit the team's state", () => {
    for (const action of ["start", "complete", "pause-timer", "send-back", "re-enter"])
      expect(conflictOf(() => engine.entryAction(3, action)).status).toBe(409);
    expect(conflictOf(() => engine.entryAction(99, "start")).status).toBe(404);
  });
});

describe("queue order (H33, H34)", () => {
  it("sends a no-show to the end and calls it after the others", () => {
    engine.entryAction(1, "no-show");
    expect(ids()).toMatchObject({ called: [2, 3], waiting: [4, 5, 6, 7, 1] });
    expect(engine.roomView().next.at(-1)).toMatchObject({ id: 1, call_count: 1, called_at: null });
  });

  it("calls a team with a no-show at the number it shows", () => {
    engine.entryAction(1, "no-show");
    engine.entryAction(1, "move-top");
    expect(ids().waiting[0]).toBe(1);
    now += MINUTE;
    engine.entryAction(2, "bring-in");
    expect(ids().called).toEqual([3, 1]);
  });

  it("skips without a penalty and refills on the next pass", () => {
    engine.entryAction(1, "skip");
    expect(ids().called).toEqual([2]);
    engine.tick();
    expect(ids()).toMatchObject({ called: [2, 3], waiting: [4, 5, 6, 7, 1] });
    expect(engine.roomView().next.at(-1)).toMatchObject({ id: 1, call_count: 0 });
  });

  it("requeues behind the head of the queue or at the end", () => {
    engine.entryAction(1, "requeue", { position: "top" });
    expect(ids()).toMatchObject({ called: [2, 3], waiting: [1, 4, 5, 6, 7] });
    now += MINUTE;
    engine.entryAction(2, "requeue", { position: "bottom" });
    expect(ids()).toMatchObject({ called: [3, 1], waiting: [4, 5, 6, 7, 2] });
  });

  it("moves a waiting team to the place asked for", () => {
    engine.moveTo(7, 4);
    expect(ids().waiting).toEqual([3, 7, 4, 5, 6]);
    engine.moveTo(3, 99);
    expect(ids().waiting).toEqual([7, 4, 5, 6, 3]);
    engine.entryAction(6, "move-top");
    expect(ids().waiting).toEqual([6, 7, 4, 5, 3]);
  });

  it("returns a presenting team to the door with a clean clock", () => {
    present(1);
    const entry = engine.entryAction(1, "send-back");
    expect(entry).toMatchObject({
      status: "called",
      room_entered_at: null,
      presentation_started_at: null,
      presentation_total_seconds: null,
    });
    expect(ids().active).toBeNull();
  });

  it("puts a team sent back from the room last at the door", () => {
    present(1);
    now += MINUTE;
    engine.entryAction(1, "send-back");
    expect(ids().called.at(-1)).toBe(1);
  });

  it("brings a finished team back to the queue", () => {
    engine.entryAction(8, "re-enter", { position: "bottom" });
    expect(ids().waiting.at(-1)).toBe(8);
    expect(engine.roomView().next.at(-1)).toMatchObject({ id: 8, completed_at: null });
  });

  it("keeps an ended presentation at hand and calls the team back with its evaluation", () => {
    present(1);
    engine.saveReview(1, { scores: { innovation: 8 } });
    engine.entryAction(1, "complete");
    expect(engine.roomView().evaluated?.map((e) => [e.id, e.review_status])).toEqual([
      [1, "draft"],
      [8, "submitted"],
    ]);
    engine.entryAction(1, "manual-call", { targetStatus: "called", restConfirmed: true });
    expect(ids().called).toContain(1);
    const called = engine.roomView().called.find((entry) => entry.id === 1);
    expect(called).toMatchObject({ completed_at: null, presentation_started_at: null });
    expect(engine.review(1).scores).toMatchObject({ innovation: 8 });
  });

  it("removes a disqualified team from the queue", () => {
    engine.entryAction(3, "disqualify");
    expect(ids().waiting).toEqual([4, 5, 6, 7]);
    expect(engine.progress().disqualified).toBe(1);
  });
});

describe("room pause (H35)", () => {
  it("returns called teams to the top and calls nobody until resumed", () => {
    now += MINUTE;
    engine.entryAction(1, "bring-in");
    engine.setPaused(true);
    expect(ids()).toEqual({ called: [], waiting: [2, 3, 4, 5, 6, 7], active: 1 });
    engine.entryAction(1, "start");
    engine.entryAction(1, "complete");
    engine.tick();
    expect(ids().called).toEqual([]);
    expect(engine.roomView().next.every((entry) => entry.call_count <= 1)).toBe(true);
    engine.setPaused(false);
    expect(ids().called).toEqual([2, 3]);
  });
});

describe("timers (H37, H39)", () => {
  it("starts with the target, stops counting while paused and adds the pause up", () => {
    engine.entryAction(1, "bring-in");
    const started = engine.entryAction(1, "start");
    expect(started.presentation_total_seconds).toBe(360);
    now += 2 * MINUTE;
    engine.entryAction(1, "pause-timer");
    expect(engine.getSnapshot().timerPaused).toBe(true);
    expect(conflictOf(() => engine.entryAction(1, "pause-timer")).status).toBe(409);
    now += 3 * MINUTE;
    const resumed = engine.entryAction(1, "resume-timer");
    expect(resumed).toMatchObject({
      presentation_paused_at: null,
      presentation_paused_seconds: 180,
    });
    expect(conflictOf(() => engine.entryAction(1, "resume-timer")).status).toBe(409);
  });

  it("shortens presentations when the remaining time is not enough", () => {
    expect(engine.pace()).toMatchObject({ autoAdjusted: false, effectiveMinutesPerTeam: 6 });
    now += 90 * MINUTE;
    const pace = engine.pace();
    expect(pace).toMatchObject({ insufficientTime: true, autoAdjusted: true });
    expect(pace.effectiveMinutesPerTeam).toBeLessThan(6);
    engine.entryAction(1, "bring-in");
    expect(engine.entryAction(1, "start").presentation_total_seconds).toBeLessThan(360);
  });

  it("uses a changed target from the next start", () => {
    engine.setTiming({ targetSeconds: 240, preparationSeconds: 60 });
    expect(engine.timing()).toMatchObject({ targetSeconds: 240, estimated_cycle_minutes: "5" });
    engine.entryAction(1, "bring-in");
    expect(engine.entryAction(1, "start").presentation_total_seconds).toBe(240);
  });
});

describe("evaluation (H36)", () => {
  const complete = { innovation: 8, execution: 6 };

  it("keeps drafts apart from submitted evaluations", () => {
    present(1);
    engine.saveReview(1, { scores: { innovation: 8 }, notes: "Good" });
    expect(engine.review(1)).toMatchObject({ status: "draft", notes: "Good" });
    expect(ids().active).toBe(1);
    const missing = conflictOf(() => engine.saveReview(1, { submit: true }));
    expect(missing.status).toBe(400);
    expect(engine.review(1).status).toBe("draft");
  });

  it("finishes the presentation when the evaluation is submitted", () => {
    present(1);
    now += 4 * MINUTE;
    engine.saveReview(1, { scores: complete, submit: true });
    expect(engine.getSnapshot()).toMatchObject({
      activeId: null,
      completedIds: [1, 8],
      submittedIds: expect.arrayContaining([1]),
      finishedOne: true,
    });
    expect(engine.progress()).toMatchObject({ evaluated: 2 });
    expect(engine.reviewVersions(1)).toHaveLength(1);
  });

  it("records nothing when a save changes nothing", () => {
    present(1);
    engine.saveReview(1, { scores: { innovation: 8 } });
    engine.saveReview(1, { scores: { innovation: 8 } });
    expect(engine.reviewVersions(1)).toHaveLength(1);
  });

  it("rejects an answer outside the scale", () => {
    expect(conflictOf(() => engine.saveReview(1, { scores: { innovation: 99 } })).status).toBe(400);
  });

  it("finds the evaluated team and its evaluation", () => {
    expect(engine.search("codice")).toMatchObject([
      { id: 8, status: "completed", has_review: true, review_status: "submitted" },
    ]);
  });
});

it("tells subscribers what happened, the person's action apart from automatic calls", () => {
  const events: JudgingDemoEvent[] = [];
  const stop = engine.subscribe((event) => events.push(event));
  const before = engine.getSnapshot();
  expect(engine.getSnapshot()).toBe(before);
  engine.entryAction(1, "bring-in");
  expect(events).toEqual([
    { action: "bring-in", entryId: 1 },
    { action: "call", entryId: 3 },
  ]);
  expect(engine.getSnapshot()).not.toBe(before);
  stop();
  engine.entryAction(1, "start");
  expect(events).toHaveLength(2);
});
