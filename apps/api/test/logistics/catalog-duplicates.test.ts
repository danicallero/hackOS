import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import pg from "pg";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

/** H12, H16, H61, H53 */

const PROJECT_LIBRARY = "11111111-1111-4111-8111-111111111111";
const FORM_LIBRARY = "22222222-2222-4222-8222-222222222222";
const APPLICATION = 7;
const CORUNA = ["UDC", "Univ. da Coruña", "Universidade da Coruña"] as const;

const getApp = useTestApp();
let app: App;
let manager: number;

const insertNames = async (sql: string, params: unknown[]) =>
  (await pool.query<{ id: number }>(sql, params)).rows.map((row) => row.id);
const libraryValues = (libraryId: string, owner: string) => async (names: readonly string[]) => {
  await pool.query(
    `INSERT INTO form_libraries (id, application_id, project, field_key) VALUES ${owner}
     ON CONFLICT DO NOTHING`,
    [libraryId],
  );
  return insertNames(
    `INSERT INTO form_library_values (library_id, name)
     SELECT $1, name FROM unnest($2::text[]) WITH ORDINALITY v(name, n) ORDER BY n RETURNING id`,
    [libraryId, names],
  );
};
const catalogValues = (table: string) => (names: readonly string[]) =>
  insertNames(
    `INSERT INTO ${table} (name)
     SELECT name FROM unnest($1::text[]) WITH ORDINALITY v(name, n) ORDER BY n RETURNING id`,
    [names],
  );

const send = (method: "GET" | "POST" | "DELETE", url: string, payload?: object, user = manager) =>
  app.inject({ method, url, headers: asUser(user), payload });
const mergeInto = (path: string) => (targetId: number, sourceIds: number[]) =>
  send("POST", `${path}/${targetId}/merge`, { sourceIds });
const curate = (path: string) => (targetId: number, sourceIds: number[]) =>
  send("POST", path, { merge: { targetId, sourceIds } });

const PROJECT_PATH = `/api/projects/form/libraries/${PROJECT_LIBRARY}/manage`;
const FORM_PATH = `/api/applications/${APPLICATION}/libraries/${FORM_LIBRARY}/manage`;

beforeEach(async () => {
  app = await getApp();
  manager = await createUserWithCapabilities([
    CAPABILITIES.INTOLERANCES_MANAGE,
    CAPABILITIES.HELPDESK_MANAGE,
    CAPABILITIES.PROJECTS_EDIT,
    CAPABILITIES.APPLICATIONS_MANAGE,
  ]);
  await pool.query(
    "INSERT INTO applications (id, name, template) OVERRIDING SYSTEM VALUE VALUES ($1, 'Form', '[]')",
    [APPLICATION],
  );
});

