import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import {
  addChallengeJudge,
  assignChallengeToRoom,
  broadcastCount,
  createChallenge,
  createEnterpriseChallenges,
  createRepoWithTeam,
  createRoom,
  enqueueRepo,
  getEntry,
  mergeChallengesIntoOneGroup,
} from "./fixtures.js";

/** H36, H37, H40 */

const getApp = useTestApp();
let app: App;
let judgeA: number;
let judgeB: number;
let exporterId: number;

beforeEach(async () => {
  app = await getApp();
  judgeA = await createUserWithCapabilities([CAPABILITIES.JUDGE_PANEL]);
  judgeB = await createUserWithCapabilities([CAPABILITIES.JUDGE_PANEL]);
  exporterId = await createUserWithCapabilities([CAPABILITIES.JUDGING_EXPORT]);
});

const CRITERIA = [
  { key: "innovation", label: { es: "Innovación" }, max: 10 },
  { key: "execution", label: { es: "Ejecución" }, max: 10 },
];

async function setupEntry() {
  const challengeId = await createChallenge({ judgingPanelCriteria: CRITERIA });
  const { repoId } = await createRepoWithTeam(
    undefined,
    `Team Rocket ${crypto.randomUUID().slice(0, 4)}`,
  );
  const entryId = await enqueueRepo(challengeId, repoId, 1);
  return { challengeId, repoId, entryId };
}

const save = (entryId: number, judgeId: number, payload: Record<string, unknown>) =>
  app.inject({
    method: "PATCH",
    url: `/api/queue/entries/${entryId}/review`,
    headers: asUser(judgeId),
    payload,
  });

const read = async (entryId: number, judgeId: number) =>
  (
    await app.inject({
      method: "GET",
      url: `/api/queue/entries/${entryId}/review`,
      headers: asUser(judgeId),
    })
  ).json();

/** The trail H53 keeps of every change. */
async function versionsOf(entryId: number) {
  const { pool } = await import("../../src/db/pool.js");
  const { rows } = await pool.query(
    `SELECT author_id, changed_fields, previous, new
       FROM attempt_review_versions WHERE attempt_id = $1 ORDER BY id`,
    [entryId],
  );
  return rows;
}

async function teamResultOf(entryId: number) {
  const { pool } = await import("../../src/db/pool.js");
  const { rows } = await pool.query(
    `SELECT scores, notes, status, total::float AS total FROM attempt_review WHERE attempt_id = $1`,
    [entryId],
  );
  return rows[0];
}

const text = (en: string) => ({ en, es: en, gl: en });
const WEIGHTED = [
  { key: "idea", kind: "scale", label: text("Idea"), min: 0, max: 10, weight: 60 },
  { key: "demo", kind: "integer", label: text("Demo"), min: 0, max: 5, weight: 40 },
  { key: "why", kind: "long_text", label: text("Why") },
];

/** A team in a room whose challenge is scored the given way. */
async function setupRoomEntry(scoring: string, criteria: unknown = WEIGHTED) {
  const { pool } = await import("../../src/db/pool.js");
  const challengeId = await createChallenge({ judgingPanelCriteria: criteria });
  await pool.query(`UPDATE challenges SET scoring = $2 WHERE id = $1`, [challengeId, scoring]);
  const roomId = await createRoom();
  await assignChallengeToRoom(roomId, challengeId);
  const { repoId } = await createRepoWithTeam();
  const entryId = await enqueueRepo(challengeId, repoId, 1);
  await pool.query(
    `UPDATE queue_entries SET status = 'presenting', presentation_started_at = now(),
            assigned_room_id = $2 WHERE id = $1`,
    [entryId, roomId],
  );
  return { challengeId, roomId, repoId, entryId };
}

const takeOver = (roomId: number, judgeId: number) =>
  app.inject({
    method: "POST",
    url: `/api/queue/rooms/${roomId}/scorer`,
    headers: { ...asUser(judgeId), "idempotency-key": crypto.randomUUID() },
  });

