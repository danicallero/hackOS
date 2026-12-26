import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import {
  assignChallengeToRoom,
  createChallenge,
  createRepoWithTeam,
  createRoom,
  enqueueRepo,
  getEntry,
  historyRows,
} from "./fixtures.js";

/** H30: a team rests between two rooms. */

const getApp = useTestApp();

let operatorId: number;

async function sql(text: string, values: unknown[] = []) {
  const { pool } = await import("../../src/db/pool.js");
  return (await pool.query(text, values)).rows;
}

const setRest = (minutes: number) =>
  sql(`UPDATE queue_settings SET handoff_buffer_minutes = $1 WHERE id = 1`, [minutes]);

beforeEach(async () => {
  operatorId = await createUserWithCapabilities([
    CAPABILITIES.QUEUE_OPERATE,
    CAPABILITIES.QUEUE_ADMIN,
    CAPABILITIES.JUDGE_PANEL,
  ]);
  await sql(
    `UPDATE queue_settings
        SET handoff_buffer_minutes = 5, schedule_start_at = now() - interval '1 hour', schedule_end_at = NULL,
            pre_call_notification_eta_minutes = 10
      WHERE id = 1`,
  );
});

async function queue(options: { isPaused?: boolean } = {}) {
  const challengeId = await createChallenge();
  const roomId = await createRoom({ maxInWaitingArea: 1, ...options });
  await assignChallengeToRoom(roomId, challengeId);
  return { challengeId, roomId };
}

const post = async (url: string, payload: object = {}) =>
  (await getApp()).inject({
    method: "POST",
    url,
    headers: { ...asUser(operatorId), "idempotency-key": crypto.randomUUID() },
    payload,
  });

const saveSettings = async (payload: object, userId = operatorId) =>
  (await getApp()).inject({
    method: "PATCH",
    url: "/api/queue/settings",
    headers: asUser(userId),
    payload,
  });

const get = async (url: string, userId = operatorId) =>
  (await (await getApp()).inject({ method: "GET", url, headers: asUser(userId) })).json();

async function pump() {
  const { pumpTick } = await import("../../src/modules/queue/pump.js");
  await pumpTick();
}

const callNext = (roomId: number) => post(`/api/queue/rooms/${roomId}/call-next`);

/** The team's last presentation ended `minutesAgo` in a queue of its own. */
async function presented(repoId: number, minutesAgo = 0): Promise<number> {
  const { challengeId } = await queue({ isPaused: true });
  const entryId = await enqueueRepo(challengeId, repoId, 1);
  await sql(
    `UPDATE queue_entries
        SET status = 'completed', completed_at = now() - make_interval(secs => $2)
      WHERE id = $1`,
    [entryId, minutesAgo * 60],
  );
  return entryId;
}

const statusOf = async (entryId: number) => (await getEntry(entryId)).status;

