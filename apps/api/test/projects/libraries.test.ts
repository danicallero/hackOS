import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import pg from "pg";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import { closeOld } from "../edition-fixtures.js";
import {
  asUser,
  buildTestApp,
  createUser,
  createUserWithCapabilities,
  truncateAll,
} from "../helpers.js";
import { admitParticipant, setHackingWindow } from "./fixtures.js";

let app: App;
let owner: number;
let staff: number;
let libraryId: string;
let field: Record<string, unknown>;
beforeEach(async () => {
  await truncateAll();
  app ??= await buildTestApp();
  owner = await createUser();
  await admitParticipant(owner);
  staff = await createUserWithCapabilities([
    CAPABILITIES.PROJECTS_EDIT,
    CAPABILITIES.APPLICATIONS_MANAGE,
  ]);
  await setHackingWindow(true);
  const form = await app.inject({
    method: "PUT",
    url: "/api/projects/form",
    headers: asUser(staff),
    payload: {
      template: [
        {
          key: "tech",
          kind: "library",
          required: false,
          label: { en: "Technology", es: "Tecnología", gl: "Tecnoloxía" },
        },
      ],
      sections: [],
    },
  });
  expect(form.statusCode, form.body).toBe(200);
  field = form.json().template[0];
  libraryId = String(field.library_id);
});
afterAll(async () => {
  await app?.close();
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});
const propose = (name: string) =>
  app.inject({
    method: "POST",
    url: `/api/form-libraries/${libraryId}/proposals`,
    headers: asUser(owner),
    payload: { name },
  });
const manage = (payload: object, user = staff) =>
  app.inject({
    method: "POST",
    url: `/api/projects/form/libraries/${libraryId}/manage`,
    headers: asUser(user),
    payload,
  });