describe("one sheet per judge (H36)", () => {
  it("keeps each judge's answers apart and versions every change", async () => {
    const { entryId } = await setupEntry();
    expect((await save(entryId, judgeA, { scores: { innovation: 7 } })).json().status).toBe(
      "draft",
    );
    await save(entryId, judgeA, { scores: { innovation: 9 }, notes: "gran demo" });
    const other = await save(entryId, judgeB, { scores: { innovation: 2 } });
    expect(other.json().scores).toEqual({ innovation: 2 });
    expect(await read(entryId, judgeA)).toMatchObject({
      scoring: "each_judge",
      editable: true,
      scores: { innovation: 9 },
      notes: "gran demo",
    });

    const versions = (await versionsOf(entryId)).filter((change) => change.author_id === judgeA);
    expect(versions).toHaveLength(2);
    expect(versions[1]).toMatchObject({
      author_id: judgeA,
      changed_fields: ["scores.innovation", "notes"],
      previous: { "scores.innovation": 7, notes: null },
      new: { "scores.innovation": 9, notes: "gran demo" },
    });
  });

  it("shows a colleague's answers only once both sheets are complete", async () => {
    const { entryId } = await setupRoomEntry("each_judge");
    await save(entryId, judgeB, { scores: { idea: 5, demo: 5 }, notes: "B" });
    await save(entryId, judgeA, { scores: { idea: 10 } });
    const before = await read(entryId, judgeA);
    expect(before.peers).toMatchObject([{ judge_id: judgeB, complete: true, answers: null }]);

    const after = (await save(entryId, judgeA, { scores: { demo: 3 } })).json();
    expect(after.peers[0].answers).toEqual({
      scores: { idea: 5, demo: 5 },
      notes: "B",
      total: 70,
    });
  });

  it("averages the complete sheets and leaves the unfinished ones out (H44)", async () => {
    const { entryId } = await setupRoomEntry("each_judge");
    const mine = await save(entryId, judgeA, { scores: { idea: 8, demo: 3, why: "solid" } });
    expect(mine.json()).toMatchObject({ status: "submitted", total: 72 });
    await save(entryId, judgeB, { scores: { idea: 1 } });
    expect(await teamResultOf(entryId)).toMatchObject({ status: "submitted", total: 72 });

    await save(entryId, judgeB, { scores: { demo: 5, why: "late" } });
    expect(await teamResultOf(entryId)).toEqual({
      status: "submitted",
      total: 59,
      scores: { idea: 4.5, demo: 4, why: "solid\n\nlate" },
      notes: null,
    });
  });

  it("a cleared answer opens the sheet again", async () => {
    const { entryId } = await setupRoomEntry("each_judge");
    await save(entryId, judgeA, { scores: { idea: 8, demo: 3 } });
    const cleared = await save(entryId, judgeA, { scores: { demo: null } });
    expect(cleared.json()).toMatchObject({ status: "draft", total: null });
    expect(await teamResultOf(entryId)).toMatchObject({ status: "draft", total: null });
  });

  it("completing the sheet does not end the presentation, and ending it leaves the sheet open", async () => {
    const { entryId } = await setupRoomEntry("each_judge");
    await save(entryId, judgeA, { scores: { idea: 8, demo: 3 } });
    expect((await getEntry(entryId)).status).toBe("presenting");
    const { completePresentation } = await import("../../src/modules/queue/transitions.js");
    await completePresentation(entryId, judgeA);
    expect((await save(entryId, judgeA, { scores: { idea: 9 } })).json().scores.idea).toBe(9);
  });

  it("a challenge without criteria takes notes, which complete the sheet (H44)", async () => {
    const { entryId } = await setupRoomEntry("each_judge", null);
    expect((await save(entryId, judgeA, { notes: "  " })).json().status).toBe("draft");
    expect((await save(entryId, judgeA, { notes: "Clear pitch" })).json().status).toBe("submitted");
  });

  it("refuses a sheet when only the queue is used (H44)", async () => {
    const { entryId } = await setupRoomEntry("none", null);
    expect((await read(entryId, judgeA)).scoring).toBe("none");
    const refused = await save(entryId, judgeA, { notes: "x" });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.details.code).toBe("judged_without_form");
  });

  it("tells the desk only when a sheet is completed or opened again", async () => {
    const { entryId } = await setupRoomEntry("each_judge");
    const before = await broadcastCount("queue");
    await save(entryId, judgeA, { scores: { idea: 8 } });
    expect(await broadcastCount("queue")).toBe(before);
    await save(entryId, judgeA, { scores: { demo: 3 } });
    expect(await broadcastCount("queue")).toBe(before + 1);
  });

  it("rejects score keys outside challenges.judging_panel_criteria", async () => {
    const { entryId } = await setupEntry();
    const res = await app.inject({
      method: "PATCH",
      url: `/api/queue/entries/${entryId}/review`,
      headers: asUser(judgeA),
      payload: { scores: { vibes: 10 } },
    });
    expect(res.statusCode).toBe(400);
  });

  it("a no-op save writes no version row", async () => {
    const { entryId } = await setupEntry();
    await app.inject({
      method: "PATCH",
      url: `/api/queue/entries/${entryId}/review`,
      headers: asUser(judgeA),
      payload: { scores: { innovation: 7 } },
    });
    await app.inject({
      method: "PATCH",
      url: `/api/queue/entries/${entryId}/review`,
      headers: asUser(judgeA),
      payload: { scores: { innovation: 7 } },
    });
    expect(await versionsOf(entryId)).toHaveLength(1);
  });

  it("only one attempt_review can ever exist per queue entry (1:1, invariant 3)", async () => {
    const { entryId } = await setupEntry();
    await Promise.all([
      app.inject({
        method: "PATCH",
        url: `/api/queue/entries/${entryId}/review`,
        headers: asUser(judgeA),
        payload: { scores: { innovation: 5 } },
      }),
      app.inject({
        method: "PATCH",
        url: `/api/queue/entries/${entryId}/review`,
        headers: asUser(judgeB),
        payload: { scores: { execution: 5 } },
      }),
    ]);
    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(
      `SELECT count(*)::int AS n FROM attempt_review WHERE attempt_id = $1`,
      [entryId],
    );
    expect(rows[0].n).toBe(1);
  });

  it("requires JUDGE_PANEL", async () => {
    const { entryId } = await setupEntry();
    const res = await app.inject({
      method: "PATCH",
      url: `/api/queue/entries/${entryId}/review`,
      headers: asUser(exporterId),
      payload: { notes: "intruso" },
    });
    expect(res.statusCode).toBe(403);
  });

  it("lets roster judges use their scoped judging surfaces without capability groups", async () => {
    const assignedJudge = await createUser();
    const challengeId = await createChallenge({ judgingPanelCriteria: CRITERIA });
    const otherChallengeId = await createChallenge({ judgingPanelCriteria: CRITERIA });
    const roomId = await createRoom();
    await assignChallengeToRoom(roomId, challengeId);

    await addChallengeJudge(challengeId, assignedJudge);

    const { repoId } = await createRepoWithTeam(
      undefined,
      `Scoped ${crypto.randomUUID().slice(0, 4)}`,
    );
    const entryId = await enqueueRepo(challengeId, repoId, 1);
    const otherEntryId = await enqueueRepo(otherChallengeId, repoId, 1);

    const me = await app.inject({
      method: "GET",
      url: "/api/me",
      headers: asUser(assignedJudge),
    });
    // H8: no rule gives members a role here, so isSponsorRep is the fact to check.
    expect(me.json().isSponsorRep).toBe(true);
    expect(me.json().visibleRoleName).toBeNull();
    expect(me.json().capabilities).toEqual([]);

    const rooms = await app.inject({
      method: "GET",
      url: "/api/queue/rooms",
      headers: asUser(assignedJudge),
    });
    expect(rooms.statusCode).toBe(200);
    expect(rooms.json().map((r: { id: number }) => r.id)).toEqual([roomId]);

    const view = await app.inject({
      method: "GET",
      url: `/api/queue/rooms/${roomId}/view`,
      headers: asUser(assignedJudge),
    });
    expect(view.statusCode).toBe(200);
    expect(view.json().challenge.id).toBe(challengeId);

    const challenges = await app.inject({
      method: "GET",
      url: "/api/challenges",
      headers: asUser(assignedJudge),
    });
    expect(challenges.statusCode).toBe(200);
    expect(challenges.json().challenges.map((c: { id: number }) => c.id)).toEqual([challengeId]);

    const projects = await app.inject({
      method: "GET",
      url: "/api/repos",
      headers: asUser(assignedJudge),
    });
    expect(projects.statusCode).toBe(200);
    expect(projects.json().repos.map((r: { id: number }) => r.id)).toEqual([repoId]);

    const repoChallenges = await app.inject({
      method: "GET",
      url: `/api/queue/repos/${repoId}/challenges`,
      headers: asUser(assignedJudge),
    });
    expect(repoChallenges.statusCode).toBe(200);
    expect(
      repoChallenges
        .json()
        .map((c: { id: number }) => c.id)
        .sort(),
    ).toEqual([challengeId, otherChallengeId].sort());

    const review = await app.inject({
      method: "PATCH",
      url: `/api/queue/entries/${entryId}/review`,
      headers: asUser(assignedJudge),
      payload: { scores: { innovation: 7 } },
    });
    expect(review.statusCode).toBe(200);

    const outside = await app.inject({
      method: "PATCH",
      url: `/api/queue/entries/${otherEntryId}/review`,
      headers: asUser(assignedJudge),
      payload: { scores: { innovation: 7 } },
    });
    expect(outside.statusCode).toBe(403);
  });
});