describe("automatic calls respect the rest (H29, H30)", () => {
  it("passes over a team that just presented in another queue, and calls it once rested", async () => {
    const first = await queue();
    const second = await queue({ isPaused: true });
    const { repoId } = await createRepoWithTeam();
    const { repoId: behind } = await createRepoWithTeam();
    const elsewhere = await enqueueRepo(first.challengeId, repoId, 1);
    const resting = await enqueueRepo(second.challengeId, repoId, 1);
    const rested = await enqueueRepo(second.challengeId, behind, 2);

    expect((await callNext(first.roomId)).json().entry.id).toBe(elsewhere);
    for (const step of ["bring-in", "start", "complete"]) {
      expect((await post(`/api/queue/entries/${elsewhere}/${step}`)).statusCode).toBe(200);
    }
    await sql(`UPDATE room_queue_state SET is_paused = false WHERE room_id = $1`, [second.roomId]);
    await pump();

    expect(await statusOf(rested)).toBe("called");
    expect(await getEntry(resting)).toMatchObject({ status: "waiting", position: 1 });

    await sql(
      `UPDATE queue_entries SET completed_at = now() - interval '5 minutes' WHERE id = $1`,
      [elsewhere],
    );
    await post(`/api/queue/entries/${rested}/bring-in`);
    expect(await statusOf(resting)).toBe("called");
  });

  it("makes another team rest when it shares a member", async () => {
    const { challengeId, roomId } = await queue();
    const shared = await createUser();
    const { repoId: presenter } = await createRepoWithTeam([shared]);
    const { repoId: other } = await createRepoWithTeam([shared, await createUser()]);
    const { repoId: free } = await createRepoWithTeam();
    await presented(presenter);
    const resting = await enqueueRepo(challengeId, other, 1);
    const called = await enqueueRepo(challengeId, free, 2);

    expect((await callNext(roomId)).json().entry.id).toBe(called);
    expect(await statusOf(resting)).toBe("waiting");
  });

  it.each([
    ["the rest is 0 minutes", 0, 0],
    ["the rest just ended", 5, 5],
  ])("calls straight away when %s", async (_case, minutes, minutesAgo) => {
    await setRest(minutes);
    const { challengeId } = await queue();
    const { repoId } = await createRepoWithTeam();
    await presented(repoId, minutesAgo);
    const entryId = await enqueueRepo(challengeId, repoId, 1);

    await pump();

    expect(await statusOf(entryId)).toBe("called");
  });

  it("calls the first team whose rest ends when every team is resting", async () => {
    const { challengeId, roomId } = await queue();
    const { repoId: first } = await createRepoWithTeam();
    const { repoId: second } = await createRepoWithTeam();
    await presented(first, 1);
    const sooner = await presented(second, 4);
    const firstEntry = await enqueueRepo(challengeId, first, 1);
    const secondEntry = await enqueueRepo(challengeId, second, 2);

    await pump();
    expect((await callNext(roomId)).json()).toEqual({ called: false, entry: null });

    await sql(
      `UPDATE queue_entries SET completed_at = now() - interval '5 minutes' WHERE id = $1`,
      [sooner],
    );
    await pump();
    expect(await statusOf(secondEntry)).toBe("called");
    expect(await statusOf(firstEntry)).toBe("waiting");
  });

  it("applies a new number of minutes to the next call", async () => {
    const { challengeId } = await queue();
    const { repoId } = await createRepoWithTeam();
    await presented(repoId, 2);
    const entryId = await enqueueRepo(challengeId, repoId, 1);
    await pump();
    expect(await statusOf(entryId)).toBe("waiting");

    const saved = await saveSettings({ handoffBufferMinutes: 1 });
    expect(saved.statusCode).toBe(200);
    await pump();
    expect(await statusOf(entryId)).toBe("called");
  });

  it("does not make a no-show or a disqualified team rest", async () => {
    const first = await queue();
    const second = await queue({ isPaused: true });
    const { repoId: absent } = await createRepoWithTeam();
    const { repoId: out } = await createRepoWithTeam();
    const absentEntry = await enqueueRepo(first.challengeId, absent, 1);
    const outEntry = await enqueueRepo(first.challengeId, out, 2);
    const absentNext = await enqueueRepo(second.challengeId, absent, 1);
    const outNext = await enqueueRepo(second.challengeId, out, 2);
    await post(`/api/queue/entries/${outEntry}/disqualify`, { reason: "Repeated no-show" });
    await callNext(first.roomId);
    await sql(`UPDATE room_queue_state SET is_paused = true WHERE room_id = $1`, [first.roomId]);
    expect((await post(`/api/queue/entries/${absentEntry}/no-show`)).statusCode).toBe(200);

    await sql(`UPDATE room_queue_state SET is_paused = false WHERE room_id = $1`, [second.roomId]);
    await sql(`UPDATE room_queue_groups SET max_in_waiting_area = 2 WHERE room_id = $1`, [
      second.roomId,
    ]);
    await pump();

    expect(await statusOf(absentNext)).toBe("called");
    expect(await statusOf(outNext)).toBe("called");
  });

  it("leaves a paused room alone when a rest ends", async () => {
    const { challengeId, roomId } = await queue({ isPaused: true });
    const { repoId } = await createRepoWithTeam();
    const last = await presented(repoId);
    const entryId = await enqueueRepo(challengeId, repoId, 1);
    await sql(
      `UPDATE queue_entries SET completed_at = now() - interval '5 minutes' WHERE id = $1`,
      [last],
    );
    await pump();
    expect(await statusOf(entryId)).toBe("waiting");

    await sql(`UPDATE queue_entries SET completed_at = now() WHERE id = $1`, [last]);
    expect((await post(`/api/queue/rooms/${roomId}/resume`)).statusCode).toBe(200);
    expect(await statusOf(entryId)).toBe("waiting");
  });

  it("lets two rooms calling at once take only rested teams", async () => {
    const one = await queue();
    const other = await queue();
    const { repoId: tired } = await createRepoWithTeam();
    const { repoId: a } = await createRepoWithTeam();
    const { repoId: b } = await createRepoWithTeam();
    await presented(tired);
    await enqueueRepo(one.challengeId, tired, 1);
    await enqueueRepo(other.challengeId, tired, 1);
    const inOne = await enqueueRepo(one.challengeId, a, 2);
    const inOther = await enqueueRepo(other.challengeId, b, 2);

    const calls = await Promise.all([callNext(one.roomId), callNext(other.roomId)]);

    expect(calls.map((call) => call.json().entry?.id)).toEqual([inOne, inOther]);
  });

  it("sees a presentation that finishes while the call is choosing", async () => {
    const { challengeId, roomId } = await queue();
    const elsewhere = await queue({ isPaused: true });
    const { repoId } = await createRepoWithTeam();
    const entryId = await enqueueRepo(challengeId, repoId, 1);
    const presenting = await enqueueRepo(elsewhere.challengeId, repoId, 1);
    await sql(
      `UPDATE queue_entries SET status = 'presenting', assigned_room_id = $2 WHERE id = $1`,
      [presenting, elsewhere.roomId],
    );
    const { withTransaction } = await import("../../src/db/pool.js");
    const { findBusyMemberEntry } = await import("../../src/modules/queue/guard.js");

    // Holding the team's H30 locks stops the call after it read its candidates.
    const call = await withTransaction(async (client) => {
      await findBusyMemberEntry(client, repoId);
      const pending = callNext(roomId).then((response) => response);
      await expect
        .poll(
          async () =>
            (await sql(`SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND NOT granted`))
              .length,
        )
        .toBeGreaterThan(0);
      await sql(
        `UPDATE queue_entries SET status = 'completed', completed_at = now() WHERE id = $1`,
        [presenting],
      );
      return { pending };
    });

    expect((await call.pending).json().called).toBe(false);
    expect(await statusOf(entryId)).toBe("waiting");
  });
});

