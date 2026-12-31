import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { createApplication, createFoodIntolerance, createResponse } from "./fixtures.js";

const getApp = useTestApp();

interface Row {
  photo_url: string | null;
  id: number;
  name: string | null;
  status: string;
  review_count: number;
}
type Body = { responses: Row[]; total?: number; active_decision_wave: number };

async function seed() {
  const reviewer = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_REVIEW]);
  const other = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_REVIEW]);
  const appId = await createApplication();
  const gluten = await createFoodIntolerance("Gluten", reviewer);
  const specs = [
    { name: "Ana", status: "review", uni: "UDC", size: "M", at: "2026-01-03", wave: 1 },
    { name: "Bruno", status: "review", uni: "USC", size: "L", at: "2026-01-01", wave: 1 },
    {
      name: "Carla",
      status: "accepted_internal",
      uni: "UDC",
      size: "M",
      at: "2026-01-02",
      wave: 1,
    },
    { name: "Dario", status: "accepted_internal", uni: "UVigo", size: "S", at: null, wave: 2 },
    { name: "Elena", status: "rejected", uni: "UDC", size: "L", at: "2026-01-05", wave: 1 },
  ];
  const ids: number[] = [];
  const users: number[] = [];
  for (const [i, spec] of specs.entries()) {
    const user = await createUser({
      name: spec.name,
      email: `${spec.name.toLowerCase()}@example.test`,
    });
    users.push(user);
    const id = await createResponse(user, appId, {
      status: spec.status,
      responses: {
        university: spec.uni,
        langs: ["en", "es"],
        remote: i % 2 === 0,
        where: { city: "Coruña", country: "ES" },
      },
    });
    ids.push(id);
    await pool.query(
      `UPDATE application_responses SET submitted_at = $2, decision_wave = $3 WHERE id = $1`,
      [id, spec.at, spec.wave],
    );
    await pool.query(`UPDATE users SET shirt_size = $2 WHERE id = $1`, [user, spec.size]);
  }
  await pool.query(`UPDATE users SET food_intolerances = $2 WHERE id = $1`, [users[0], [gluten]]);
  await pool.query(`UPDATE users SET food_intolerance_notes = 'no nuts' WHERE id = $1`, [users[1]]);
  const review = (response: number, author: number, score: number | null, notes: string) =>
    pool.query(
      `INSERT INTO applicant_reviews (response_id, author_id, score, notes) VALUES ($1,$2,$3,$4)`,
      [response, author, score, notes],
    );
  await review(ids[0] as number, reviewer, 4, "strong portfolio");
  await review(ids[0] as number, other, 2, "weak essay");
  await review(ids[1] as number, other, 5, "great");
  await review(ids[2] as number, reviewer, null, "pending thoughts");
  return { reviewer, other, appId, ids, gluten };
}

async function list(appId: number, user: number, qs = "") {
  const app = await getApp();
  const res = await app.inject({
    method: "GET",
    url: `/api/applications/${appId}/responses?${qs}`,
    headers: asUser(user),
  });
  expect(res.statusCode, qs).toBe(200);
  return res.json() as Body;
}
const names = (body: Body) => body.responses.map((r) => r.name);

it("filters by statuses, wave, dietary, my review and answers; unpaged stays unpaged (H13)", async () => {
  const { reviewer, appId } = await seed();
  const all = await list(appId, reviewer);
  expect(all.responses).toHaveLength(5);
  expect(all).not.toHaveProperty("total");

  expect(names(await list(appId, reviewer, "statuses=accepted_internal,rejected"))).toEqual([
    "Carla",
    "Dario",
    "Elena",
  ]);
  expect((await list(appId, reviewer, "statuses=accepted_internal,rejected&limit=10")).total).toBe(
    3,
  );
  expect((await list(appId, reviewer, "statuses=accepted_internal&wave=2&limit=10")).total).toBe(1);
  expect((await list(appId, reviewer, "dietary=yes&limit=10")).total).toBe(2);
  expect((await list(appId, reviewer, "dietary=no&limit=10")).total).toBe(3);
  expect((await list(appId, reviewer, "dietary=yes,no&limit=10")).total).toBe(5);
  expect((await list(appId, reviewer, "my_review=reviewed&limit=10")).total).toBe(1);
  expect((await list(appId, reviewer, "my_review=pending&limit=10")).total).toBe(4);
  const answers = (value: Record<string, string[]>) =>
    `answers=${encodeURIComponent(JSON.stringify(value))}&limit=10`;
  expect((await list(appId, reviewer, answers({ university: ["UDC"] }))).total).toBe(3);
  expect(
    (await list(appId, reviewer, answers({ university: ["UDC", "USC"], shirt_size: ["L"] }))).total,
  ).toBe(2);
  expect((await list(appId, reviewer, answers({ langs: ["es"] }))).total).toBe(5);
  expect((await list(appId, reviewer, answers({ remote: ["true"] }))).total).toBe(3);
  expect((await list(appId, reviewer, answers({ where: ["Coruña, ES"] }))).total).toBe(5);
  expect((await list(appId, reviewer, answers({ university: ["Nowhere"] }))).total).toBe(0);
});

