import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import {
  assignChallengeToRoom,
  createChallenge,
  createEnterpriseChallenges,
  createRepoWithTeam,
  createRoom,
  enqueueRepo,
  getEntry,
  historyRows,
  mergeChallengesIntoOneGroup,
} from "./fixtures.js";

const getApp = useTestApp();
let app: App;
let pool: typeof import("../../src/db/pool.js")["pool"];
let adminId: number;

beforeEach(async () => {
  app = await getApp();
  ({ pool } = await import("../../src/db/pool.js"));
  await pool.query(
    `UPDATE queue_settings SET schedule_start_at = NULL, schedule_end_at = NULL WHERE id = 1`,
  );
  adminId = await createUserWithCapabilities([
    CAPABILITIES.QUEUE_ADMIN,
    CAPABILITIES.JUDGING_EXPORT,
  ]);
});

const switchAll = (action: "pause" | "resume", userId = adminId, key?: string) =>
  app.inject({
    method: "POST",
    url: `/api/queue/rooms/${action}-all`,
    headers: { ...asUser(userId), ...(key ? { "idempotency-key": key } : {}) },
  });

const paused = async (roomId: number) =>
  (await pool.query(`SELECT is_paused FROM room_queue_state WHERE room_id = $1`, [roomId])).rows[0]
    .is_paused;

const audited = async (action: "pause" | "resume") =>
  (
    await pool.query(
      `SELECT entity_id::int AS id, actor_id FROM audit_log
        WHERE entity_type = 'room' AND action = $1 ORDER BY entity_id::int`,
      [action],
    )
  ).rows;

async function queueTeams<const T extends readonly string[]>(
  challengeId: number,
  names: T,
): Promise<{ -readonly [K in keyof T]: number }> {
  const ids: number[] = [];
  for (const [index, name] of names.entries()) {
    const { repoId } = await createRepoWithTeam(undefined, name);
    ids.push(await enqueueRepo(challengeId, repoId, index + 1));
  }
  return ids as { -readonly [K in keyof T]: number };
}

const place = (entryId: number, roomId: number, status: string, minutesAgo: number) =>
  pool.query(
    `UPDATE queue_entries
        SET status = $3, assigned_room_id = $2, called_at = now() - make_interval(mins => $4)
      WHERE id = $1`,
    [entryId, roomId, status, minutesAgo],
  );

