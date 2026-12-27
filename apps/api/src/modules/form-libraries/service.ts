import { randomUUID } from "node:crypto";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { TemplateField } from "@hackos/shared/forms";
import type { Queryable } from "../../db/pool.js";
import { assertMergeTarget, resolveMerge } from "../../lib/catalog-merge.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../runtime/errors.js";

/** H11/H16: call inside the form's save transaction, after locking its owner. */
export async function syncFieldLibraries(
  db: Queryable,
  applicationId: number | null,
  fields: TemplateField[],
  confirmed: string[] = [],
) {
  const project = applicationId === null;
  const { rows } = await db.query(
    `SELECT id,field_key FROM form_libraries WHERE application_id IS NOT DISTINCT FROM $1 AND project=$2 FOR UPDATE`,
    [applicationId, project],
  );
  const kept = fields
    .filter((field) => field.kind === "library" && field.library_id)
    .map((field) => field.library_id);
  if (kept.some((id) => !rows.some((row) => row.id === id)))
    throw new BadRequestError("Library does not belong to this form");
  const removed = rows.filter((row) => !kept.includes(row.id));
  if (removed.some((row) => !confirmed.includes(row.id)))
    throw new ConflictError("Confirm deletion of the field library and all its values");
  if (removed.length) {
    const keys = removed.map((row) => row.field_key);
    if (project)
      await db.query(
        `UPDATE repos
            SET responses=responses-$1::text[],draft_revision=draft_revision+1
          WHERE responses ?| $1::text[]
            AND event_key IN (SELECT event_key FROM editions WHERE status <> 'closed')`,
        [keys],
      );
    else
      await db.query(
        `UPDATE application_responses SET responses=responses-$1::text[] WHERE application_id=$2 AND status='draft' AND responses ?| $1::text[]`,
        [keys, applicationId],
      );
    await db.query(`DELETE FROM form_libraries WHERE id=ANY($1::uuid[])`, [
      removed.map((row) => row.id),
    ]);
  }
  if (kept.length)
    await db.query(`UPDATE form_libraries SET field_key=id::text WHERE id=ANY($1::uuid[])`, [kept]);
  const inserted: Array<{ id: string; key: string }> = [];
  const updated: Array<{ id: string; key: string }> = [];
  const result = fields.map((field) => {
    if (field.kind !== "library") {
      const { library_id: _library, ...rest } = field;
      return rest;
    }
    const id = field.library_id ?? randomUUID();
    (field.library_id ? updated : inserted).push({ id, key: field.key });
    return { ...field, library_id: id };
  });
  if (updated.length)
    await db.query(
      `UPDATE form_libraries f SET field_key=t.key
         FROM unnest($1::uuid[], $2::text[]) AS t(id, key) WHERE f.id=t.id`,
      [updated.map((field) => field.id), updated.map((field) => field.key)],
    );
  if (inserted.length)
    await db.query(
      `INSERT INTO form_libraries(id,application_id,project,field_key)
       SELECT id, $3, $4, key FROM unnest($1::uuid[], $2::text[]) AS t(id, key)`,
      [
        inserted.map((field) => field.id),
        inserted.map((field) => field.key),
        applicationId,
        project,
      ],
    );
  return result;
}

interface LibraryRef {
  id: string;
  project: boolean;
  application_id: number | null;
  field_key: string;
  fixture: boolean;
}

/**
 * H11/H16: the answers a curation may rewrite, as `answers(id, key, picked)`. Submissions and
 * closed editions are left out because they keep the names they were sent with.
 */
function workingAnswers(library: LibraryRef): { sql: string; params: unknown[] } {
  if (library.project)
    return {
      sql: `SELECT id, $1::text AS key, responses->$1::text AS picked FROM repos
             WHERE jsonb_typeof(responses->$1::text)='array' AND is_test_account=$2
               AND event_key IN (SELECT event_key FROM editions WHERE status <> 'closed')`,
      params: [library.field_key, library.fixture],
    };
  return {
    sql: `SELECT r.id, field->>'key' AS key, r.responses->(field->>'key') AS picked
            FROM application_responses r
            JOIN application_form_versions version ON version.id=r.application_form_version_id
            CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(version.template)='array' THEN version.template ELSE '[]'::jsonb END) field
           WHERE field->>'library_id'=$1 AND r.application_id=$2 AND r.status='draft'
             AND jsonb_typeof(r.responses->(field->>'key'))='array'
             AND EXISTS(SELECT 1 FROM users u WHERE u.id=r.user_id AND u.is_test_account=$3)`,
    params: [library.id, library.application_id, library.fixture],
  };
}