describe("private notes (H36)", () => {
  const SECRET = "ask about the API";

  it("removing the judge's account clears them and keeps the scores (H54)", async () => {
    const { entryId } = await setupRoomEntry("each_judge");
    await save(entryId, judgeA, { privateNotes: SECRET, scores: { idea: 8, demo: 3 } });
    const { pool } = await import("../../src/db/pool.js");
    const { runAccountRemoval } = await import("../../src/modules/account-removal/orchestrator.js");
    const removed = await runAccountRemoval({
      targetId: judgeA,
      actorId: null,
      source: "system",
      requestedAction: "delete",
      scheduleRetry: false,
    });
    expect(removed.status).toBe("completed");
    const { rows } = await pool.query(
      `SELECT judge_id, private_notes, scores FROM judging_sheets WHERE attempt_id = $1`,
      [entryId],
    );
    expect(rows).toEqual([{ judge_id: null, private_notes: null, scores: { idea: 8, demo: 3 } }]);
  });

  it("only their judge reads them, and they are not an evaluation", async () => {
    const { entryId } = await setupRoomEntry("each_judge");
    const noted = await save(entryId, judgeA, { privateNotes: SECRET });
    expect(noted.json()).toMatchObject({ private_notes: SECRET, status: "draft", notes: null });
    expect((await read(entryId, judgeB)).peers).toEqual([]);

    for (const judge of [judgeA, judgeB])
      await save(entryId, judge, { scores: { idea: 8, demo: 3 } });
    expect((await read(entryId, judgeA)).private_notes).toBe(SECRET);
    const seen = [
      await read(entryId, judgeB),
      await versionsOf(entryId),
      await teamResultOf(entryId),
    ];
    expect(JSON.stringify(seen)).not.toContain(SECRET);
  });
});