describe("every room at once (H35)", () => {
  it("pauses the running rooms only, with one audit record each", async () => {
    const running = [await createRoom(), await createRoom()];
    const already = await createRoom({ isPaused: true });
    const res = await switchAll("pause");
    expect(res.json()).toEqual({ roomIds: running, isPaused: true });
    expect(await Promise.all([...running, already].map(paused))).toEqual([true, true, true]);
    expect(await audited("pause")).toEqual(running.map((id) => ({ id, actor_id: adminId })));

    expect((await switchAll("pause")).json().roomIds).toEqual([]);
    expect(await audited("pause")).toHaveLength(2);
  });

  it("leaves who is inside and returns the doors of a shared queue by call order", async () => {
    const challengeId = await createChallenge();
    const [first, second] = [await createRoom(), await createRoom()];
    await assignChallengeToRoom(first, challengeId);
    await assignChallengeToRoom(second, challengeId);
    const [inside, waiting, later, sooner] = await queueTeams(challengeId, ["A", "B", "C", "D"]);
    await place(inside, first, "presenting", 20);
    await place(sooner, second, "called", 9);
    await place(later, first, "called", 3);

    expect((await switchAll("pause")).statusCode).toBe(200);
    expect(await getEntry(inside)).toMatchObject({
      status: "presenting",
      assigned_room_id: first,
    });
    const order = await pool.query(
      `SELECT id FROM queue_entries WHERE status = 'waiting' ORDER BY position`,
    );
    expect(order.rows.map((row) => row.id)).toEqual([sooner, later, waiting]);
    const [history] = await historyRows(sooner, "pause_room_requeue");
    expect(history.metadata).toMatchObject({ roomId: second, position: "top" });
  });

  it("resumes the paused rooms and calls their next teams", async () => {
    const challenges = [await createChallenge(), await createChallenge()];
    const teams: number[] = [];
    for (const challengeId of challenges) {
      const roomId = await createRoom({ isPaused: true, maxInWaitingArea: 1 });
      await assignChallengeToRoom(roomId, challengeId);
      teams.push(...(await queueTeams(challengeId, ["One"])));
    }
    const running = await createRoom();
    const { roomIds } = (await switchAll("resume")).json();
    expect(roomIds).toHaveLength(2);
    expect(roomIds).not.toContain(running);
    for (const id of teams) expect((await getEntry(id)).status).toBe("called");
    expect((await audited("resume")).map((row) => row.id)).toEqual(roomIds);
  });

  it("does not touch the rooms of another edition", async () => {
    const other = await createRoom();
    await pool.query(
      `INSERT INTO editions (event_key, name, status) VALUES ('older', 'Older', 'active')`,
    );
    await pool.query(`UPDATE rooms SET event_key = 'older' WHERE id = $1`, [other]);
    const current = await createRoom();
    expect((await switchAll("pause")).json().roomIds).toEqual([current]);
    expect(await paused(other)).toBe(false);
  });

  it("answers a repeated key with the first result and is for queue administrators only", async () => {
    const roomId = await createRoom();
    const key = crypto.randomUUID();
    const first = await switchAll("pause", adminId, key);
    await switchAll("resume");
    const again = await switchAll("pause", adminId, key);
    expect(again.json()).toEqual(first.json());
    expect(await paused(roomId)).toBe(false);

    const operator = await createUserWithCapabilities([
      CAPABILITIES.QUEUE_OPERATE,
      CAPABILITIES.JUDGE_PANEL,
    ]);
    for (const action of ["pause", "resume"] as const)
      expect((await switchAll(action, operator)).statusCode).toBe(403);
    expect(await paused(roomId)).toBe(false);
  });

  it("does not deadlock with rooms paused and resumed one by one", async () => {
    const challengeId = await createChallenge();
    const rooms = [await createRoom(), await createRoom(), await createRoom()];
    for (const roomId of rooms) await assignChallengeToRoom(roomId, challengeId);
    await queueTeams(challengeId, ["A", "B", "C", "D", "E", "F", "G", "H"]);
    const single = (roomId: number, action: string) =>
      app.inject({
        method: "POST",
        url: `/api/queue/rooms/${roomId}/${action}`,
        headers: asUser(adminId),
      });
    const results = await Promise.all([
      switchAll("resume"),
      switchAll("pause"),
      ...rooms.flatMap((roomId) => [single(roomId, "pause"), single(roomId, "resume")]),
      switchAll("resume"),
    ]);
    expect(results.map((res) => res.statusCode)).toEqual(results.map(() => 200));
  });
});