/** How many working answers pick each value, by name. */
export async function readLibraryUsage(
  db: Queryable,
  library: LibraryRef,
): Promise<Map<string, number>> {
  const answers = workingAnswers(library);
  const { rows } = await db.query<{ value: string; usage: number }>(
    `WITH answers AS MATERIALIZED (${answers.sql})
     SELECT value, count(*)::int AS usage
       FROM answers
       CROSS JOIN LATERAL (SELECT DISTINCT value FROM jsonb_array_elements_text(picked) value) choice
      GROUP BY value`,
    answers.params,
  );
  return new Map(rows.map((row) => [row.value, row.usage]));
}

/** H11/H16: immutable submissions retain the original text. */
export async function replaceLibraryAnswers(
  db: Queryable,
  library: LibraryRef,
  sources: string[],
  target: string | null,
) {
  if (sources.length === 0) return;
  const table = library.project ? "repos" : "application_responses";
  const answers = workingAnswers(library);
  const next = answers.params.length + 1;
  const matching = `WITH answers AS MATERIALIZED (${answers.sql}),
    matching AS (SELECT id, key FROM answers WHERE picked ?| $${next}::text[])`;
  // One order for every curation, so two catalogs with answers in the same rows cannot deadlock.
  await db.query(
    `${matching} SELECT id FROM ${table} WHERE id IN (SELECT id FROM matching) ORDER BY id FOR UPDATE`,
    [...answers.params, sources],
  );
  await db.query(
    `${matching}
     UPDATE ${table} r
        SET responses=jsonb_set(r.responses, ARRAY[matching.key], COALESCE((
              SELECT jsonb_agg(DISTINCT CASE WHEN value=ANY($${next}::text[]) THEN to_jsonb($${next + 1}::text) ELSE to_jsonb(value) END)
                FROM jsonb_array_elements_text(r.responses->matching.key) value
               WHERE value<>ALL($${next}::text[]) OR $${next + 1}::text IS NOT NULL), '[]'::jsonb))
            ${library.project ? ", draft_revision=r.draft_revision+1" : ""}
       FROM matching WHERE r.id=matching.id`,
    [...answers.params, sources, target],
  );
}

const answersLibrary = (field: TemplateField, responses: Record<string, unknown>) =>
  field.kind === "library" && Boolean(field.library_id) && responses[field.key] != null;

async function readLibraryCatalogs(db: Queryable, libraryIds: string[], userId: number) {
  const existing = new Set<string>();
  const namesByLibrary = new Map<string, Set<string>>();
  if (libraryIds.length === 0) return { existing, namesByLibrary };
  const { rows: libraries } = await db.query(
    `SELECT id FROM form_libraries WHERE id=ANY($1::uuid[])`,
    [libraryIds],
  );
  for (const row of libraries) existing.add(row.id as string);
  const { rows: valueRows } = await db.query(
    `SELECT library_id, name FROM form_library_values WHERE library_id=ANY($1::uuid[]) AND is_test_account=(SELECT is_test_account FROM users WHERE id=$2)`,
    [libraryIds, userId],
  );
  for (const row of valueRows) {
    const names = namesByLibrary.get(row.library_id as string) ?? new Set<string>();
    names.add(row.name as string);
    namesByLibrary.set(row.library_id as string, names);
  }
  return { existing, namesByLibrary };
}

/** H11/H16: accepting answers never creates catalog entries implicitly. */
export async function validateLibraryAnswers(
  db: Queryable,
  fields: TemplateField[],
  responses: Record<string, unknown>,
  userId: number,
) {
  const answered = fields.filter((field) => answersLibrary(field, responses));
  const libraryIds = [...new Set(answered.map((field) => field.library_id as string))];
  const { existing, namesByLibrary } = await readLibraryCatalogs(db, libraryIds, userId);
  for (const field of answered) {
    const answers = responses[field.key];
    if (!Array.isArray(answers) || answers.some((value) => typeof value !== "string"))
      throw new BadRequestError("Invalid library answer");
    const libraryId = field.library_id as string;
    if (!existing.has(libraryId)) continue; // Historical form versions retain answers after their catalog is retired.
    const names = namesByLibrary.get(libraryId);
    if (answers.some((value) => !names?.has(value)))
      throw new ConflictError("Library values have changed; reload the form");
  }
}

