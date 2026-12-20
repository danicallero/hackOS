import "../queue/env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import {
  assignRole,
  asUser,
  createRole,
  createUser,
  createUserWithCapabilities,
  useTestApp,
} from "../helpers.js";

// H46, H55: the projects table carries the same review scope as the reviews API.
const getApp = useTestApp();

const SCALE = [
  { key: "score", kind: "scale", label: { en: "Score", es: "Nota", gl: "Nota" }, min: 0, max: 10 },
];

async function ownedChallenge(ownerUserId: number, title: string): Promise<number> {
  const enterprise = await pool.query(`INSERT INTO enterprises (name) VALUES ($1) RETURNING id`, [
    `ent-${crypto.randomUUID()}`,
  ]);
  const sponsor = await pool.query(
    `INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2) RETURNING id`,
    [enterprise.rows[0].id, ownerUserId],
  );
  const challenge = await pool.query(
    `INSERT INTO challenges (author, title, judging_panel_criteria) VALUES ($1, $2, $3::jsonb) RETURNING id`,
    [sponsor.rows[0].id, title, JSON.stringify(SCALE)],
  );
  return challenge.rows[0].id;
}

async function repo(name: string): Promise<number> {
  const { rows } = await pool.query(`INSERT INTO repos (name) VALUES ($1) RETURNING id`, [name]);
  return rows[0].id;
}

async function entry(
  challengeId: number,
  repoId: number,
  review?: { status: "draft" | "submitted"; score: number; judge?: number },
): Promise<number> {
  const { rows } = await pool.query(
    `INSERT INTO queue_entries (challenge_id, repo_id, status) VALUES ($1, $2, 'completed') RETURNING id`,
    [challengeId, repoId],
  );
  const id: number = rows[0].id;
  if (review) {
    await pool.query(
      `INSERT INTO attempt_review (attempt_id, scores, status) VALUES ($1, $2::jsonb, $3)`,
      [id, JSON.stringify({ score: review.score }), review.status],
    );
    if (review.judge) {
      await pool.query(
        `INSERT INTO attempt_review_versions (attempt_id, author_id, changed_fields) VALUES ($1, $2, '{score}')`,
        [id, review.judge],
      );
    }
  }
  return id;
}

type Listed = { id: number; evaluation?: Record<string, unknown> };
async function list(userId: number, query = ""): Promise<Listed[]> {
  const res = await (await getApp()).inject({
    method: "GET",
    url: `/api/repos${query}`,
    headers: asUser(userId),
  });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().repos;
}

