import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  createUser,
  createUserWithCapabilities,
  grantAttendeeRole,
  truncateAll,
} from "../helpers.js";
import {
  allowLiveActivities,
  callEntry,
  closeJudgingWindow,
  createScannableActivity,
  logScan,
  openJudgingWindow,
  participantInQueue,
} from "./fixtures.js";

/** #966 */

beforeEach(async () => {
  await truncateAll();
});

afterAll(async () => {
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  const { pool } = await import("../../src/db/pool.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});

async function mine(userId: number, language: "es" | "gl" | "en") {
  await allowLiveActivities();
  const { myLiveActivities } = await import("../../src/modules/live-activities/candidates.js");
  return myLiveActivities(userId, language);
}

type Status = Parameters<
  typeof import("../../src/modules/live-activities/state.js").selectQueueLiveProps
>[0][number];

function status(overrides: Partial<Status>): Status {
  return {
    entryId: 1,
    challengeId: 1,
    challengeTitle: "Challenge",
    repoId: 1,
    repoName: "Repo",
    status: "waiting",
    position: 3,
    etaMinutes: 24,
    queueStep: 24,
    queueTotal: 5,
    calledAhead: null,
    calledAt: null,
    letIn: false,
    room: null,
    rooms: [],
    ...overrides,
  } as Status;
}

describe("selectQueueLiveProps (H38)", () => {
  it("picks the waiting entry with the smallest ETA and counts the other live queues", async () => {
    const { selectQueueLiveProps } = await import("../../src/modules/live-activities/state.js");
    const selected = selectQueueLiveProps(
      [
        status({ entryId: 1, challengeTitle: "Far", position: 6, etaMinutes: 48, queueStep: 48 }),
        status({
          entryId: 2,
          challengeTitle: "Near",
          position: 2,
          etaMinutes: 16,
          queueStep: 16,
          queueTotal: 7,
        }),
        status({ entryId: 3, challengeTitle: "Done", status: "completed", etaMinutes: null }),
        status({ entryId: 4, challengeTitle: "On stage", status: "presenting", etaMinutes: null }),
      ],
      "en",
      new Date("2026-10-11T10:00:00Z"),
    );
    expect(selected?.props).toMatchObject({
      kind: "queue",
      phase: "waiting",
      entryId: 2,
      challengeTitle: "Near",
      position: 2,
      etaMinutes: 16,
      queueTotal: 7,
      calledAhead: null,
      roomName: null,
      roomLocation: null,
      otherQueues: 1,
      url: "hackos://queue",
      updatedAt: "2026-10-11T10:00:00.000Z",
    });
    expect(selected?.props.labels).toMatchObject({
      ahead: "1 team ahead of you",
      place: "2nd",
      moreQueues: "and 1 more queue",
      door: null,
    });
  });

  it("prefers a called entry over any waiting one and shows its room only then", async () => {
    const { selectQueueLiveProps } = await import("../../src/modules/live-activities/state.js");
    const selected = selectQueueLiveProps(
      [
        status({ entryId: 1, position: 1, etaMinutes: 1 }),
        status({
          entryId: 2,
          challengeTitle: "Called",
          status: "called",
          position: null,
          etaMinutes: null,
          calledAt: "2026-10-11T09:59:00Z",
          queueTotal: 9,
          calledAhead: 2,
          room: {
            id: 7,
            name: "Room B",
            name_i18n: { en: "Room B", es: "Sala B", gl: "" },
            location: "Floor 2",
            location_i18n: null,
          },
        }),
      ],
      "es",
      new Date(),
    );
    expect(selected?.props).toMatchObject({
      phase: "called",
      entryId: 2,
      position: null,
      etaMinutes: null,
      roomName: "Sala B",
      roomLocation: "Floor 2",
      calledAt: "2026-10-11T09:59:00.000Z",
      queueTotal: null,
      calledAhead: 2,
      otherQueues: 1,
    });
    expect(selected?.props.labels).toMatchObject({
      goTo: "Id a",
      door: "Esperad en la puerta",
      ahead: null,
      stageCalled: "Llamados",
    });
  });

  it("orders simultaneous calls by instant, as pg returns them (Date), not by weekday name", async () => {
    const { selectQueueLiveProps } = await import("../../src/modules/live-activities/state.js");
    // String(Date) starts with the weekday.
    const selected = selectQueueLiveProps(
      [
        status({
          entryId: 1,
          challengeTitle: "Later call",
          status: "called",
          calledAt: new Date("2026-10-12T10:00:00Z") as unknown as string,
        }),
        status({
          entryId: 2,
          challengeTitle: "Earlier call",
          status: "called",
          calledAt: new Date("2026-10-11T10:00:00Z") as unknown as string,
        }),
      ],
      "en",
      new Date(),
    );
    expect(selected?.props.challengeTitle).toBe("Earlier call");
  });

  it("returns null when nothing is live", async () => {
    const { selectQueueLiveProps } = await import("../../src/modules/live-activities/state.js");
    expect(
      selectQueueLiveProps(
        [status({ status: "completed" }), status({ status: "presenting" })],
        "en",
        new Date(),
      ),
    ).toBeNull();
  });
});

describe("myLiveActivities", () => {
  it("has no queue activity outside the judging window, even with a waiting entry", async () => {
    const myLiveActivities = mine;
    const { userId } = await participantInQueue();

    expect(await myLiveActivities(userId, "en")).toEqual({
      judgingWindowOpen: false,
      queue: null,
      activities: [],
      attendeeActivities: [],
      deadline: null,
      accreditation: null,
      maxConcurrent: 5,
    });
    await closeJudgingWindow();
    expect((await myLiveActivities(userId, "en")).queue).toBeNull();
  });

  it("builds the queue state from myQueueStatus inside the window; room only once called", async () => {
    const myLiveActivities = mine;
    await openJudgingWindow();
    const { userId, entryId, roomId } = await participantInQueue({ position: 3 });

    const waiting = await myLiveActivities(userId, "en");
    expect(waiting.judgingWindowOpen).toBe(true);
    expect(waiting.queue).toMatchObject({
      phase: "waiting",
      entryId,
      challengeTitle: "Robotics",
      position: 3,
      roomName: null,
      roomLocation: null,
      otherQueues: 0,
    });
    expect(waiting.queue?.etaMinutes).toBe(0);
    expect(waiting.queue).not.toHaveProperty("queueStep");
    expect(waiting.queue?.calledAt).toBeNull();
    expect(waiting.queue).toMatchObject({ queueTotal: 3, calledAhead: null });

    await callEntry(entryId, roomId);
    const called = await myLiveActivities(userId, "en");
    expect(called.queue).toMatchObject({
      phase: "called",
      position: null,
      etaMinutes: null,
      roomName: "Room B",
      roomLocation: "Floor 2",
      queueTotal: null,
      calledAhead: 0,
    });
  });

  it("sends a called team in once the judges ask for it, until it is told to wait again (H31)", async () => {
    await openJudgingWindow();
    const { userId, entryId, roomId } = await participantInQueue();
    const judge = await createUser();
    const { notifyEnter, remindWaitingRoom } = await import(
      "../../src/modules/queue/transitions.js"
    );
    const { myQueueStatus } = await import("../../src/modules/queue/reads.js");
    const labels = async () => (await mine(userId, "en")).queue?.labels;

    await callEntry(entryId, roomId);
    expect(await labels()).toMatchObject({ goTo: "Go to", door: "Wait at the door" });

    await notifyEnter(entryId, judge);
    expect(await labels()).toMatchObject({ goTo: "Go into", door: null });
    expect((await mine(userId, "en")).queue?.phase).toBe("called");
    // The queue screen and the card never give a team opposite instructions.
    expect(await myQueueStatus(userId)).toMatchObject([{ status: "called", letIn: true }]);

    await remindWaitingRoom(entryId, judge);
    expect(await labels()).toMatchObject({ goTo: "Go to", door: "Wait at the door" });
    expect(await myQueueStatus(userId)).toMatchObject([{ status: "called", letIn: false }]);
  });

  it("counts every team in the queue, judged ones included, as the progress total", async () => {
    const myLiveActivities = mine;
    const { pool } = await import("../../src/db/pool.js");
    await openJudgingWindow();
    const { userId, entryId, challengeId } = await participantInQueue({ position: 4 });
    expect((await myLiveActivities(userId, "en")).queue).toMatchObject({
      position: 4,
      queueTotal: 4,
    });

    await pool.query(
      `UPDATE queue_entries SET status = 'completed'
        WHERE id IN (SELECT id FROM queue_entries
                      WHERE challenge_id = $1 AND id <> $2 ORDER BY id LIMIT 2)`,
      [challengeId, entryId],
    );
    expect((await myLiveActivities(userId, "en")).queue).toMatchObject({
      position: 2,
      queueTotal: 4,
    });

    // H54
    const { rows } = await pool.query<{ id: number; repo_id: number }>(
      `SELECT id, repo_id FROM queue_entries
        WHERE challenge_id = $1 AND status = 'completed' ORDER BY id`,
      [challengeId],
    );
    await pool.query(`UPDATE queue_entries SET status = 'cancelled' WHERE id = $1`, [rows[0]!.id]);
    await pool.query(`UPDATE repos SET is_test_account = true WHERE id = $1`, [rows[1]!.repo_id]);
    expect((await myLiveActivities(userId, "en")).queue).toMatchObject({ queueTotal: 2 });
  });

  it("counts teams called earlier to the same room and not yet in it", async () => {
    const myLiveActivities = mine;
    const { pool } = await import("../../src/db/pool.js");
    await openJudgingWindow();
    const { userId, entryId, challengeId, roomId } = await participantInQueue({ position: 4 });
    const { rows } = await pool.query<{ id: number; repo_id: number }>(
      `SELECT id, repo_id FROM queue_entries WHERE challenge_id = $1 AND id <> $2 ORDER BY id`,
      [challengeId, entryId],
    );
    const [first, second, third] = rows as [
      { id: number; repo_id: number },
      { id: number; repo_id: number },
      { id: number; repo_id: number },
    ];
    await pool.query(
      `UPDATE queue_entries
          SET status = (CASE WHEN id = $3 THEN 'in_room' ELSE 'called' END)::queue_status,
              assigned_room_id = $1,
              called_at = now() - make_interval(mins => 10 - (id - $2))
        WHERE id = ANY($4::int[])`,
      [roomId, first.id, third.id, [first.id, second.id, third.id]],
    );
    await callEntry(entryId, roomId);
    expect((await myLiveActivities(userId, "en")).queue).toMatchObject({
      phase: "called",
      calledAhead: 2,
    });

    // H54
    await pool.query(`UPDATE repos SET is_test_account = true WHERE id = $1`, [first.repo_id]);
    expect((await myLiveActivities(userId, "en")).queue).toMatchObject({ calledAhead: 1 });

    await pool.query(`UPDATE queue_entries SET status = 'completed' WHERE id = $1`, [third.id]);
    await pool.query(`UPDATE queue_entries SET status = 'in_room' WHERE id = $1`, [second.id]);
    expect((await myLiveActivities(userId, "en")).queue).toMatchObject({ calledAhead: 0 });
  });

  it("counts live activities out of accredited people, split by the fixture marker", async () => {
    const myLiveActivities = mine;
    const { pool } = await import("../../src/db/pool.js");
    const staffId = await createUserWithCapabilities([CAPABILITIES.ACTIVITY_SCAN]);
    const lunch = await createScannableActivity({ name: "Lunch", startsInMinutes: -10 });
    const dinner = await createScannableActivity({ name: "Dinner", startsInMinutes: 10 });
    const workshop = await createScannableActivity({
      name: "Workshop",
      category: "workshop",
      requiresScan: true,
      startsInMinutes: -5,
    });
    const [a, b, c, fixture, fixtureStaff, leaving] = [
      await createUser(),
      await createUser(),
      await createUser(),
      await createUser(),
      await createUserWithCapabilities([CAPABILITIES.ACTIVITY_SCAN]),
      await createUser(),
    ];
    await pool.query(`UPDATE users SET badge_id = 'B-' || id WHERE id = ANY($1::int[])`, [
      [a, b, c, fixture, fixtureStaff, leaving],
    ]);
    await grantAttendeeRole(fixture, "participant");
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = ANY($1::int[])`, [
      [fixture, fixtureStaff],
    ]);
    await pool.query(`UPDATE users SET account_state = 'removal_pending' WHERE id = $1`, [leaving]);
    await logScan(lunch, a);
    await logScan(lunch, a);
    await logScan(workshop, b);

    const result = await myLiveActivities(staffId, "en");
    const byId = new Map(result.activities.map((x) => [x.activityId, x]));
    expect(byId.get(lunch)).toMatchObject({
      scanned: 1,
      accredited: 3,
      labels: { ofPeople: "of 3 people" },
    });
    expect(byId.get(workshop)).toMatchObject({ scanned: 1, accredited: 3 });
    expect(byId.get(dinner)).toMatchObject({
      phase: "upcoming",
      accredited: null,
      labels: { ofPeople: null },
    });

    // H54
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [staffId]);
    const synthetic = await myLiveActivities(staffId, "en");
    expect(synthetic.activities.find((x) => x.activityId === lunch)).toMatchObject({
      scanned: 0,
      accredited: 1,
    });
  });

  it("lists scannable activities in the lead window or in progress, with phase and distinct count", async () => {
    const myLiveActivities = mine;
    const staffId = await createUserWithCapabilities([CAPABILITIES.ACTIVITY_SCAN]);
    const upcoming = await createScannableActivity({
      name: "Dinner",
      nameI18n: { es: "Cena" },
      startsInMinutes: 10,
    });
    const live = await createScannableActivity({
      name: "Workshop",
      category: "workshop",
      requiresScan: true,
      startsInMinutes: -20,
      location: null,
    });
    await createScannableActivity({ name: "Too far", startsInMinutes: 30 });
    await createScannableActivity({ name: "Over", startsInMinutes: -90, durationMinutes: 60 });
    await createScannableActivity({
      name: "Not scannable",
      category: "talk",
      requiresScan: false,
      startsInMinutes: 5,
    });

    const attendee = await createUser();
    const other = await createUser();
    const fixture = await createUser();
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [fixture]);
    await logScan(live, attendee);
    await logScan(live, attendee);
    await logScan(live, other);
    await logScan(live, fixture);

    const result = await myLiveActivities(staffId, "es");
    expect(result.activities.map((a) => a.activityId)).toEqual([live, upcoming]);
    expect(result.activities[0]).toMatchObject({
      phase: "live",
      name: "Workshop",
      category: "workshop",
      location: null,
      scanned: 2,
      scanUrl: `hackos://scan?activity=${live}`,
      url: `hackos://scan?activity=${live}`,
    });
    expect(result.activities[1]).toMatchObject({
      phase: "upcoming",
      name: "Cena",
      location: "Hall A",
      scanned: 0,
      labels: { startsIn: "Empieza en", scanned: "Escaneados", scan: "Escanear" },
    });

    // H54
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [staffId]);
    const synthetic = await myLiveActivities(staffId, "es");
    expect(synthetic.activities[0]?.scanned).toBe(1);
  });
});