it("creates and renames several field libraries in batches (H11, H16)", async () => {
  const querySpy = vi.spyOn(pg.Client.prototype, "query");
  try {
    const response = await app.inject({
      method: "PUT",
      url: "/api/projects/form",
      headers: asUser(staff),
      payload: {
        template: [
          { ...field, key: "renamed" },
          {
            key: "new_one",
            kind: "library",
            required: false,
            label: { en: "One", es: "Uno", gl: "Un" },
          },
          {
            key: "new_two",
            kind: "library",
            required: false,
            label: { en: "Two", es: "Dos", gl: "Dous" },
          },
        ],
        sections: [],
      },
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().template.map((f: { library_id: string }) => f.library_id)).toHaveLength(
      3,
    );
    expect(
      querySpy.mock.calls.filter(([sql]) =>
        String(sql).includes("INSERT INTO form_libraries(id,application_id"),
      ),
    ).toHaveLength(1);
    expect(
      querySpy.mock.calls.filter(([sql]) =>
        String(sql).includes("UPDATE form_libraries f SET field_key"),
      ),
    ).toHaveLength(1);
  } finally {
    querySpy.mockRestore();
  }
});

it("accepts more than one proposal per person and serializes equivalent concurrent names (H11/H16)", async () => {
  const duplicates = await Promise.all([propose(" React "), propose("react")]);
  expect(duplicates.every((result) => result.statusCode === 200)).toBe(true);
  expect(duplicates[0].json().id).toBe(duplicates[1].json().id);
  for (let i = 0; i < 12; i++) expect((await propose(`Technology ${i}`)).statusCode).toBe(200);
  expect(
    (
      await pool.query(`SELECT count(*)::int n FROM form_library_values WHERE library_id=$1`, [
        libraryId,
      ])
    ).rows[0].n,
  ).toBe(13);
  expect((await manage({ deleteIds: [duplicates[0].json().id] }, owner)).statusCode).toBe(403);
});
it("renames, merges and deletes working values while preserving a submitted snapshot (H16/H53)", async () => {
  const react = (await propose("React")).json();
  const js = (await propose("Javascript")).json();
  const project = (
    await app.inject({
      method: "POST",
      url: "/api/me/projects",
      headers: asUser(owner),
      payload: { name: "Library project" },
    })
  ).json();
  await app.inject({
    method: "PUT",
    url: `/api/me/projects/${project.id}/draft`,
    headers: asUser(owner),
    payload: { responses: { tech: ["React", "Javascript"] }, revision: 0 },
  });
  const submitted = await app.inject({
    method: "POST",
    url: `/api/me/projects/${project.id}/submit`,
    headers: asUser(owner),
  });
  expect(submitted.statusCode, submitted.body).toBe(200);
  const curated = await manage({
    renames: [{ id: js.id, name: "JavaScript" }],
    merge: { sourceIds: [react.id], targetId: js.id },
  });
  expect(curated.statusCode, curated.body).toBe(200);
  expect(
    (await pool.query(`SELECT responses->'tech' AS values FROM repos WHERE id=$1`, [project.id]))
      .rows[0].values,
  ).toEqual(["JavaScript"]);
  expect(
    (
      await pool.query(
        `SELECT snapshot->'project'->'responses'->'tech' AS values FROM project_submission_versions WHERE repo_id=$1`,
        [project.id],
      )
    ).rows[0].values,
  ).toEqual(["React", "Javascript"]);
  expect((await manage({ deleteIds: [js.id] })).statusCode).toBe(200);
  const { rows: audits } = await pool.query(
    "SELECT after FROM audit_log WHERE entity_type = 'form_library' AND action = 'curate' ORDER BY id DESC LIMIT 1",
  );
  expect(audits[0].after).toMatchObject({ names: ["JavaScript"], deleteIds: [js.id] });
  expect(
    (await pool.query(`SELECT responses->'tech' AS values FROM repos WHERE id=$1`, [project.id]))
      .rows[0].values,
  ).toEqual([]);
});
it("merges several sources and deletes several values with one answer rewrite each (H16)", async () => {
  const [a, b, c, d] = [
    (await propose("Alpha")).json(),
    (await propose("Beta")).json(),
    (await propose("Gamma")).json(),
    (await propose("Delta")).json(),
  ];
  const project = (
    await app.inject({
      method: "POST",
      url: "/api/me/projects",
      headers: asUser(owner),
      payload: { name: "Batch curation" },
    })
  ).json();
  const saved = await app.inject({
    method: "PUT",
    url: `/api/me/projects/${project.id}/draft`,
    headers: asUser(owner),
    payload: { responses: { tech: ["Alpha", "Beta", "Gamma", "Delta"] }, revision: 0 },
  });
  expect(saved.statusCode, saved.body).toBe(200);
  const merged = await manage({ merge: { sourceIds: [a.id, b.id], targetId: c.id } });
  expect(merged.statusCode, merged.body).toBe(200);
  const answers = async () =>
    (await pool.query(`SELECT responses->'tech' AS v FROM repos WHERE id=$1`, [project.id])).rows[0]
      .v as string[];
  expect([...(await answers())].sort()).toEqual(["Delta", "Gamma"]);
  expect((await manage({ deleteIds: [c.id, d.id] })).statusCode).toBe(200);
  expect(await answers()).toEqual([]);
});
it("rejects reusing a catalog for two project fields without changing the saved form (H16)", async () => {
  const update = await app.inject({
    method: "PUT",
    url: "/api/projects/form",
    headers: asUser(staff),
    payload: { template: [field, { ...field, key: "tools" }], sections: [] },
  });
  expect(update.statusCode, update.body).toBe(400);

  const read = await app.inject({
    method: "GET",
    url: "/api/projects/form",
    headers: asUser(staff),
  });
  expect(read.statusCode, read.body).toBe(200);
  expect(read.json().template).toEqual([field]);
});

it("keeps the stored sections when a save leaves them out (#2037)", async () => {
  const save = (payload: object) =>
    app.inject({ method: "PUT", url: "/api/projects/form", headers: asUser(staff), payload });
  const sections = [{ key: "stack", title: { en: "Stack", es: "Stack", gl: "Stack" } }];
  const grouped = { ...field, section_key: "stack" };
  const first = await save({ template: [grouped], sections });
  expect(first.statusCode, first.body).toBe(200);

  const kept = await save({ template: [{ ...grouped, required: true }] });
  expect(kept.statusCode, kept.body).toBe(200);
  expect(kept.json().sections).toEqual(first.json().sections);
  expect((await save({ template: [{ ...field, section_key: "gone" }] })).statusCode).toBe(400);
  expect((await save({ template: [field], sections: [] })).json().sections).toEqual([]);
});

it("requires explicit field-library deletion and cascades every value atomically (H11/H16)", async () => {
  await propose("React");
  const save = (ack?: string[]) =>
    app.inject({
      method: "PUT",
      url: "/api/projects/form",
      headers: asUser(staff),
      payload: { template: [], sections: [], ...(ack ? { library_deletions: ack } : {}) },
    });
  expect((await save()).statusCode).toBe(409);
  expect(
    (
      await pool.query(`SELECT count(*)::int n FROM form_library_values WHERE library_id=$1`, [
        libraryId,
      ])
    ).rows[0].n,
  ).toBe(1);
  expect((await save([libraryId])).statusCode).toBe(200);
  expect(
    (
      await pool.query(`SELECT count(*)::int n FROM form_library_values WHERE library_id=$1`, [
        libraryId,
      ])
    ).rows[0].n,
  ).toBe(0);
  expect(
    (await pool.query(`SELECT id FROM form_libraries WHERE id=$1`, [libraryId])).rowCount,
  ).toBe(0);
});

it.each([
  "rename",
  "delete",
] as const)("can %s a project catalog in the current edition without altering a closed edition (H16)", async (operation) => {
  const proposal = await propose("React");
  expect(proposal.statusCode, proposal.body).toBe(200);
  await pool.query(
    "INSERT INTO editions (event_key, name, status) VALUES ('old', 'Old', 'active')",
  );
  await pool.query(
    `INSERT INTO repos (name, responses, event_key)
       VALUES ('Archived', '{"tech":["React"]}', 'old'),
              ('Current', '{"tech":["React"]}', current_edition())`,
  );
  await closeOld();

  const update =
    operation === "rename"
      ? await manage({ renames: [{ id: proposal.json().id, name: "React.js" }] })
      : await app.inject({
          method: "PUT",
          url: "/api/projects/form",
          headers: asUser(staff),
          payload: { template: [], sections: [], library_deletions: [libraryId] },
        });
  expect(update.statusCode, update.body).toBe(200);

  const { rows } = await pool.query(
    "SELECT name, responses FROM repos WHERE name IN ('Archived', 'Current') ORDER BY name",
  );
  expect(rows).toEqual([
    { name: "Archived", responses: { tech: ["React"] } },
    { name: "Current", responses: operation === "rename" ? { tech: ["React.js"] } : {} },
  ]);
});

it("keeps application libraries scoped and cascades them when their form is deleted (H11)", async () => {
  const created = await app.inject({
    method: "POST",
    url: "/api/applications",
    headers: asUser(staff),
    payload: {
      name: "Applications",
      template: [
        {
          key: "stack",
          kind: "library",
          required: false,
          label: { en: "Stack", es: "Tecnologías", gl: "Tecnoloxías" },
        },
      ],
    },
  });
  expect(created.statusCode, created.body).toBe(201);
  const id = created.json().id;
  const application = (await pool.query(`SELECT template FROM applications WHERE id=$1`, [id]))
    .rows[0];
  const catalogue = application.template[0].library_id;
  const proposed = await app.inject({
    method: "POST",
    url: `/api/form-libraries/${catalogue}/proposals`,
    headers: asUser(owner),
    payload: { name: "Python" },
  });
  expect(proposed.statusCode, proposed.body).toBe(200);
  const wrong = await app.inject({
    method: "POST",
    url: `/api/applications/${id}/libraries/${libraryId}/manage`,
    headers: asUser(staff),
    payload: { deleteIds: [proposed.json().id] },
  });
  expect(wrong.statusCode).toBe(404);
  const removed = await app.inject({
    method: "DELETE",
    url: `/api/applications/${id}`,
    headers: asUser(staff),
  });
  expect(removed.statusCode, removed.body).toBe(204);
  expect(
    (await pool.query(`SELECT id FROM form_libraries WHERE id=$1`, [catalogue])).rowCount,
  ).toBe(0);
  expect(
    (await pool.query(`SELECT id FROM form_library_values WHERE library_id=$1`, [catalogue]))
      .rowCount,
  ).toBe(0);
});
it("keeps synthetic catalog values and working answers outside real curation (H16)", async () => {
  const real = (await propose("React")).json();
  const synthetic = await createUser();
  await pool.query(`UPDATE users SET is_test_account=true WHERE id=$1`, [synthetic]);
  const fake = await app.inject({
    method: "POST",
    url: `/api/form-libraries/${libraryId}/proposals`,
    headers: asUser(synthetic),
    payload: { name: "React" },
  });
  expect(fake.statusCode, fake.body).toBe(200);
  expect(fake.json().id).not.toBe(real.id);
  const repo = (
    await pool.query(
      `INSERT INTO repos(name,created_by,is_test_account,responses) VALUES('Synthetic',$1,true,'{"tech":["React"]}') RETURNING id`,
      [synthetic],
    )
  ).rows[0].id;
  expect((await manage({ renames: [{ id: real.id, name: "React.js" }] })).statusCode).toBe(200);
  expect(
    (await pool.query(`SELECT responses->'tech' AS values FROM repos WHERE id=$1`, [repo])).rows[0]
      .values,
  ).toEqual(["React"]);
  expect(
    (await pool.query(`SELECT name FROM form_library_values WHERE id=$1`, [fake.json().id])).rows[0]
      .name,
  ).toBe("React");
});

it("retiring a required application library keeps existing drafts submittable (H11/H12)", async () => {
  const created = await app.inject({
    method: "POST",
    url: "/api/applications",
    headers: asUser(staff),
    payload: {
      name: "Application",
      template: [
        {
          key: "stack",
          kind: "library",
          required: true,
          label: { en: "Stack", es: "Tecnologías", gl: "Tecnoloxías" },
        },
      ],
    },
  });
  const id = created.json().id;
  const library = (await pool.query(`SELECT template FROM applications WHERE id=$1`, [id])).rows[0]
    .template[0].library_id;
  await app.inject({
    method: "POST",
    url: `/api/form-libraries/${library}/proposals`,
    headers: asUser(owner),
    payload: { name: "Rust" },
  });
  const draft = await app.inject({
    method: "PUT",
    url: `/api/applications/${id}/response`,
    headers: asUser(owner),
    payload: { responses: { stack: ["Rust"] } },
  });
  expect(draft.statusCode, draft.body).toBe(200);
  const changed = await app.inject({
    method: "PATCH",
    url: `/api/applications/${id}`,
    headers: asUser(staff),
    payload: { template: [], sections: [], library_deletions: [library] },
  });
  expect(changed.statusCode, changed.body).toBe(200);
  const read = await app.inject({
    method: "GET",
    url: `/api/applications/${id}/response`,
    headers: asUser(owner),
  });
  expect(read.statusCode, read.body).toBe(200);
  expect(read.json().template).toEqual([]);
  expect(read.json().responses).toEqual({});
  const submitted = await app.inject({
    method: "POST",
    url: `/api/applications/${id}/response/submit`,
    headers: asUser(owner),
    payload: { responses: {} },
  });
  expect(submitted.statusCode, submitted.body).toBe(200);
});

const library = () =>
  app.inject({
    method: "GET",
    url: `/api/projects/form/libraries/${libraryId}/manage`,
    headers: asUser(staff),
  });
const usage = async () =>
  Object.fromEntries(
    (await library())
      .json()
      .items.map((item: { name: string; usage: number }) => [item.name, item.usage]),
  );

it("counts the working answers a merge moves and collapses repeated ones (H16/H53)", async () => {
  const [react, js, reactjs] = [
    (await propose("React")).json(),
    (await propose("ReactJS")).json(),
    (await propose("React.js")).json(),
  ];
  await pool.query(
    "INSERT INTO editions (event_key, name, status) VALUES ('old', 'Old', 'active')",
  );
  await pool.query(
    `INSERT INTO repos (name, responses, event_key) VALUES
       ('Archived', '{"tech":["ReactJS"]}', 'old'),
       ('Both', '{"tech":["React","ReactJS","React.js"]}', current_edition()),
       ('One', '{"tech":["ReactJS"]}', current_edition()),
       ('Text', '{"tech":"ReactJS"}', current_edition())`,
  );
  await closeOld();
  expect(await usage()).toEqual({ React: 1, ReactJS: 2, "React.js": 1 });
  expect(
    (
      await app.inject({
        method: "GET",
        url: `/api/projects/form/libraries/${libraryId}/manage`,
        headers: asUser(owner),
      })
    ).statusCode,
  ).toBe(403);

  const merged = await manage({ merge: { sourceIds: [js.id, reactjs.id], targetId: react.id } });
  expect(merged.statusCode, merged.body).toBe(200);
  expect(await usage()).toEqual({ React: 2 });
  const { rows } = await pool.query(
    "SELECT name, responses->'tech' AS tech FROM repos WHERE name <> 'Text' ORDER BY name",
  );
  expect(rows).toEqual([
    { name: "Archived", tech: ["ReactJS"] },
    { name: "Both", tech: ["React"] },
    { name: "One", tech: ["React"] },
  ]);
  const audits = await pool.query("SELECT 1 FROM audit_log WHERE action = 'curate'");
  expect(audits.rowCount).toBe(1);
});

it("refuses a merge into one of its sources or with a value that is gone (H16)", async () => {
  const [a, b] = [(await propose("A")).json(), (await propose("B")).json()];
  const same = await manage({ merge: { sourceIds: [a.id, b.id], targetId: a.id } });
  expect(same.statusCode).toBe(400);
  expect(same.json().error.details.code).toBe("library_merge_target_selected");
  const gone = await manage({ merge: { sourceIds: [b.id, 999999], targetId: a.id } });
  expect(gone.statusCode).toBe(404);
  expect(gone.json().error.details.code).toBe("library_value_not_found");
  expect((await manage({ merge: { sourceIds: [], targetId: a.id } })).statusCode).toBe(400);
  expect(await usage()).toEqual({ A: 0, B: 0 });
});

it("leaves one winner when overlapping merges race (H16)", async () => {
  const [a, b, c] = [
    (await propose("A")).json(),
    (await propose("B")).json(),
    (await propose("C")).json(),
  ];
  await pool.query(`INSERT INTO repos (name, responses) VALUES ('Race', '{"tech":["B","C"]}')`);
  const results = await Promise.all([
    manage({ merge: { sourceIds: [b.id, c.id], targetId: a.id } }),
    manage({ merge: { sourceIds: [c.id, a.id], targetId: b.id } }),
  ]);
  expect(results.map((result) => result.statusCode).sort()).toEqual([200, 404]);
  expect(Object.values(await usage())).toEqual([1]);
});