describe("one scorer per room (H36)", () => {
  it("the first to write scores, the others watch and keep private notes", async () => {
    const { entryId } = await setupRoomEntry("room_scorer");
    await save(entryId, judgeA, { scores: { idea: 8, demo: 3 } });

    const watching = await read(entryId, judgeB);
    expect(watching).toMatchObject({
      scoring: "room_scorer",
      editable: false,
      scorer: { id: judgeA },
      scores: { idea: 8, demo: 3 },
      total: 72,
    });
    const refused = await save(entryId, judgeB, { scores: { idea: 1 } });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.details.code).toBe("not_the_scorer");

    const noted = await save(entryId, judgeB, { privateNotes: "ask about the API" });
    expect(noted.json().private_notes).toBe("ask about the API");
    expect(JSON.stringify(await read(entryId, judgeA))).not.toContain("ask about");
    expect(JSON.stringify(await versionsOf(entryId))).not.toContain("ask about");
    expect(await teamResultOf(entryId)).toMatchObject({ total: 72, notes: null });
  });

  it("any judge of the room takes over at once, audited, and the desk is told", async () => {
    const { entryId, roomId } = await setupRoomEntry("room_scorer");
    await save(entryId, judgeA, { scores: { idea: 8 } });
    const before = await broadcastCount("queue");
    expect((await takeOver(roomId, judgeB)).json()).toEqual({ roomId, scorerId: judgeB });
    expect(await broadcastCount("queue")).toBe(before + 1);
    expect((await save(entryId, judgeA, { scores: { idea: 1 } })).statusCode).toBe(409);
    expect((await save(entryId, judgeB, { scores: { demo: 5 } })).json().scores).toEqual({
      idea: 8,
      demo: 5,
    });
    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(
      `SELECT before, after FROM audit_log WHERE action = 'take_scoring' AND actor_id = $1`,
      [judgeB],
    );
    expect(rows).toEqual([{ before: { scorerId: judgeA }, after: { scorerId: judgeB } }]);
  });

  it("two judges writing first at once leave exactly one scorer", async () => {
    const { entryId } = await setupRoomEntry("room_scorer");
    const saves = await Promise.all([
      save(entryId, judgeA, { scores: { idea: 8 } }),
      save(entryId, judgeB, { scores: { idea: 2 } }),
    ]);
    expect(saves.map((res) => res.statusCode).sort()).toEqual([200, 409]);
  });

  it("refuses to take over from someone who does not judge there", async () => {
    const { roomId } = await setupRoomEntry("room_scorer");
    expect((await takeOver(roomId, exporterId)).statusCode).toBe(403);
  });

  it("another way of scoring only applies to teams nobody has scored (H44)", async () => {
    const { challengeId, entryId, roomId } = await setupRoomEntry("room_scorer");
    await save(entryId, judgeA, { scores: { idea: 8 } });
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(`UPDATE challenges SET scoring = 'each_judge' WHERE id = $1`, [challengeId]);
    const { repoId } = await createRepoWithTeam();
    const next = await enqueueRepo(challengeId, repoId, 2);
    await pool.query(`UPDATE queue_entries SET assigned_room_id = $2 WHERE id = $1`, [
      next,
      roomId,
    ]);
    expect((await read(entryId, judgeB)).scoring).toBe("room_scorer");
    expect((await read(next, judgeB)).scoring).toBe("each_judge");
  });

  it("an evaluation from the previous release becomes the shared sheet, with nothing lost", async () => {
    const { entryId } = await setupRoomEntry("each_judge");
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(
      `INSERT INTO attempt_review (attempt_id, scores, notes, status)
       VALUES ($1, '{"idea": 8, "demo": 3}', 'old', 'submitted')`,
      [entryId],
    );
    expect(await read(entryId, judgeA)).toMatchObject({
      scoring: "room_scorer",
      scores: { idea: 8, demo: 3 },
      notes: "old",
      status: "submitted",
    });
    await save(entryId, judgeA, { scores: { demo: 5 } });
    expect(await teamResultOf(entryId)).toMatchObject({
      scores: { idea: 8, demo: 5 },
      notes: "old",
      total: 88,
    });
  });
});

