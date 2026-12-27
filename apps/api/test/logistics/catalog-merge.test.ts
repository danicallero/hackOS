import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import { closeOld } from "../edition-fixtures.js";
import {
  asUser,
  createUser,
  createUserWithCapabilities,
  ensureApplicationFormVersion,
  useTestApp,
} from "../helpers.js";

/** H12, H53 */

const getApp = useTestApp();
let app: App;
let manager: number;
beforeEach(async () => {
  app = await getApp();
  manager = await createUserWithCapabilities([CAPABILITIES.INTOLERANCES_MANAGE]);
});

describe.each([
  { plural: "universities", kind: "university", table: "universities", entity: "university" },
  { plural: "degrees", kind: "degree", table: "university_degrees", entity: "university_degree" },
])("merging $plural", ({ plural, kind, table, entity }) => {
  const seed = async <Names extends string[]>(...names: Names) => {
    const { rows } = await pool.query(
      `INSERT INTO ${table} (name) SELECT unnest($1::text[]) RETURNING id, name`,
      [names],
    );
    return names.map((name) => rows.find((row) => row.name === name).id) as {
      [Index in keyof Names]: number;
    };
  };
  const createForm = async (edition?: string) => {
    const template = [
      { key: "main", kind, label: { en: "Main" } },
      { key: "second", kind, label: { en: "Second" } },
      { key: "seats", kind: "number", label: { en: "Seats" } },
    ];
    const { rows } = await pool.query(
      `INSERT INTO applications (name, template, event_key)
       VALUES ('Form', $1::jsonb, COALESCE($2, current_edition())) RETURNING id`,
      [JSON.stringify(template), edition ?? null],
    );
    return { id: rows[0].id, version: await ensureApplicationFormVersion(rows[0].id) };
  };
  const answer = async (
    form: { id: number; version: number },
    responses: object,
    status = "draft",
  ) => {
    const { rows } = await pool.query(
      `INSERT INTO application_responses
         (user_id, application_id, application_form_version_id, responses, status)
       VALUES ($1, $2, $3, $4::jsonb, $5) RETURNING id`,
      [await createUser(), form.id, form.version, JSON.stringify(responses), status],
    );
    return rows[0].id as number;
  };
  const stored = async (id: number) =>
    (await pool.query("SELECT responses FROM application_responses WHERE id = $1", [id])).rows[0]
      .responses;
  const usage = async () =>
    Object.fromEntries(
      (await app.inject({ method: "GET", url: `/api/${plural}`, headers: asUser(manager) }))
        .json()
        [plural].map((row: { name: string; usage: number }) => [row.name, row.usage]),
    );
  const merge = (targetId: number, sourceIds: number[], user = manager, key?: string) =>
    app.inject({
      method: "POST",
      url: `/api/${plural}/${targetId}/merge`,
      headers: { ...asUser(user), ...(key ? { "idempotency-key": key } : {}) },
      payload: { sourceIds },
    });

  it("moves exactly the answers it counts, from every source and edition, in one audited step", async () => {
    const [kept, b, c, other] = await seed("Kept", "Second", "Third", "Other");
    await pool.query(
      "INSERT INTO editions (event_key, name, status) VALUES ('old', 'Old', 'active')",
    );
    const form = await createForm();
    const draft = await answer(form, { main: b, second: c, seats: b });
    const text = await answer(form, { main: String(c), note: "kept" }, "review");
    const untouched = await answer(form, { main: other });
    const past = await answer(await createForm("old"), { main: b }, "accepted");
    await closeOld();
    const before = await usage();
    expect(before).toEqual({ Kept: 0, Second: 2, Third: 2, Other: 1 });

    const merged = await merge(kept, [b, c]);
    expect(merged.statusCode, merged.body).toBe(200);
    expect(merged.json()).toMatchObject({
      [kind]: { id: kept, name: "Kept" },
      mergedIds: [b, c],
      answersMoved: before.Second + before.Third,
    });
    expect(await stored(draft)).toEqual({ main: kept, second: kept, seats: b });
    expect(await stored(text)).toEqual({ main: kept, note: "kept" });
    expect(await stored(untouched)).toEqual({ main: other });
    expect(await stored(past)).toEqual({ main: kept });
    expect(await usage()).toEqual({ Kept: 4, Other: 1 });
    const audits = await pool.query(
      "SELECT actor_id, entity_id, action, after FROM audit_log WHERE entity_type = $1",
      [entity],
    );
    expect(audits.rows).toEqual([
      {
        actor_id: manager,
        entity_id: String(kept),
        action: "merged",
        after: { names: ["Second", "Third"], mergedIds: [b, c], moved: 4 },
      },
    ]);
  });

  it("keeps the usage and the merge to library managers", async () => {
    const [a, b] = await seed("A", "B");
    const person = await createUser();
    expect((await merge(a, [b], person)).statusCode).toBe(403);
    expect(
      (await app.inject({ method: "GET", url: `/api/${plural}`, headers: asUser(person) }))
        .statusCode,
    ).toBe(403);
  });

  it("refuses the target among the sources, a missing value and no sources, changing nothing", async () => {
    const [a, b] = await seed("A", "B");
    const response = await answer(await createForm(), { main: b });
    const same = await merge(a, [a, b]);
    expect(same.statusCode).toBe(400);
    expect(same.json().error.details.code).toBe("library_merge_target_selected");
    for (const [target, sources] of [
      [a, [b, 999999]],
      [999999, [b]],
    ] as const) {
      const gone = await merge(target, [...sources]);
      expect(gone.statusCode).toBe(404);
      expect(gone.json().error.details).toEqual({
        code: "library_value_not_found",
        missingIds: [999999],
      });
    }
    expect((await merge(a, [])).statusCode).toBe(400);
    expect(await stored(response)).toEqual({ main: b });
    expect(await usage()).toEqual({ A: 0, B: 1 });
  });

  it("replays a repeated request instead of merging again", async () => {
    const [a, b] = await seed("A", "B");
    await answer(await createForm(), { main: b });
    const first = await merge(a, [b], manager, "merge-once");
    const again = await merge(a, [b], manager, "merge-once");
    expect(first.statusCode).toBe(200);
    expect(again.statusCode).toBe(200);
    expect(again.headers["idempotency-replayed"]).toBe("true");
    expect(again.json()).toEqual(first.json());
  });

  it("ends with every answer on a living value when overlapping merges race", async () => {
    const form = await createForm();
    for (let round = 0; round < 5; round++) {
      const [a, b, c] = await seed(`A${round}`, `B${round}`, `C${round}`);
      const ids = [
        await answer(form, { main: a, second: b }),
        await answer(form, { main: c, second: a }),
      ];
      const results = await Promise.all([merge(a, [b, c]), merge(b, [c, a])]);
      expect(results.map((result) => result.statusCode).sort()).toEqual([200, 404]);
      const { rows } = await pool.query(`SELECT id FROM ${table} WHERE id = ANY($1)`, [[a, b, c]]);
      expect(rows).toHaveLength(1);
      for (const id of ids)
        expect(await stored(id)).toEqual({ main: rows[0].id, second: rows[0].id });
    }
  });

  it("never deletes the target of a merge that is moving answers to it", async () => {
    const form = await createForm();
    for (let round = 0; round < 5; round++) {
      const [a, b] = await seed(`Target${round}`, `Source${round}`);
      const id = await answer(form, { main: b });
      const [, removed] = await Promise.all([
        merge(a, [b]),
        app.inject({ method: "DELETE", url: `/api/${plural}/${a}`, headers: asUser(manager) }),
      ]);
      const { main } = await stored(id);
      expect(main).toBe(removed.statusCode === 204 ? b : a);
      expect((await pool.query(`SELECT 1 FROM ${table} WHERE id = $1`, [main])).rowCount).toBe(1);
    }
  });
});