type LibraryValueRow = { id: number; name: string };
export interface LibraryCuration {
  renames: { id: number; name: string }[];
  deleteIds: number[];
  merge?: { sourceIds: number[]; targetId: number };
}

const valueById = (rows: LibraryValueRow[], id: number) => rows.find((row) => row.id === id);

async function renameLibraryValue(
  db: Queryable,
  library: LibraryRef,
  rows: LibraryValueRow[],
  item: { id: number; name: string },
) {
  const lowered = item.name.toLocaleLowerCase();
  if (rows.some((other) => other.id !== item.id && other.name.toLocaleLowerCase() === lowered))
    throw new BadRequestError(
      "Merge duplicate library values instead of renaming them to the same name",
    );
  const existing = valueById(rows, item.id) as LibraryValueRow;
  await replaceLibraryAnswers(db, library, [existing.name], item.name);
  await db.query(`UPDATE form_library_values SET name=$2 WHERE id=$1`, [item.id, item.name]);
  existing.name = item.name;
}

async function mergeLibraryValues(
  db: Queryable,
  library: LibraryRef,
  rows: LibraryValueRow[],
  merge: { sourceIds: number[]; targetId: number },
  deleting: Set<number>,
) {
  if (deleting.has(merge.targetId))
    throw new BadRequestError("Choose a retained value for merging");
  assertMergeTarget(merge.sourceIds, merge.targetId);
  const { target, sources } = resolveMerge(rows, merge.sourceIds, merge.targetId);
  await replaceLibraryAnswers(
    db,
    library,
    sources.map((source) => source.name),
    target.name,
  );
  for (const id of merge.sourceIds) deleting.add(id);
}

/** H53: which answers changed and what they became, when they all became the same. */
function curationNames(rows: LibraryValueRow[], { renames, deleteIds, merge }: LibraryCuration) {
  const nameOf = (id: number) => (valueById(rows, id) as LibraryValueRow).name;
  const changed = [...renames.map((item) => item.id), ...deleteIds, ...(merge?.sourceIds ?? [])];
  const names = [...new Set(changed)].map(nameOf);
  if (merge && renames.length + deleteIds.length === 0)
    return { names, name: nameOf(merge.targetId) };
  const [renamed] = renames;
  return !merge && renames.length === 1 && deleteIds.length === 0
    ? { names, name: renamed?.name }
    : { names };
}

/** H11/H16 */
export async function curateLibraryValues(
  db: Queryable,
  library: LibraryRef,
  rows: LibraryValueRow[],
  request: LibraryCuration,
): Promise<{ names: string[]; name?: string }> {
  const ids = [
    ...request.renames.map((item) => item.id),
    ...request.deleteIds,
    ...(request.merge ? [request.merge.targetId, ...request.merge.sourceIds] : []),
  ];
  if (ids.some((id) => !valueById(rows, id)))
    throw new NotFoundError("Library value not found", {
      code: ERROR_REASONS.LIBRARY_VALUE_NOT_FOUND,
    });
  const summary = curationNames(rows, request);
  for (const item of request.renames) await renameLibraryValue(db, library, rows, item);
  const deleting = new Set(request.deleteIds);
  if (request.merge) await mergeLibraryValues(db, library, rows, request.merge, deleting);
  await replaceLibraryAnswers(
    db,
    library,
    request.deleteIds.map((id) => (valueById(rows, id) as LibraryValueRow).name),
    null,
  );
  if (deleting.size)
    await db.query(`DELETE FROM form_library_values WHERE id=ANY($1::int[])`, [[...deleting]]);
  return summary;
}

/** H11: retiring a required catalog must not strand a draft on an unanswerable question. */
export async function activeLibraryFields(db: Queryable, fields: TemplateField[]) {
  const ids = fields.flatMap((field) =>
    field.kind === "library" && field.library_id ? [field.library_id] : [],
  );
  if (!ids.length) return fields;
  const { rows } = await db.query(`SELECT id FROM form_libraries WHERE id=ANY($1::uuid[])`, [ids]);
  return fields.filter(
    (field) =>
      field.kind !== "library" ||
      !field.library_id ||
      rows.some((row) => row.id === field.library_id),
  );
}