describe("weights during judging (H44)", () => {
  const edit = async (challengeId: number, criteria: unknown) => {
    const { updateChallenge } = await import("../../src/modules/challenges/service.js");
    const editor = await createUser();
    return updateChallenge(
      challengeId,
      editor,
      { judgingPanelCriteria: criteria } as never,
      "admin",
    );
  };

  it("recalculates every team when a weight changes", async () => {
    const { challengeId, entryId } = await setupRoomEntry("each_judge");
    await save(entryId, judgeA, { scores: { idea: 8, demo: 3 } });
    await edit(challengeId, [
      { ...WEIGHTED[0], weight: 40 },
      { ...WEIGHTED[1], weight: 60 },
      WEIGHTED[2],
    ]);
    expect(await teamResultOf(entryId)).toMatchObject({ status: "submitted", total: 68 });
  });

  it("still refuses any other change of the form", async () => {
    const { challengeId, entryId } = await setupRoomEntry("each_judge");
    await save(entryId, judgeA, { scores: { idea: 8, demo: 3 } });
    await expect(edit(challengeId, WEIGHTED.slice(0, 2))).rejects.toThrow(/locked/);
  });
});

describe("judging sessions (H36 presence)", () => {
  it("join is idempotent while open; leave closes it", async () => {
    const { entryId } = await setupEntry();
    const join = () =>
      app.inject({
        method: "POST",
        url: `/api/queue/entries/${entryId}/session`,
        headers: asUser(judgeA),
        payload: {},
      });
    await join();
    await join(); // Reconnect.

    const sessions = await app.inject({
      method: "GET",
      url: `/api/queue/entries/${entryId}/sessions`,
      headers: asUser(judgeB),
    });
    expect(sessions.json()).toHaveLength(1);
    expect(sessions.json()[0].photoUrl).toBeNull();

    const { pool } = await import("../../src/db/pool.js");
    await pool.query(
      `UPDATE users SET photo_key = 'profiles/' || id || '/photo/' || repeat('a', 32) || '.jpg',
              photo_updated_at = now() WHERE id = $1`,
      [judgeA],
    );
    const photoSeenBy = async (reader: number) => {
      const res = await app.inject({
        method: "GET",
        url: `/api/queue/entries/${entryId}/sessions`,
        headers: asUser(reader),
      });
      return res.json()[0].photoUrl;
    };
    expect(await photoSeenBy(judgeA)).toContain(`/api/users/${judgeA}/photo`);
    // A photo link would reveal a private photo to a judge who may not read it (#934).
    expect(await photoSeenBy(judgeB)).toBeNull();

    await app.inject({
      method: "DELETE",
      url: `/api/queue/entries/${entryId}/session`,
      headers: asUser(judgeA),
    });
    const after = await app.inject({
      method: "GET",
      url: `/api/queue/entries/${entryId}/sessions`,
      headers: asUser(judgeB),
    });
    expect(after.json()).toHaveLength(0);
  });
});