describe("GET /api/repos evaluation (H46, H55)", () => {
  it("gives an admin the aggregate of every project, best review first", async () => {
    const owner = await createUser();
    const judge = await createUser({ name: "Ada" });
    const challenge = await ownedChallenge(owner, "Challenge");
    const scored = await repo("Scored");
    const drafted = await repo("Drafted");
    const bare = await repo("Bare");
    const best = await entry(challenge, scored, { status: "submitted", score: 9, judge });
    await entry(challenge, drafted, { status: "draft", score: 4 });
    await entry(challenge, bare);

    const admin = await createUserWithCapabilities([
      CAPABILITIES.QUEUE_ADMIN,
      CAPABILITIES.PROJECTS_READ,
    ]);
    const byId = new Map((await list(admin)).map((p) => [p.id, p.evaluation]));
    expect(byId.get(scored)).toEqual({
      reviews: 1,
      submitted: 1,
      draft: 0,
      nota: 9,
      judges: ["Ada"],
      entryId: best,
    });
    expect(byId.get(drafted)).toMatchObject({ reviews: 1, submitted: 0, draft: 1, nota: null });
    expect(byId.get(bare)).toEqual({
      reviews: 0,
      submitted: 0,
      draft: 0,
      nota: null,
      judges: [],
      entryId: null,
    });
  });

  it("aggregates a project judged in two queue groups", async () => {
    const owner = await createUser();
    const a = await ownedChallenge(owner, "A");
    const b = await ownedChallenge(owner, "B");
    const project = await repo("Twice");
    await entry(a, project, { status: "submitted", score: 6 });
    const better = await entry(b, project, { status: "submitted", score: 8 });
    const c = await ownedChallenge(owner, "C");
    await entry(c, project, { status: "draft", score: 1 });

    const admin = await createUserWithCapabilities([
      CAPABILITIES.QUEUE_ADMIN,
      CAPABILITIES.PROJECTS_READ,
    ]);
    const [row] = await list(admin);
    expect(row?.evaluation).toMatchObject({
      reviews: 3,
      submitted: 2,
      draft: 1,
      nota: 8,
      entryId: better,
    });
  });

  it("limits a sponsor representative to their own challenges", async () => {
    const ownerA = await createUser();
    const ownerB = await createUser();
    const mine = await ownedChallenge(ownerA, "Mine");
    const theirs = await ownedChallenge(ownerB, "Theirs");
    const project = await repo("Shared project");
    const myEntry = await entry(mine, project, { status: "submitted", score: 7 });
    await entry(theirs, project, { status: "submitted", score: 10 });
    await pool.query(`INSERT INTO project_challenges (repo_id, challenge_id) VALUES ($1, $2)`, [
      project,
      mine,
    ]);
    // Full project access isolates the review scope: only evaluation is limited.
    await assignRole(ownerA, await createRole([CAPABILITIES.PROJECTS_READ]));

    const [row] = await list(ownerA);
    expect(row?.evaluation).toEqual({
      reviews: 1,
      submitted: 1,
      draft: 0,
      nota: 7,
      judges: [],
      entryId: myEntry,
    });
    const sponsorlessOwner = await createUser();
    await assignRole(sponsorlessOwner, await createRole([CAPABILITIES.PROJECTS_READ]));
    expect((await list(sponsorlessOwner))[0]).not.toHaveProperty("evaluation");
  });

  it("omits evaluation without review access and refuses to filter by it", async () => {
    const owner = await createUser();
    const challenge = await ownedChallenge(owner, "Challenge");
    await entry(challenge, await repo("P"), { status: "submitted", score: 5 });
    const reader = await createUserWithCapabilities([CAPABILITIES.PROJECTS_READ]);
    const [row] = await list(reader);
    expect(row).toBeDefined();
    expect(row).not.toHaveProperty("evaluation");
    const res = await (await getApp()).inject({
      method: "GET",
      url: "/api/repos?evaluation=evaluated",
      headers: asUser(reader),
    });
    expect(res.statusCode).toBe(403);
  });

  it("filters and sorts by evaluation before paging", async () => {
    const owner = await createUser();
    const challenge = await ownedChallenge(owner, "Challenge");
    const low = await repo("Low");
    const high = await repo("High");
    const drafted = await repo("Drafted");
    const bare = await repo("Bare");
    await entry(challenge, low, { status: "submitted", score: 3 });
    await entry(challenge, high, { status: "submitted", score: 9 });
    await entry(challenge, drafted, { status: "draft", score: 5 });
    await entry(challenge, bare);
    const admin = await createUserWithCapabilities([
      CAPABILITIES.QUEUE_ADMIN,
      CAPABILITIES.PROJECTS_READ,
    ]);
    const ids = async (query: string) => (await list(admin, query)).map((p) => p.id);
    expect(await ids("?evaluation=evaluated&sort=score&dir=desc")).toEqual([high, low]);
    expect(await ids("?evaluation=in_progress")).toEqual([drafted]);
    expect(await ids("?evaluation=none")).toEqual([bare]);
    const paged = await (await getApp()).inject({
      method: "GET",
      url: "/api/repos?evaluation=evaluated&sort=score&dir=desc&limit=1&offset=1",
      headers: asUser(admin),
    });
    expect(paged.json().total).toBe(2);
    expect(paged.json().repos.map((p: Listed) => p.id)).toEqual([low]);
  });
});