describe.each([
  {
    library: "universities",
    path: "/api/universities",
    entity: "university",
    seed: catalogValues("universities"),
    merge: mergeInto("/api/universities"),
  },
  {
    library: "degrees",
    path: "/api/degrees",
    entity: "university_degree",
    seed: catalogValues("university_degrees"),
    merge: mergeInto("/api/degrees"),
  },
  {
    library: "help desk categories",
    path: "/api/helpdesk/topics",
    entity: "help_topic",
    seed: (names: readonly string[]) =>
      insertNames(
        `INSERT INTO help_topics (name, name_key)
         SELECT name, lower(name) FROM unnest($1::text[]) WITH ORDINALITY v(name, n)
          ORDER BY n RETURNING id`,
        [names],
      ),
    merge: mergeInto("/api/helpdesk/topics"),
  },
  {
    library: "a question of the project form",
    path: PROJECT_PATH,
    entity: "form_library",
    seed: libraryValues(PROJECT_LIBRARY, "($1, NULL, true, 'tech')"),
    merge: curate(PROJECT_PATH),
  },
  {
    library: "a question of an application",
    path: FORM_PATH,
    entity: "form_library",
    seed: libraryValues(FORM_LIBRARY, `($1, ${APPLICATION}, false, 'tech')`),
    merge: curate(FORM_PATH),
  },
])("suggesting duplicates in $library", ({ path, entity, seed, merge }) => {
  const groups = async () => {
    const response = await send("GET", `${path}/duplicates`);
    expect(response.statusCode, response.body).toBe(200);
    return response.json().groups as number[][];
  };
  const dismiss = (ids: number[], user = manager) =>
    send("POST", `${path}/duplicates/dismiss`, { ids }, user);
  const storedPairs = async () =>
    (await pool.query("SELECT 1 FROM library_duplicate_dismissals")).rowCount;

  it("groups the values that look the same and leaves the others out", async () => {
    const [udc, short, full] = await seed([...CORUNA, "Universidade de Vigo"]);
    expect(await groups()).toEqual([[udc, short, full]]);
  });

  it("stops suggesting a dismissed group to everyone, audited once", async () => {
    const ids = await seed(CORUNA);
    const answers = await Promise.all([dismiss(ids), dismiss([...ids].reverse())]);
    expect(answers.map((answer) => answer.statusCode)).toEqual([204, 204]);
    expect(await groups()).toEqual([]);
    const { rows } = await pool.query(
      "SELECT actor_id, entity_type, after FROM audit_log WHERE action = 'duplicates_dismissed'",
    );
    expect(rows).toEqual([
      { actor_id: manager, entity_type: entity, after: { ids, names: CORUNA } },
    ]);
    const [later] = await seed(["Universidade da Corunha"]);
    expect(await groups()).toEqual([[ids[1], later]]);
  });

  it("changes nothing when a value was merged meanwhile, and forgets what was said of it", async () => {
    const [udc, short, full] = (await seed(CORUNA)) as [number, number, number];
    expect((await dismiss([udc, short])).statusCode).toBe(204);
    const merged = await merge(full, [udc]);
    expect(merged.statusCode, merged.body).toBe(200);
    expect(await storedPairs()).toBe(0);
    const gone = await dismiss([udc, short, full]);
    expect(gone.statusCode).toBe(404);
    expect(gone.json().error.details).toEqual({
      code: "library_value_not_found",
      missingIds: [udc],
    });
    expect(await storedPairs()).toBe(0);
    expect(await groups()).toEqual([[short, full]]);
  });

  it("needs two values and the permission to manage the library", async () => {
    const [udc, short] = (await seed(CORUNA)) as [number, number];
    expect((await dismiss([udc])).statusCode).toBe(400);
    const person = await createUser();
    expect((await dismiss([udc, short], person)).statusCode).toBe(403);
    expect((await send("GET", `${path}/duplicates`, undefined, person)).statusCode).toBe(403);
  });
});

it("does not compare or dismiss the values of another question (H16)", async () => {
  const [udc] = await libraryValues(PROJECT_LIBRARY, "($1, NULL, true, 'tech')")(["UDC"]);
  const [full] = await libraryValues(
    FORM_LIBRARY,
    `($1, ${APPLICATION}, false, 'tech')`,
  )(["Universidade da Coruña"]);
  expect((await send("GET", `${PROJECT_PATH}/duplicates`)).json()).toEqual({ groups: [] });
  const crossed = await send("POST", `${PROJECT_PATH}/duplicates/dismiss`, { ids: [udc, full] });
  expect(crossed.statusCode).toBe(404);
});

it("reads the suggestions without a query per value (H12)", async () => {
  await catalogValues("universities")(
    Array.from({ length: 300 }, (_, i) => `Universidade ${String.fromCharCode(97 + (i % 26))}${i}`),
  );
  const spy = vi.spyOn(pg.Client.prototype, "query");
  try {
    await send("GET", "/api/universities/duplicates");
    const catalogReads = spy.mock.calls.filter(([sql]) =>
      /FROM (universities|library_duplicate_dismissals)/.test(String(sql)),
    );
    expect(catalogReads).toHaveLength(2);
  } finally {
    spy.mockRestore();
  }
});