describe("manual search (H37)", () => {
  it("finds by repo name and reports whether an evaluation already exists", async () => {
    const challengeId = await createChallenge({ judgingPanelCriteria: CRITERIA });
    const { repoId: r1 } = await createRepoWithTeam(undefined, "Cacharro Volador");
    const { repoId: r2 } = await createRepoWithTeam(undefined, "Otro Proyecto");
    const e1 = await enqueueRepo(challengeId, r1, 1);
    await enqueueRepo(challengeId, r2, 2);

    await app.inject({
      method: "PATCH",
      url: `/api/queue/entries/${e1}/review`,
      headers: asUser(judgeA),
      payload: { scores: { innovation: 8, execution: 8 } },
    });

    const res = await app.inject({
      method: "GET",
      url: `/api/queue/challenges/${challengeId}/search?q=cacharro`,
      headers: asUser(judgeA),
    });
    expect(res.statusCode).toBe(200);
    const hits = res.json();
    expect(hits).toHaveLength(1);
    expect(hits[0].id).toBe(e1);
    expect(hits[0].has_review).toBe(true); // H37
    expect(hits[0].review_status).toBe("submitted");

    const byId = await app.inject({
      method: "GET",
      url: `/api/queue/challenges/${challengeId}/search?q=${r2}`,
      headers: asUser(judgeA),
    });
    expect(byId.json().some((h: { repo_id: number }) => h.repo_id === r2)).toBe(true);
  });

  it("matches team names regardless of accents (H37)", async () => {
    const challengeId = await createChallenge({ judgingPanelCriteria: CRITERIA });
    const { repoId } = await createRepoWithTeam(undefined, "Cafe Ñandú");
    await enqueueRepo(challengeId, repoId, 1);

    const res = await app.inject({
      method: "GET",
      url: `/api/queue/challenges/${challengeId}/search?q=cafe nandu`,
      headers: asUser(judgeA),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().some((h: { repo_id: number }) => h.repo_id === repoId)).toBe(true);
  });

  it("finds a team enqueued under a sibling challenge in a merged queue group (H46)", async () => {
    const { challengeIds } = await createEnterpriseChallenges(2, [CRITERIA, CRITERIA]);
    const firstChallenge = challengeIds[0]!;
    const secondChallenge = challengeIds[1]!;
    await mergeChallengesIntoOneGroup(challengeIds);
    const { repoId } = await createRepoWithTeam(undefined, "BlackVault");
    await enqueueRepo(secondChallenge, repoId, 1);

    const res = await app.inject({
      method: "GET",
      url: `/api/queue/challenges/${firstChallenge}/search?q=BlackVau`,
      headers: asUser(judgeA),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().some((h: { repo_id: number }) => h.repo_id === repoId)).toBe(true);
  });

  it("projects the other room blocking a team before a judge attempts the call", async () => {
    const operatorId = await createUserWithCapabilities([CAPABILITIES.QUEUE_OPERATE]);
    const firstChallenge = await createChallenge({ judgingPanelCriteria: CRITERIA });
    const secondChallenge = await createChallenge({ judgingPanelCriteria: CRITERIA });
    const roomId = await createRoom({ name: "Sala Norte" });
    await assignChallengeToRoom(roomId, firstChallenge);
    const sharedMember = await createUser();
    const { repoId: activeRepo } = await createRepoWithTeam([sharedMember], "Equipo Activo");
    const { repoId: waitingRepo } = await createRepoWithTeam([sharedMember], "Equipo Pendiente");
    await enqueueRepo(firstChallenge, activeRepo, 1);
    await enqueueRepo(secondChallenge, waitingRepo, 1);
    await app.inject({
      method: "POST",
      url: `/api/queue/rooms/${roomId}/call-next`,
      headers: asUser(operatorId),
      payload: {},
    });

    const response = await app.inject({
      method: "GET",
      url: `/api/queue/challenges/${secondChallenge}/search?q=pendiente`,
      headers: asUser(judgeA),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()[0]).toMatchObject({
      blocked_by_room_id: roomId,
      blocked_by_room_name: "Sala Norte",
      blocked_by_team_name: "Equipo Activo",
      blocked_by_status: "called",
    });
  });

  it("lets a sponsor rep judge their own challenge without capabilities, but not others' (H46)", async () => {
    const { pool } = await import("../../src/db/pool.js");
    const owner = await createUser();
    const enterprise = await pool.query(`INSERT INTO enterprises (name) VALUES ($1) RETURNING id`, [
      `Ent ${crypto.randomUUID()}`,
    ]);
    await pool.query(`INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)`, [
      enterprise.rows[0].id,
      owner,
    ]);
    const challenge = await pool.query(
      `INSERT INTO challenges (enterprise_id, title, judging_panel_criteria) VALUES ($1, $2, $3) RETURNING id`,
      [enterprise.rows[0].id, "Sponsor Challenge", JSON.stringify(CRITERIA)],
    );
    const challengeId = challenge.rows[0].id;

    const rep = await createUser();
    await pool.query(`INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)`, [
      enterprise.rows[0].id,
      rep,
    ]);

    const res = await app.inject({
      method: "GET",
      url: `/api/queue/challenges/${challengeId}/search?q=x`,
      headers: asUser(rep),
    });
    expect(res.statusCode).toBe(200);

    const me = await app.inject({ method: "GET", url: "/api/me", headers: asUser(rep) });
    expect(me.json().isSponsorRep).toBe(true);

    const { repoId } = await createRepoWithTeam(
      undefined,
      `Sponsor judge ${crypto.randomUUID().slice(0, 4)}`,
    );
    const entryId = await enqueueRepo(challengeId, repoId, 1);
    const review = await app.inject({
      method: "PATCH",
      url: `/api/queue/entries/${entryId}/review`,
      headers: asUser(rep),
      payload: { scores: { innovation: 7 } },
    });
    expect(review.statusCode).toBe(200);

    const otherChallengeId = await createChallenge({ judgingPanelCriteria: CRITERIA });
    const forbidden = await app.inject({
      method: "GET",
      url: `/api/queue/challenges/${otherChallengeId}/search?q=x`,
      headers: asUser(rep),
    });
    expect(forbidden.statusCode).toBe(403);
  });

  it("keeps synthetic search and CSV reads inside the synthetic queue scope", async () => {
    const { pool } = await import("../../src/db/pool.js");
    const syntheticOperator = await createUserWithCapabilities([
      CAPABILITIES.JUDGE_PANEL,
      CAPABILITIES.JUDGING_EXPORT,
      CAPABILITIES.QUEUE_ADMIN,
    ]);
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [syntheticOperator]);
    const challengeId = await createChallenge({
      title: "Synthetic judging challenge",
      judgingPanelCriteria: CRITERIA,
    });
    await pool.query(`UPDATE challenges SET is_test_account = true WHERE id = $1`, [challengeId]);
    await pool.query(
      `UPDATE users u
          SET is_test_account = true
         FROM sponsors s
        WHERE s.user_id = u.id
          AND s.enterprise_id = (SELECT enterprise_id FROM challenges WHERE id = $1)`,
      [challengeId],
    );
    const { repoId, memberIds } = await createRepoWithTeam(undefined, "Synthetic search team");
    await pool.query(`UPDATE repos SET is_test_account = true WHERE id = $1`, [repoId]);
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = ANY($1::int[])`, [
      memberIds,
    ]);
    await enqueueRepo(challengeId, repoId, 1);

    const search = await app.inject({
      method: "GET",
      url: `/api/queue/challenges/${challengeId}/search?q=Synthetic`,
      headers: asUser(syntheticOperator),
    });
    expect(search.statusCode).toBe(200);
    expect(search.json()).toMatchObject([{ repo_id: repoId, repo_name: "Synthetic search team" }]);

    const queueCsv = await app.inject({
      method: "GET",
      url: `/api/queue/challenges/${challengeId}/export/queue.csv`,
      headers: asUser(syntheticOperator),
    });
    expect(queueCsv.statusCode).toBe(200);
    expect(queueCsv.body).toContain("Synthetic search team");

    const evaluationsCsv = await app.inject({
      method: "GET",
      url: `/api/queue/challenges/${challengeId}/export/evaluations.csv`,
      headers: asUser(syntheticOperator),
    });
    expect(evaluationsCsv.statusCode).toBe(200);
    expect(evaluationsCsv.body).toContain("repo_name,status,Innovación,Ejecución,notes");
  });
});

describe("CSV export (H40)", () => {
  it("exports the queue as text/csv, guarded by JUDGING_EXPORT", async () => {
    const challengeId = await createChallenge({ judgingPanelCriteria: CRITERIA });
    const { repoId } = await createRepoWithTeam(undefined, 'Comma, "Quote" Team');
    await enqueueRepo(challengeId, repoId, 1);

    const forbidden = await app.inject({
      method: "GET",
      url: `/api/queue/challenges/${challengeId}/export/queue.csv`,
      headers: asUser(judgeA),
    });
    expect(forbidden.statusCode).toBe(403);

    const globalExporter = await createUserWithCapabilities([
      CAPABILITIES.JUDGING_EXPORT,
      CAPABILITIES.QUEUE_ADMIN,
    ]);
    const res = await app.inject({
      method: "GET",
      url: `/api/queue/challenges/${challengeId}/export/queue.csv`,
      headers: asUser(globalExporter),
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("text/csv");
    expect(res.body).toContain("repo_name,status");
    expect(res.body).toContain('"Comma, ""Quote"" Team"');
  });

  it("blocks an exporter from extracting another challenge's CSV", async () => {
    const allowedChallengeId = await createChallenge({ judgingPanelCriteria: CRITERIA });
    const forbiddenChallengeId = await createChallenge({ judgingPanelCriteria: CRITERIA });
    const allowedRepo = await createRepoWithTeam(undefined, "Allowed Team");
    const forbiddenRepo = await createRepoWithTeam(undefined, "Forbidden Team");
    await enqueueRepo(allowedChallengeId, allowedRepo.repoId, 1);
    await enqueueRepo(forbiddenChallengeId, forbiddenRepo.repoId, 1);

    const scopedExporter = await createUserWithCapabilities([CAPABILITIES.JUDGING_EXPORT]);
    const roomId = await createRoom();
    await assignChallengeToRoom(roomId, allowedChallengeId);
    await addChallengeJudge(allowedChallengeId, scopedExporter);

    const allowed = await app.inject({
      method: "GET",
      url: `/api/queue/challenges/${allowedChallengeId}/export/queue.csv`,
      headers: asUser(scopedExporter),
    });
    expect(allowed.statusCode).toBe(200);
    expect(allowed.body).toContain("Allowed Team");

    const blocked = await app.inject({
      method: "GET",
      url: `/api/queue/challenges/${forbiddenChallengeId}/export/queue.csv`,
      headers: asUser(scopedExporter),
    });
    expect(blocked.statusCode).toBe(403);
    expect(blocked.body).not.toContain("Forbidden Team");
  });

  it("exports evaluations with one column per criterion", async () => {
    const challengeId = await createChallenge({ judgingPanelCriteria: CRITERIA });
    const { repoId } = await createRepoWithTeam(undefined, "Evaluated Team");
    const entryId = await enqueueRepo(challengeId, repoId, 1);
    const { repoId: r2 } = await createRepoWithTeam(undefined, "Pending Team");
    await enqueueRepo(challengeId, r2, 2);

    await app.inject({
      method: "PUT",
      url: `/api/queue/entries/${entryId}/review/leases`,
      headers: asUser(judgeA),
      payload: { field: "notes" },
    });

    await app.inject({
      method: "PATCH",
      url: `/api/queue/entries/${entryId}/review`,
      headers: asUser(judgeA),
      payload: { scores: { innovation: 9, execution: 7 }, notes: "solid" },
    });

    const globalExporter = await createUserWithCapabilities([
      CAPABILITIES.JUDGING_EXPORT,
      CAPABILITIES.QUEUE_ADMIN,
    ]);
    const res = await app.inject({
      method: "GET",
      url: `/api/queue/challenges/${challengeId}/export/evaluations.csv`,
      headers: asUser(globalExporter),
    });
    expect(res.statusCode).toBe(200);
    const [header, row1, row2] = res.body
      .replace(/^\uFEFF/, "")
      .trim()
      .split("\r\n");
    expect(header).toBe("repo_name,status,Innovación,Ejecución,notes");
    expect(row1).toBe("Evaluated Team,submitted,9,7,solid");
    expect(row2).toBe("Pending Team,not_evaluated,,,");
  });
});