it("filters by response ids and rejects a malformed list (H13)", async () => {
  const { reviewer, appId, ids } = await seed();
  const picked = await list(appId, reviewer, `ids=${ids[1]},${ids[3]}&limit=10`);
  expect(picked.responses.map((r) => r.id)).toEqual([ids[1], ids[3]]);
  expect(picked.total).toBe(2);
  const app = await getApp();
  const bad = await app.inject({
    method: "GET",
    url: `/api/applications/${appId}/responses?ids=1,x`,
    headers: asUser(reviewer),
  });
  expect(bad.statusCode).toBe(400);
});

it("filters by food intolerance id and score threshold (H13, H14)", async () => {
  const { reviewer, appId, gluten } = await seed();
  const answers = encodeURIComponent(JSON.stringify({ food_intolerances: [String(gluten)] }));
  expect((await list(appId, reviewer, `answers=${answers}&limit=5`)).total).toBe(1);
  expect((await list(appId, reviewer, "score_op=gt&score=3&limit=5")).total).toBe(1);
  expect((await list(appId, reviewer, "score_op=lt&score=3.5&limit=5")).total).toBe(1);
  expect((await list(appId, reviewer, "score_op=eq&score=5&limit=5")).total).toBe(1);
});

it("search can include review notes the caller may read, never others' for non-managers (H13)", async () => {
  const { reviewer, appId } = await seed();
  expect((await list(appId, reviewer, "search=portfolio&limit=5")).total).toBe(0);
  expect(
    (await list(appId, reviewer, "search=portfolio&include_review_notes=true&limit=5")).total,
  ).toBe(1);
  // "weak essay" was written by the other reviewer.
  expect((await list(appId, reviewer, "search=weak&include_review_notes=true&limit=5")).total).toBe(
    0,
  );
  expect((await list(appId, reviewer, "search=ana&include_review_notes=true&limit=5")).total).toBe(
    1,
  );
});

it("finds a search match that sits beyond the first page of the unfiltered list (H13)", async () => {
  const { reviewer, appId, ids } = await seed();
  const first = await list(appId, reviewer, "limit=2");
  expect(first.responses.map((r) => r.id)).not.toContain(ids[4]);
  const found = await list(appId, reviewer, "search=ELENA&limit=2&offset=0");
  expect(found.total).toBe(1);
  expect(found.responses.map((r) => r.id)).toEqual([ids[4]]);
  // Accent-insensitive, multi-token matching like /api/users.
  expect((await list(appId, reviewer, "search=elena example&limit=2")).total).toBe(1);
});

it("sorts by every field with id tiebreaker and treats unscored/unsubmitted as lowest (H13)", async () => {
  const { reviewer, appId, ids } = await seed();
  const order = async (qs: string) => (await list(appId, reviewer, qs)).responses.map((r) => r.id);
  expect(await order("sort=id&dir=desc")).toEqual([...ids].reverse());
  expect(await order("sort=name")).toEqual(ids);
  expect(await order("sort=name&dir=desc")).toEqual([...ids].reverse());
  // Dario has no submission date: first ascending, last descending.
  expect(await order("sort=submitted_at")).toEqual([ids[3], ids[1], ids[2], ids[0], ids[4]]);
  expect(await order("sort=submitted_at&dir=desc")).toEqual([
    ids[4],
    ids[0],
    ids[2],
    ids[1],
    ids[3],
  ]);
  // Averages: Ana 3, Bruno 5, others unscored (tie broken by id).
  expect(await order("sort=avg_score&dir=desc")).toEqual([ids[1], ids[0], ids[2], ids[3], ids[4]]);
  expect(await order("sort=avg_score")).toEqual([ids[2], ids[3], ids[4], ids[0], ids[1]]);
  // Review counts: Ana 2, Bruno 1, Carla 1, others 0.
  expect(await order("sort=review_count&dir=desc")).toEqual([
    ids[0],
    ids[1],
    ids[2],
    ids[3],
    ids[4],
  ]);
  // Workflow order: review < accepted_internal < rejected.
  expect(await order("sort=status")).toEqual(ids);
  const paged: number[] = [];
  for (let offset = 0; offset < 5; offset += 2) {
    paged.push(
      ...(
        await list(appId, reviewer, `sort=avg_score&dir=desc&limit=2&offset=${offset}`)
      ).responses.map((r) => r.id),
    );
  }
  expect(paged).toEqual(await order("sort=avg_score&dir=desc"));
});