describe("a manual call warns first (H37)", () => {
  const manualCall = (entryId: number, roomId: number, body: object) =>
    post(`/api/queue/entries/${entryId}/manual-call`, { targetStatus: "called", roomId, ...body });

  async function restingTeam() {
    const { challengeId, roomId } = await queue({ isPaused: true });
    const shared = await createUser();
    await sql(`UPDATE users SET name = 'Iria' WHERE id = $1`, [shared]);
    const { repoId: presenter } = await createRepoWithTeam([shared]);
    const { repoId } = await createRepoWithTeam([shared, await createUser()]);
    await presented(presenter, 2);
    return { roomId, entryId: await enqueueRepo(challengeId, repoId, 1) };
  }

  it.each(["called", "in_room"])("to %s, says who rests and for how long", async (targetStatus) => {
    const { entryId, roomId } = await restingTeam();
    const warned = await manualCall(entryId, roomId, { targetStatus, restConfirmed: false });
    expect(warned.statusCode).toBe(409);
    expect(warned.json().error.details).toMatchObject({
      code: "team_resting",
      members: ["Iria"],
      minutesLeft: 3,
    });
    expect(await statusOf(entryId)).toBe("waiting");

    const confirmed = await manualCall(entryId, roomId, { targetStatus, restConfirmed: true });
    expect(confirmed.statusCode).toBe(200);
    expect(await statusOf(entryId)).toBe(targetStatus);
    expect((await historyRows(entryId, "manual_call"))[0].metadata).toMatchObject({
      restMinutesSkipped: 3,
    });
  });

  it("goes through for a client that does not know the warning", async () => {
    const { entryId, roomId } = await restingTeam();
    expect((await manualCall(entryId, roomId, {})).statusCode).toBe(200);
  });

  it("asks nothing for a rested team", async () => {
    const { challengeId, roomId } = await queue({ isPaused: true });
    const { repoId } = await createRepoWithTeam();
    const entryId = await enqueueRepo(challengeId, repoId, 1);
    expect((await manualCall(entryId, roomId, { restConfirmed: false })).statusCode).toBe(200);
  });

  it("brings in a team already called without asking again", async () => {
    const { entryId, roomId } = await restingTeam();
    await manualCall(entryId, roomId, { restConfirmed: true });
    const entered = await manualCall(entryId, roomId, {
      targetStatus: "in_room",
      restConfirmed: false,
    });
    expect(entered.statusCode).toBe(200);
  });
});

