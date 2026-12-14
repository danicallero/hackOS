import { randomUUID } from "node:crypto";
import type { TemplateField } from "@hackos/shared/forms";
import type { Queryable } from "../../db/pool.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../lib/errors.js";

/** H11/H16: called inside the form's save transaction, after locking its owner. */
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

/** H11/H16: curating a name updates working answers; immutable submissions retain original text. */
export async function replaceLibraryAnswers(
  db: Queryable,
  library: {
    id: string;
    project: boolean;
    application_id: number | null;
    field_key: string;
    fixture: boolean;
  },
  sources: string[],
  target: string | null,
) {
  if (sources.length === 0) return;
  const parameters = [library.field_key, sources, target];
  const expression = `jsonb_set(responses, ARRAY[$1::text], COALESCE((SELECT jsonb_agg(DISTINCT CASE WHEN value=ANY($2::text[]) THEN to_jsonb($3::text) ELSE to_jsonb(value) END) FROM jsonb_array_elements_text(responses->$1) value WHERE value<>ALL($2::text[]) OR $3::text IS NOT NULL),'[]'::jsonb))`;
  if (library.project)
    await db.query(
      `UPDATE repos
          SET responses=${expression},draft_revision=draft_revision+1
        WHERE jsonb_typeof(responses->$1)='array' AND responses->$1 ?| $2::text[] AND is_test_account=$4
          AND event_key IN (SELECT event_key FROM editions WHERE status <> 'closed')`,
      [...parameters, library.fixture],
    );
  else
    await db.query(
      `WITH owned_fields AS (
        SELECT r.id,field->>'key' AS field_key FROM application_responses r
        JOIN application_form_versions version ON version.id=r.application_form_version_id
        CROSS JOIN LATERAL jsonb_array_elements(version.template) field
        WHERE r.application_id=$4 AND r.status='draft' AND field->>'library_id'=$3
          AND EXISTS(SELECT 1 FROM users u WHERE u.id=r.user_id AND u.is_test_account=$5)
      ) UPDATE application_responses r SET responses=jsonb_set(r.responses,ARRAY[owned_fields.field_key],
        COALESCE((SELECT jsonb_agg(DISTINCT CASE WHEN value=ANY($1::text[]) THEN to_jsonb($2::text) ELSE to_jsonb(value) END)
          FROM jsonb_array_elements_text(r.responses->owned_fields.field_key) value WHERE value<>ALL($1::text[]) OR $2::text IS NOT NULL),'[]'::jsonb))
        FROM owned_fields WHERE r.id=owned_fields.id AND jsonb_typeof(r.responses->owned_fields.field_key)='array' AND r.responses->owned_fields.field_key ?| $1::text[]`,
      [sources, target, library.id, library.application_id, library.fixture],
    );
}

const answersLibrary = (field: TemplateField, responses: Record<string, unknown>) =>
  field.kind === "library" && Boolean(field.library_id) && responses[field.key] != null;

/** One lookup for every library instead of two per field. */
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

type LibraryRef = Parameters<typeof replaceLibraryAnswers>[1];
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
  if (merge.sourceIds.includes(merge.targetId) || deleting.has(merge.targetId))
    throw new BadRequestError("Choose a retained value for merging");
  const target = valueById(rows, merge.targetId) as LibraryValueRow;
  await replaceLibraryAnswers(
    db,
    library,
    merge.sourceIds.map((id) => (valueById(rows, id) as LibraryValueRow).name),
    target.name,
  );
  for (const id of merge.sourceIds) deleting.add(id);
}

/** H11/H16: renames, merges and deletions of one catalog's values; returns the rows as they were. */
export async function curateLibraryValues(
  db: Queryable,
  library: LibraryRef,
  rows: LibraryValueRow[],
  request: LibraryCuration,
): Promise<LibraryValueRow[]> {
  const ids = [
    ...request.renames.map((item) => item.id),
    ...request.deleteIds,
    ...(request.merge ? [request.merge.targetId, ...request.merge.sourceIds] : []),
  ];
  if (ids.some((id) => !valueById(rows, id))) throw new NotFoundError("Library value not found");
  const before = structuredClone(rows.filter((row) => ids.includes(row.id)));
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
  return before;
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