describe("one CSV with every queue (H40, H46)", () => {
  const download = (userId = adminId) =>
    app.inject({
      method: "GET",
      url: "/api/queue/export/queues.csv",
      headers: asUser(userId),
    });
  const lines = async () => (await download()).body.replace("\uFEFF", "").trim().split("\r\n");

  it("lists every queue with rooms, positions and call times in the event's time zone", async () => {
    await pool.query(`INSERT INTO event_config (id, timezone) VALUES (1, 'Pacific/Auckland')`);
    const { challengeIds } = await createEnterpriseChallenges(2);
    const [shared, sharedToo] = challengeIds as [number, number];
    const groupId = await mergeChallengesIntoOneGroup(challengeIds);
    await pool.query(`UPDATE queue_groups SET display_name = 'Shared' WHERE id = $1`, [groupId]);
    const alone = await createChallenge({ title: "Alone" });
    const [north, south, east] = [
      await createRoom({ name: "North" }),
      await createRoom({ name: "South" }),
      await createRoom({ name: "East" }),
    ];
    for (const roomId of [north, south]) await assignChallengeToRoom(roomId, shared);
    await assignChallengeToRoom(east, alone);

    const [judged, called, both] = [
      await createRepoWithTeam(undefined, "Judged"),
      await createRepoWithTeam(undefined, "Called"),
      await createRepoWithTeam(undefined, "Both"),
    ];
    const judgedEntry = await enqueueRepo(shared, judged.repoId, 1);
    await place(judgedEntry, south, "completed", 30);
    await place(await enqueueRepo(shared, called.repoId, 2), north, "called", 1);
    // Entered in both challenges of the shared queue: one place there, and one more in the other.
    await enqueueRepo(shared, both.repoId, 3);
    await enqueueRepo(sharedToo, both.repoId, 4);
    await enqueueRepo(alone, both.repoId, 1);

    const [header, ...rows] = await lines();
    expect(header).toBe("queue,room,position,project_id,project,status,estimated_call");
    const table = rows.map((row) => row.split(","));
    expect(table.map((row) => row.slice(0, 6))).toEqual([
      ["Alone", "East", "1", String(both.repoId), "Both", "waiting"],
      ["Shared", "North", "1", String(called.repoId), "Called", "called"],
      ["Shared", "North / South", "2", String(both.repoId), "Both", "waiting"],
      ["Shared", "South", "", String(judged.repoId), "Judged", "completed"],
    ]);
    expect(table.map((row) => row[6] !== "")).toEqual([true, false, true, false]);

    const { instantToWallClock } = await import("@hackos/shared/event-time");
    const status = await app.inject({
      method: "GET",
      url: `/api/queue/repos/${both.repoId}/challenges`,
      headers: asUser(adminId),
    });
    const eta = status.json().find((row: { title: string }) => row.title === "Alone").eta_minutes;
    const near = [-1, 0, 1].map((drift) =>
      instantToWallClock(
        new Date(Date.now() + (eta + drift) * 60_000).toISOString(),
        "Pacific/Auckland",
      ).replace("T", " "),
    );
    expect(near).toContain(table[0]?.[6]);
  });

  it("never puts a resting team's call before the end of its rest (H30)", async () => {
    const [done, next] = [await createChallenge({ title: "Done" }), await createChallenge()];
    const [doneRoom, nextRoom] = [await createRoom(), await createRoom()];
    await assignChallengeToRoom(doneRoom, done);
    await assignChallengeToRoom(nextRoom, next);
    const { repoId } = await createRepoWithTeam(undefined, "Resting");
    const finished = await enqueueRepo(done, repoId, 1);
    await place(finished, doneRoom, "completed", 10);
    await enqueueRepo(next, repoId, 1);
    // The call would come at once: the free door has a place for the first team.
    await pool.query(`UPDATE room_queue_state SET is_paused = false`);
    await pool.query(`UPDATE queue_settings SET handoff_buffer_minutes = 60 WHERE id = 1`);
    await pool.query(`UPDATE queue_entries SET completed_at = now() WHERE id = $1`, [finished]);

    const waiting = (await lines()).find((line) => line.includes(",waiting,"));
    const call = Date.parse(`${waiting?.split(",").at(-1)?.replace(" ", "T")}Z`);
    expect(call - Date.now()).toBeGreaterThan(58 * 60_000);
  });

  it("neutralises cells a spreadsheet would run", async () => {
    const challengeId = await createChallenge({ title: "=1+1" });
    await queueTeams(challengeId, ['=HYPERLINK("http://example.test"),x']);
    const body = (await download()).body;
    expect(body).toContain("'=1+1");
    expect(body).toContain(`"'=HYPERLINK(""http://example.test""),x"`);
  });

  it("needs the export grant and access to every challenge, and is never cached", async () => {
    expect((await download()).headers["cache-control"]).toBe("private, no-store");
    for (const capabilities of [
      [CAPABILITIES.QUEUE_ADMIN],
      [CAPABILITIES.JUDGING_EXPORT],
      [CAPABILITIES.QUEUE_OPERATE],
    ])
      expect((await download(await createUserWithCapabilities(capabilities))).statusCode).toBe(403);
    const reader = await createUserWithCapabilities([
      CAPABILITIES.JUDGING_EXPORT,
      CAPABILITIES.PROJECTS_READ,
    ]);
    expect((await download(reader)).statusCode).toBe(200);
  });
});