it("pages a filtered, sorted set without overlap and reports the filtered total (H13)", async () => {
  const { reviewer, appId } = await seed();
  const qs =
    "statuses=review,accepted_internal,rejected&answers=" +
    encodeURIComponent(JSON.stringify({ university: ["UDC"] }));
  const full = (await list(appId, reviewer, `${qs}&sort=submitted_at`)).responses.map((r) => r.id);
  const seen: number[] = [];
  for (let offset = 0; offset < 4; offset += 2) {
    const page = await list(appId, reviewer, `${qs}&sort=submitted_at&limit=2&offset=${offset}`);
    expect(page.total).toBe(3);
    seen.push(...page.responses.map((r) => r.id));
  }
  expect(seen).toEqual(full);
});

it("rejects malformed filters (H13)", async () => {
  const { reviewer, appId } = await seed();
  const app = await getApp();
  for (const qs of ["statuses=nope", "answers=%7Bbad", "dietary=maybe", "sort=email", "wave=0"]) {
    const res = await app.inject({
      method: "GET",
      url: `/api/applications/${appId}/responses?${qs}`,
      headers: asUser(reviewer),
    });
    expect(res.statusCode, qs).toBe(400);
  }
});

it("counts statuses, outbox waves and answer facets independent of paging (H13, H14)", async () => {
  const { reviewer, appId, gluten } = await seed();
  const app = await getApp();
  const counts = async (qs: string) =>
    (
      await app.inject({
        method: "GET",
        url: `/api/applications/${appId}/responses/counts?${qs}`,
        headers: asUser(reviewer),
      })
    ).json() as {
      active_decision_wave: number;
      total: number;
      statuses: Record<string, number>;
      waves: { wave: number; count: number }[];
      facets: Record<string, Record<string, number>>;
    };
  const body = await counts(`facets=university,shirt_size,food_intolerances,langs,remote`);
  expect(body.active_decision_wave).toBe(1);
  expect(body.total).toBe(5);
  expect(body.statuses).toEqual({ review: 2, accepted_internal: 2, rejected: 1 });
  expect(body.waves).toEqual([
    { wave: 1, count: 1 },
    { wave: 2, count: 1 },
  ]);
  expect(body.facets.university).toEqual({ UDC: 3, USC: 1, UVigo: 1 });
  expect(body.facets.shirt_size).toEqual({ M: 2, L: 2, S: 1 });
  expect(body.facets.food_intolerances).toEqual({ [String(gluten)]: 1 });
  expect(body.facets.langs).toEqual({ en: 5, es: 5 });
  expect(body.facets.remote).toEqual({ true: 3, false: 2 });

  const scoped = await counts(`statuses=review&facets=university`);
  expect(scoped.total).toBe(2);
  expect(scoped.statuses).toEqual({ review: 2 });
  expect(scoped.facets.university).toEqual({ UDC: 1, USC: 1 });
  // Waves ignore the filters.
  expect(scoped.waves).toEqual(body.waves);
});

it("returns every filtered id in sort order (H13, H14)", async () => {
  const { reviewer, appId, ids } = await seed();
  const app = await getApp();
  const get = async (qs: string) =>
    (
      await app.inject({
        method: "GET",
        url: `/api/applications/${appId}/responses/ids?${qs}`,
        headers: asUser(reviewer),
      })
    ).json() as { ids: number[]; total: number };
  expect(await get("")).toEqual({ ids, total: 5 });
  expect(await get("statuses=review&sort=avg_score&dir=desc")).toEqual({
    ids: [ids[1], ids[0]],
    total: 2,
  });
  expect((await get("score_op=gt&score=3")).ids).toEqual([ids[1]]);
});

it("requires a review or decide capability for counts and ids (H8)", async () => {
  const { appId } = await seed();
  const app = await getApp();
  const nobody = await createUser();
  for (const path of ["counts", "ids"]) {
    const res = await app.inject({
      method: "GET",
      url: `/api/applications/${appId}/responses/${path}`,
      headers: asUser(nobody),
    });
    expect(res.statusCode, path).toBe(403);
  }
});

it("links a photo only for who may open it (H13, #934)", async () => {
  const app = await getApp();
  const appId = await createApplication();
  const applicant = await createUser({ name: "Ana" });
  await pool.query(
    `UPDATE users SET photo_key = 'profiles/' || id || '/photo/' || repeat('a', 32) || '.jpg',
            photo_updated_at = now()
      WHERE id = $1`,
    [applicant],
  );
  const responseId = await createResponse(applicant, appId, { status: "review" });
  const photosFor = async (capabilities: Parameters<typeof createUserWithCapabilities>[0]) => {
    const headers = asUser(await createUserWithCapabilities(capabilities));
    const list = await app.inject({ url: `/api/applications/${appId}/responses`, headers });
    const detail = await app.inject({ url: `/api/responses/${responseId}`, headers });
    return [list.json<Body>().responses[0]?.photo_url, detail.json().user.photo_url];
  };
  const link = `/api/users/${applicant}/photo?v=aaaaaaaaaaaa`;
  expect(await photosFor([CAPABILITIES.APPLICATIONS_REVIEW, CAPABILITIES.USERS_READ])).toEqual([
    link,
    link,
  ]);
  expect(await photosFor([CAPABILITIES.APPLICATIONS_REVIEW])).toEqual([null, null]);
});