describe("what each screen says (H38, H41)", () => {
  it("gives the end of the rest, and no estimate or warning earlier than it", async () => {
    await setRest(30);
    const { challengeId, roomId } = await queue({ isPaused: true });
    const member = await createUser();
    const { repoId } = await createRepoWithTeam([member]);
    const last = await presented(repoId);
    const entryId = await enqueueRepo(challengeId, repoId, 1);
    const [{ ends }] = await sql(
      `SELECT completed_at + interval '30 minutes' AS ends FROM queue_entries WHERE id = $1`,
      [last],
    );
    const restEndsAt = ends.toISOString();
    const [{ queue_group_id: groupId }] = await sql(
      `SELECT queue_group_id FROM queue_group_challenges WHERE challenge_id = $1`,
      [challengeId],
    );

    const desk = await get(`/api/queue/rooms/${roomId}/view`);
    expect(desk.next[0]).toMatchObject({ rest_ends_at: restEndsAt, eta_minutes: 30 });
    const found = await get(`/api/queue/challenges/${challengeId}/search?q=${repoId}`);
    expect(found.find((row: { id: number }) => row.id === entryId).rest_ends_at).toBe(restEndsAt);
    const memberships = await get(`/api/queue/repos/${repoId}/challenges`);
    expect(memberships.map((row: { rest_ends_at: string | null }) => row.rest_ends_at)).toEqual(
      expect.arrayContaining([restEndsAt, null]),
    );
    const queuePage = await get(`/api/queue/groups/${groupId}/queue`);
    expect(queuePage.entries[0].rest_ends_at).toBe(restEndsAt);
    const mine = await get("/api/queue/me", member);
    expect(mine.find((row: { entryId: number }) => row.entryId === entryId)).toMatchObject({
      position: 1,
      etaMinutes: 30,
    });

    // A full door: the team stays waiting whatever its rest, so only the warning is at stake.
    await sql(`UPDATE room_queue_state SET is_paused = false WHERE room_id = $1`, [roomId]);
    await sql(`UPDATE room_queue_groups SET max_in_waiting_area = 0 WHERE room_id = $1`, [roomId]);
    await pump();
    expect((await getEntry(entryId)).precalled_at).toBeNull();
    await setRest(0);
    await pump();
    expect((await getEntry(entryId)).precalled_at).not.toBeNull();
  });
});

describe("the setting (H30, H53)", () => {
  it("takes whole minutes from 0 to 60, and audits the change", async () => {
    for (const handoffBufferMinutes of [0, 60]) {
      const saved = await saveSettings({ handoffBufferMinutes });
      expect(saved.json().handoff_buffer_minutes).toBe(handoffBufferMinutes);
    }
    for (const handoffBufferMinutes of [-1, 61, 2.5, null]) {
      expect((await saveSettings({ handoffBufferMinutes })).statusCode).toBe(400);
    }
    const audits = await sql(
      `SELECT actor_id, before, after FROM audit_log
        WHERE entity_type = 'queue_settings' ORDER BY id`,
    );
    expect(audits).toHaveLength(2);
    expect(audits[1]).toMatchObject({
      actor_id: operatorId,
      before: { handoff_buffer_minutes: 0 },
      after: { handoff_buffer_minutes: 60 },
    });
  });

  it("keeps a larger value stored earlier while another setting is saved", async () => {
    await setRest(90);
    const saved = await saveSettings({ preCallNotificationEtaMinutes: 7 });
    expect(saved.statusCode).toBe(200);
    expect(saved.json().handoff_buffer_minutes).toBe(90);
  });

  it("is refused without queue administration", async () => {
    const plain = await createUserWithCapabilities([CAPABILITIES.QUEUE_OPERATE]);
    expect((await saveSettings({ handoffBufferMinutes: 10 }, plain)).statusCode).toBe(403);
  });
});