it("does not deadlock when both catalogs merge over the same responses", async () => {
  const template = [
    { key: "university", kind: "university", label: { en: "University" } },
    { key: "degree", kind: "degree", label: { en: "Degree" } },
  ];
  const { rows } = await pool.query(
    "INSERT INTO applications (name, template) VALUES ('Both', $1::jsonb) RETURNING id",
    [JSON.stringify(template)],
  );
  const version = await ensureApplicationFormVersion(rows[0].id);
  await pool.query("INSERT INTO universities (name) VALUES ('U1'), ('U2')");
  await pool.query("INSERT INTO university_degrees (name) VALUES ('D1'), ('D2')");
  const id = async (table: string, name: string) =>
    (await pool.query(`SELECT id FROM ${table} WHERE name = $1`, [name])).rows[0].id as number;
  const [u1, u2] = [await id("universities", "U1"), await id("universities", "U2")];
  const [d1, d2] = [await id("university_degrees", "D1"), await id("university_degrees", "D2")];
  for (let i = 0; i < 20; i++)
    await pool.query(
      `INSERT INTO application_responses (user_id, application_id, application_form_version_id, responses)
       VALUES ($1, $2, $3, $4::jsonb)`,
      [await createUser(), rows[0].id, version, JSON.stringify({ university: u2, degree: d2 })],
    );
  const results = await Promise.all(
    [`/api/universities/${u1}/merge`, `/api/degrees/${d1}/merge`].map((url, index) =>
      app.inject({
        method: "POST",
        url,
        headers: asUser(manager),
        payload: { sourceIds: [index ? d2 : u2] },
      }),
    ),
  );
  expect(results.map((result) => result.json().answersMoved)).toEqual([20, 20]);
  const left = await pool.query("SELECT DISTINCT responses FROM application_responses");
  expect(left.rows).toEqual([{ responses: { university: u1, degree: d1 } }]);
});
