import type { Readable } from "node:stream";
import { sponsorShareKey } from "@hackos/shared/applications";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ZipArchive } from "archiver";
import type { FastifyBaseLogger, FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { pool } from "../../db/pool.js";
import { audit, auditMany } from "../../lib/audit.js";
import { requireCapability } from "../../lib/capabilities.js";
import { toCsv } from "../../lib/csv.js";
import { BadRequestError } from "../../lib/errors.js";
import { contentDisposition } from "../../lib/http-headers.js";
import { routeAccessConfig as routeAccess } from "../../lib/route-policy.js";
import { getObject, objectExists } from "../../lib/storage.js";
import type { TemplateField } from "../applications/schemas.js";
import {
  APPLICATION_EXPORT_STATUSES,
  applicationExportBody,
  applicationExportCatalogQuery,
} from "./schemas.js";

type ExportLanguage = "es" | "gl" | "en";
type ExportDocumentScope = "none" | "all" | "shared";
type ApplicationExportStatus = (typeof APPLICATION_EXPORT_STATUSES)[number];

interface LocalizedText {
  en: string;
  es: string;
  gl: string;
}

interface StaticFieldDefinition {
  key: string;
  label: LocalizedText;
}

interface ApplicationDefinition {
  id: number;
  name: string;
  fields: Map<string, TemplateField>;
  aliases: Map<string, string>;
}

interface CatalogField {
  key: string;
  label: LocalizedText;
  kind: TemplateField["kind"];
  shareable_with_sponsors?: boolean;
}

interface NormalizedField {
  source: "profile" | "metadata" | "answer";
  key: string;
  applicationId?: number;
  label: LocalizedText;
  applicationName?: string;
  definition?: TemplateField;
  previousKeys?: string[];
  header: string;
}

interface ApplicationExportRow {
  response_id: number;
  user_id: number;
  application_id: number;
  application_name: string;
  application_granted_role_name: string | null;
  name: string | null;
  surname: string | null;
  email: string;
  dni: string | null;
  shirt_size: string | null;
  food_intolerances: string | null;
  food_intolerance_notes: string | null;
  dietary_data_state: string;
  language: string;
  user_notes: string | null;
  response_template: unknown;
  status: string;
  responses: Record<string, unknown>;
  staff_notes: string | null;
  created_at: Date;
  submitted_at: Date | null;
  decision_sent_at: Date | null;
  confirmed_at: Date | null;
  declined_at: Date | null;
  review_avg_score: number | null;
}

interface DocumentCandidate {
  fileKey: string;
  responseId: number;
  userId: number;
  email: string;
  applicationId: number;
  fieldKey: string;
  archivePath: string;
}

interface LibraryValues {
  universities: Map<number, string>;
  degrees: Map<number, string>;
}

interface ExportFailure {
  responseId: number;
  userId: number;
  email: string;
  applicationId: number;
  fieldKey: string;
}

const MAX_FAILURES_IN_HEADER = 50;

const PROFILE_FIELDS: StaticFieldDefinition[] = [
  { key: "name", label: { en: "Name", es: "Nombre", gl: "Nome" } },
  { key: "surname", label: { en: "Last name", es: "Apellidos", gl: "Apelidos" } },
  { key: "email", label: { en: "Email", es: "Correo electrónico", gl: "Correo electrónico" } },
  { key: "dni", label: { en: "DNI", es: "DNI", gl: "DNI" } },
  {
    key: "shirt_size",
    label: { en: "Shirt size", es: "Talla de camiseta", gl: "Talla de camiseta" },
  },
  {
    key: "food_intolerances",
    label: {
      en: "Food intolerances",
      es: "Intolerancias alimentarias",
      gl: "Intolerancias alimentarias",
    },
  },
  {
    key: "food_intolerance_notes",
    label: {
      en: "Food intolerance notes",
      es: "Notas de intolerancias alimentarias",
      gl: "Notas de intolerancias alimentarias",
    },
  },
  {
    key: "dietary_data_state",
    label: {
      en: "Dietary data state",
      es: "Estado de datos alimentarios",
      gl: "Estado dos datos alimentarios",
    },
  },
  { key: "language", label: { en: "Language", es: "Idioma", gl: "Idioma" } },
  { key: "notes", label: { en: "Profile notes", es: "Notas del perfil", gl: "Notas do perfil" } },
];

const METADATA_FIELDS: StaticFieldDefinition[] = [
  { key: "response_id", label: { en: "Response ID", es: "ID de respuesta", gl: "ID da resposta" } },
  { key: "user_id", label: { en: "User ID", es: "ID de usuario", gl: "ID de usuario" } },
  {
    key: "application_id",
    label: { en: "Application ID", es: "ID de application", gl: "ID da application" },
  },
  { key: "application_name", label: { en: "Application", es: "Application", gl: "Application" } },
  {
    key: "application_granted_role_name",
    label: { en: "Granted role", es: "Rol concedido", gl: "Rol concedido" },
  },
  { key: "status", label: { en: "Status", es: "Estado", gl: "Estado" } },
  { key: "created_at", label: { en: "Created at", es: "Creada el", gl: "Creada o" } },
  { key: "submitted_at", label: { en: "Submitted at", es: "Enviada el", gl: "Enviada o" } },
  {
    key: "decision_sent_at",
    label: { en: "Decision sent at", es: "Decisión enviada el", gl: "Decisión enviada o" },
  },
  { key: "confirmed_at", label: { en: "Confirmed at", es: "Confirmada el", gl: "Confirmada o" } },
  { key: "declined_at", label: { en: "Declined at", es: "Renuncia el", gl: "Renuncia o" } },
  {
    key: "staff_notes",
    label: { en: "Staff notes", es: "Notas del equipo", gl: "Notas do equipo" },
  },
  {
    key: "review_avg_score",
    label: { en: "Grade", es: "Nota", gl: "Nota" },
  },
];

interface ApplicationExportField {
  source: "profile" | "metadata" | "answer";
  key: string;
  application_id?: number;
}

interface ApplicationExportRequest {
  statuses: ApplicationExportStatus[];
  fields: ApplicationExportField[];
  application_ids?: number[];
  documents: ExportDocumentScope;
  language: ExportLanguage;
  response_ids?: number[];
  exclude_personal_data: boolean;
}

/** Profile/metadata columns that identify a person; refused when exporting without personal data. */
const PERSONAL_DATA_FIELDS = new Set([
  "profile:name",
  "profile:surname",
  "profile:email",
  "profile:dni",
  "profile:food_intolerance_notes",
  "profile:notes",
  "metadata:staff_notes",
]);

function asTemplate(value: unknown): TemplateField[] {
  return Array.isArray(value) ? (value as TemplateField[]) : [];
}

function pickText(text: LocalizedText, language: ExportLanguage): string {
  return text[language] || text.es || text.en || text.gl;
}

function safeSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9._@+-]+/g, "_").replace(/^\.+$/, "_");
}

function fileNameFromKey(key: string): string {
  return key.split("/").pop() || "upload";
}

function responseTemplate(row: ApplicationExportRow): TemplateField[] {
  return asTemplate(row.response_template);
}

function fieldFromResponse(row: ApplicationExportRow, field: NormalizedField) {
  const snapshot = responseTemplate(row);
  const current = snapshot.find((candidate) => candidate.key === field.key) ?? field.definition;
  if (row.application_id !== field.applicationId || !field.previousKeys?.length) return current;

  const previous = field.previousKeys
    .map((key) => snapshot.find((candidate) => candidate.key === key))
    .find((candidate) => candidate && Object.hasOwn(row.responses, candidate.key));

  // File sharing and option labels are tied to the submitted form snapshot.
  if (previous?.kind === "file" || !Object.hasOwn(row.responses, field.key)) {
    return previous ?? current;
  }
  return current;
}

function hasSponsorConsent(row: ApplicationExportRow, fieldKey: string): boolean {
  return row.responses[sponsorShareKey(fieldKey)] === true;
}

type RowValue = (row: ApplicationExportRow) => unknown;

const PROFILE_VALUES: Record<string, RowValue> = {
  name: (row) => row.name,
  surname: (row) => row.surname,
  email: (row) => row.email,
  dni: (row) => row.dni,
  shirt_size: (row) => row.shirt_size,
  food_intolerances: (row) =>
    [row.food_intolerances, row.food_intolerance_notes].filter(Boolean).join(", "),
  food_intolerance_notes: (row) => row.food_intolerance_notes,
  dietary_data_state: (row) => row.dietary_data_state,
  language: (row) => row.language,
  notes: (row) => row.user_notes,
};

const METADATA_VALUES: Record<string, RowValue> = {
  response_id: (row) => row.response_id,
  user_id: (row) => row.user_id,
  application_id: (row) => row.application_id,
  application_name: (row) => row.application_name,
  application_granted_role_name: (row) => row.application_granted_role_name,
  status: (row) => row.status,
  created_at: (row) => row.created_at,
  submitted_at: (row) => row.submitted_at,
  decision_sent_at: (row) => row.decision_sent_at,
  confirmed_at: (row) => row.confirmed_at,
  declined_at: (row) => row.declined_at,
  staff_notes: (row) => row.staff_notes,
  review_avg_score: (row) =>
    row.review_avg_score === null ? "" : Math.round(row.review_avg_score * 100) / 100,
};

const fieldValueForProfile = (row: ApplicationExportRow, key: string): unknown =>
  Object.hasOwn(PROFILE_VALUES, key) ? PROFILE_VALUES[key]?.(row) : "";

const fieldValueForMetadata = (row: ApplicationExportRow, key: string): unknown =>
  Object.hasOwn(METADATA_VALUES, key) ? METADATA_VALUES[key]?.(row) : "";

function optionLabel(field: TemplateField, value: unknown, language: ExportLanguage): string {
  const values = Array.isArray(value) ? value : [value];
  return values
    .map((item) => {
      const option = (field.options ?? []).find((candidate) => candidate.value === String(item));
      return option ? pickText(option.label, language) : String(item ?? "");
    })
    .filter(Boolean)
    .join(", ");
}

function libraryId(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value > 0) return value;
  if (typeof value === "string" && /^\d+$/.test(value)) {
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  }
  return null;
}

/** "A Coruña, A Coruña, España" from the structured city answer (H11). */
function cityText(value: unknown): string {
  if (typeof value !== "object" || value === null) return String(value);
  const { city, province, country } = value as Record<string, unknown>;
  return [city, province, country].filter((part) => typeof part === "string" && part).join(", ");
}

function formatFileAnswer(
  row: ApplicationExportRow,
  field: TemplateField,
  value: unknown,
  documents: ExportDocumentScope,
): string {
  if (typeof value !== "string") return "";
  const sharedWithoutConsent =
    documents === "shared" &&
    (!field.shareable_with_sponsors || !hasSponsorConsent(row, field.key));
  return sharedWithoutConsent ? "" : fileNameFromKey(value);
}

function formatLibraryAnswer(
  field: TemplateField,
  value: unknown,
  libraryValues: LibraryValues,
): string {
  const id = libraryId(value);
  if (id === null) return String(value);
  const names = field.kind === "university" ? libraryValues.universities : libraryValues.degrees;
  return names.get(id) ?? String(value);
}

interface AnswerContext {
  row: ApplicationExportRow;
  field: TemplateField;
  value: unknown;
  language: ExportLanguage;
  documents: ExportDocumentScope;
  libraryValues: LibraryValues;
}

const plainAnswer = (value: unknown): unknown =>
  typeof value === "object" ? JSON.stringify(value) : value;

const CHECKBOX_LABELS: Record<ExportLanguage, { yes: string; no: string }> = {
  en: { yes: "Yes", no: "No" },
  es: { yes: "Sí", no: "No" },
  gl: { yes: "Si", no: "Non" },
};

const optionAnswer = (c: AnswerContext) => optionLabel(c.field, c.value, c.language);
const libraryAnswer = (c: AnswerContext) => formatLibraryAnswer(c.field, c.value, c.libraryValues);

const ANSWER_FORMATTERS: Partial<Record<TemplateField["kind"], (c: AnswerContext) => unknown>> = {
  file: (c) => formatFileAnswer(c.row, c.field, c.value, c.documents),
  select: optionAnswer,
  multiselect: optionAnswer,
  university: libraryAnswer,
  degree: libraryAnswer,
  city: (c) => cityText(c.value),
  checkbox: (c) =>
    typeof c.value === "boolean"
      ? CHECKBOX_LABELS[c.language][c.value ? "yes" : "no"]
      : plainAnswer(c.value),
};

function formatAnswer(
  row: ApplicationExportRow,
  field: TemplateField,
  language: ExportLanguage,
  documents: ExportDocumentScope,
  libraryValues: LibraryValues,
): unknown {
  const value = row.responses[field.key];
  if (value === null || value === undefined) return "";
  const format = ANSWER_FORMATTERS[field.kind];
  return format
    ? format({ row, field, value, language, documents, libraryValues })
    : plainAnswer(value);
}

async function loadLibraryValues(
  rows: ApplicationExportRow[],
  fields: NormalizedField[],
): Promise<LibraryValues> {
  const universityIds = new Set<number>();
  const degreeIds = new Set<number>();

  for (const row of rows) {
    for (const field of fields) {
      if (field.source !== "answer") continue;
      const definition = fieldFromResponse(row, field);
      if (!definition) continue;
      const id = libraryId(row.responses[definition.key]);
      if (id === null) continue;
      if (definition.kind === "university") universityIds.add(id);
      if (definition.kind === "degree") degreeIds.add(id);
    }
  }

  const [universities, degrees] = await Promise.all([
    universityIds.size
      ? pool.query<{ id: number; name: string }>(
          "SELECT id, name FROM universities WHERE id = ANY($1::integer[])",
          [[...universityIds]],
        )
      : Promise.resolve({ rows: [] as Array<{ id: number; name: string }> }),
    degreeIds.size
      ? pool.query<{ id: number; name: string }>(
          "SELECT id, name FROM university_degrees WHERE id = ANY($1::integer[])",
          [[...degreeIds]],
        )
      : Promise.resolve({ rows: [] as Array<{ id: number; name: string }> }),
  ]);

  return {
    universities: new Map(universities.rows.map(({ id, name }) => [id, name])),
    degrees: new Map(degrees.rows.map(({ id, name }) => [id, name])),
  };
}

type FormSnapshot = { version: number; fields: TemplateField[] };
type RenameEvent = {
  entity_id: string;
  version: string;
  changes: Array<{ from: string; to: string }>;
};

async function readFormHistory(ids: number[]) {
  const [{ rows: versions }, { rows: renames }] = await Promise.all([
    pool.query<{ application_id: number; version: number; template: unknown }>(
      `SELECT application_id, version, template
         FROM application_form_versions
        WHERE application_id = ANY($1::integer[])
        ORDER BY application_id, version DESC`,
      [ids],
    ),
    pool.query<RenameEvent>(
      `SELECT entity_id, "after" ->> 'formVersion' AS version,
              "after" -> 'fieldRenames' AS changes
         FROM audit_log
        WHERE entity_type = 'application' AND action = 'updated'
          AND entity_id = ANY($1::text[])
          AND jsonb_typeof("after" -> 'fieldRenames') = 'array'
        ORDER BY id DESC`,
      [ids.map(String)],
    ),
  ]);
  return { versions, renames };
}

/** Historical versions contribute fields the current template no longer has. */
function indexFormSnapshots(
  byId: Map<number, ApplicationDefinition>,
  versions: Array<{ application_id: number; version: number; template: unknown }>,
): Map<number, FormSnapshot[]> {
  const snapshots = new Map<number, FormSnapshot[]>();
  for (const version of versions) {
    const definition = byId.get(version.application_id);
    if (!definition) continue;
    const fields = asTemplate(version.template);
    const history = snapshots.get(definition.id) ?? [];
    history.push({ version: version.version, fields });
    snapshots.set(definition.id, history);
    for (const field of fields) {
      if (!definition.fields.has(field.key)) definition.fields.set(field.key, field);
    }
  }
  return snapshots;
}

/** A reused key can represent a different question, so such a rename keeps both columns. */
function keyWasReused(
  history: FormSnapshot[],
  oldField: TemplateField,
  newField: TemplateField,
  version: number,
): boolean {
  return history.some((snapshot) =>
    snapshot.fields.some(
      ({ key }) =>
        (key === oldField.key && snapshot.version >= version) ||
        (key === newField.key && snapshot.version < version),
    ),
  );
}

function resolveRename(
  event: RenameEvent,
  change: { from: string; to: string } | undefined,
  removed: TemplateField[],
  added: TemplateField[],
): { oldField?: TemplateField; newField?: TemplateField } {
  // H56: older audits redacted the pair. A single recorded rename can
  // still be resolved when the snapshots have exactly one removed and added key.
  const canResolveRedacted =
    event.changes.length === 1 &&
    removed.length === 1 &&
    added.length === 1 &&
    change?.from === "[private]" &&
    change?.to === "[private]";
  return canResolveRedacted
    ? { oldField: removed[0], newField: added[0] }
    : {
        oldField: removed.find(({ key }) => key === change?.from),
        newField: added.find(({ key }) => key === change?.to),
      };
}

function applyRenameEvent(
  definition: ApplicationDefinition,
  history: FormSnapshot[],
  event: RenameEvent,
): void {
  const version = Number(event.version);
  const before = history.find((snapshot) => snapshot.version === version - 1)?.fields;
  const after = history.find((snapshot) => snapshot.version === version)?.fields;
  if (!before || !after) return;
  const removed = before.filter((old) => !after.some(({ key }) => key === old.key));
  const added = after.filter((next) => !before.some(({ key }) => key === next.key));
  for (const change of event.changes) {
    const { oldField, newField } = resolveRename(event, change, removed, added);
    if (!oldField || !newField || oldField.kind !== newField.kind) continue;
    if (keyWasReused(history, oldField, newField, version)) continue;
    definition.aliases.set(oldField.key, definition.aliases.get(newField.key) ?? newField.key);
  }
}

async function loadApplicationDefinitions(
  applicationIds?: number[],
): Promise<ApplicationDefinition[]> {
  const { rows: applications } = await pool.query<{ id: number; name: string; template: unknown }>(
    `SELECT id, name, template FROM applications
      WHERE ($1::integer[] IS NULL OR id = ANY($1))
        AND event_key = current_edition()
      ORDER BY id`,
    [applicationIds ?? null],
  );
  const definitions = applications.map((application) => ({
    id: application.id,
    name: application.name,
    fields: new Map(asTemplate(application.template).map((field) => [field.key, field])),
    aliases: new Map<string, string>(),
  }));
  const byId = new Map(definitions.map((definition) => [definition.id, definition]));

  const { versions, renames } = await readFormHistory(definitions.map(({ id }) => id));
  const snapshots = indexFormSnapshots(byId, versions);
  for (const event of renames) {
    const definition = byId.get(Number(event.entity_id));
    const history = snapshots.get(Number(event.entity_id));
    if (definition && history) applyRenameEvent(definition, history, event);
  }
  return definitions;
}

function catalogField(field: TemplateField): CatalogField {
  return {
    key: field.key,
    label: field.label,
    kind: field.kind,
    ...(field.shareable_with_sponsors !== undefined
      ? { shareable_with_sponsors: field.shareable_with_sponsors }
      : {}),
  };
}

function normalizeStaticField(
  requested: ApplicationExportField,
  catalog: StaticFieldDefinition[],
  source: "Profile" | "Metadata",
): NormalizedField {
  if (requested.application_id !== undefined) {
    throw new BadRequestError(`${source} fields cannot include an application_id`);
  }
  const definition = catalog.find((field) => field.key === requested.key);
  if (!definition) {
    throw new BadRequestError(`Unknown ${source.toLowerCase()} field '${requested.key}'`);
  }
  return { ...requested, label: definition.label, header: requested.key };
}

function normalizeAnswerField(
  requested: ApplicationExportField,
  applicationById: Map<number, ApplicationDefinition>,
): NormalizedField {
  if (requested.application_id === undefined) {
    throw new BadRequestError("Answer fields require an application_id");
  }
  const application = applicationById.get(requested.application_id);
  const definition = application?.fields.get(requested.key);
  if (!application || !definition) {
    throw new BadRequestError(
      `Unknown answer field '${requested.key}' for application ${requested.application_id}`,
    );
  }
  return {
    ...requested,
    applicationId: application.id,
    applicationName: application.name,
    label: definition.label,
    definition,
    previousKeys: [...application.aliases]
      .filter(([, canonical]) => canonical === requested.key)
      .map(([previous]) => previous),
    header: requested.key,
  };
}

function normalizeRequestedField(
  requested: ApplicationExportField,
  applicationById: Map<number, ApplicationDefinition>,
): NormalizedField {
  if (requested.source === "profile") {
    return normalizeStaticField(requested, PROFILE_FIELDS, "Profile");
  }
  if (requested.source === "metadata") {
    return normalizeStaticField(requested, METADATA_FIELDS, "Metadata");
  }
  return normalizeAnswerField(requested, applicationById);
}

function normalizeFields(
  requestedFields: ApplicationExportField[],
  applications: ApplicationDefinition[],
): NormalizedField[] {
  const seen = new Set<string>();
  const applicationById = new Map(applications.map((application) => [application.id, application]));

  const fields = requestedFields.map((requested) => {
    const identifier = `${requested.source}:${requested.application_id ?? ""}:${requested.key}`;
    if (seen.has(identifier)) throw new BadRequestError("Export fields cannot be duplicated");
    seen.add(identifier);
    return normalizeRequestedField(requested, applicationById);
  });

  const counts = new Map<string, number>();
  return fields.map((field) => {
    const count = (counts.get(field.header) ?? 0) + 1;
    counts.set(field.header, count);
    return count === 1 ? field : { ...field, header: `${field.header} (${count})` };
  });
}

async function loadApplicationRows(
  statuses: readonly string[],
  language: ExportLanguage,
  applicationIds?: number[],
  responseIds?: number[],
): Promise<ApplicationExportRow[]> {
  const { rows } = await pool.query<ApplicationExportRow>(
    `SELECT r.id AS response_id,
            r.user_id,
            r.application_id,
            app.name AS application_name,
            (SELECT role_name.name
               FROM application_grants_roles agr
               JOIN roles role_name ON role_name.id = agr.role_id AND role_name.deleted_at IS NULL
              WHERE agr.application_id = app.id
              ORDER BY role_name.position DESC
              LIMIT 1) AS application_granted_role_name,
            u.name,
            u.surname,
            u.email,
            u.dni,
            u.shirt_size,
            COALESCE((SELECT string_agg(
                              COALESCE(fi.label ->> $2, fi.label ->> 'en'),
                              ', ' ORDER BY fi.id)
                        FROM unnest(u.food_intolerances) AS intolerance(id)
                        JOIN food_intolerances fi ON fi.id = intolerance.id), '') AS food_intolerances,
            u.food_intolerance_notes,
            u.dietary_data_state,
            u.language,
            u.notes AS user_notes,
            fv.template AS response_template,
            r.status,
            r.responses,
            u.notes AS staff_notes,
            r.created_at,
            r.submitted_at,
            r.decision_sent_at,
            r.confirmed_at,
            r.declined_at,
            (SELECT avg(ar.score)::float
               FROM applicant_reviews ar
              WHERE ar.response_id = r.id AND ar.score IS NOT NULL) AS review_avg_score
       FROM application_responses r
       JOIN applications app ON app.id = r.application_id
       JOIN application_form_versions fv ON fv.id = r.application_form_version_id
       JOIN users u ON u.id = r.user_id
      WHERE r.status = ANY($1::app_response_status[])
        AND ($3::integer[] IS NULL OR r.application_id = ANY($3))
        AND ($4::integer[] IS NULL OR r.id = ANY($4))
        AND app.event_key = current_edition()
        AND u.account_state = 'active'
        AND u.anonymized_at IS NULL
        AND u.is_test_account = false
      ORDER BY r.id`,
    [statuses, language, applicationIds ?? null, responseIds ?? null],
  );
  return rows;
}

async function buildRows(
  rows: ApplicationExportRow[],
  fields: NormalizedField[],
  language: ExportLanguage,
  documents: ExportDocumentScope,
): Promise<unknown[][]> {
  const libraryValues = await loadLibraryValues(rows, fields);
  return rows.map((row) =>
    fields.map((field) => {
      if (field.source === "profile") return fieldValueForProfile(row, field.key);
      if (field.source === "metadata") return fieldValueForMetadata(row, field.key);
      const definition = fieldFromResponse(row, field);
      return definition ? formatAnswer(row, definition, language, documents, libraryValues) : "";
    }),
  );
}

function documentCandidate(
  row: ApplicationExportRow,
  field: TemplateField,
  fileKey: string,
  anonymous: boolean,
): DocumentCandidate {
  const originalName = safeSegment(fileNameFromKey(fileKey));
  // Uploaded file names often carry the applicant's name, so they are dropped too.
  const extension = originalName.includes(".") ? `.${originalName.split(".").pop()}` : "";
  const archivePath = anonymous
    ? `documents/application-${row.application_id}/${row.response_id}/` +
      `${safeSegment(field.key)}${safeSegment(extension)}`
    : `documents/application-${row.application_id}/` +
      `${row.response_id}-${safeSegment(row.email)}/` +
      `${safeSegment(field.key)}-${originalName}`;
  return {
    fileKey,
    responseId: row.response_id,
    userId: row.user_id,
    email: row.email,
    applicationId: row.application_id,
    fieldKey: field.key,
    archivePath,
  };
}

function sharedWithConsent(row: ApplicationExportRow, field: TemplateField): boolean {
  return Boolean(field.shareable_with_sponsors) && hasSponsorConsent(row, field.key);
}

function documentsForRows(
  rows: ApplicationExportRow[],
  scope: Exclude<ExportDocumentScope, "none">,
  anonymous: boolean,
): DocumentCandidate[] {
  const candidates: DocumentCandidate[] = [];
  for (const row of rows) {
    for (const field of responseTemplate(row)) {
      if (field.kind !== "file") continue;
      if (scope === "shared" && !sharedWithConsent(row, field)) continue;
      const fileKey = row.responses[field.key];
      if (typeof fileKey !== "string" || fileKey.length === 0) continue;
      candidates.push(documentCandidate(row, field, fileKey, anonymous));
    }
  }
  return candidates;
}

function validateExportRequest(body: ApplicationExportRequest) {
  const uniqueStatuses = [...new Set(body.statuses)];
  if (uniqueStatuses.length !== body.statuses.length) {
    throw new BadRequestError("Export statuses cannot be duplicated");
  }
  // Keep this check close to the route so a future schema change cannot
  // silently widen the SQL enum cast below.
  if (uniqueStatuses.some((status) => !APPLICATION_EXPORT_STATUSES.includes(status))) {
    throw new BadRequestError("Unknown application response status");
  }
  const applicationIds = body.application_ids && [...new Set(body.application_ids)];
  if (applicationIds && applicationIds.length !== body.application_ids?.length) {
    throw new BadRequestError("Application selections cannot be duplicated");
  }
  const responseIds = body.response_ids && [...new Set(body.response_ids)];
  if (body.exclude_personal_data) assertNoPersonalDataFields(body.fields);
  return { uniqueStatuses, applicationIds, responseIds };
}

function assertNoPersonalDataFields(fields: ApplicationExportField[]): void {
  const personal = fields.find((field) => PERSONAL_DATA_FIELDS.has(`${field.source}:${field.key}`));
  if (personal) {
    throw new BadRequestError(
      `Field '${personal.key}' holds personal data and cannot be exported without personal data`,
    );
  }
}

async function partitionReadableDocuments(documents: DocumentCandidate[]) {
  const readableDocuments: DocumentCandidate[] = [];
  const failures: ExportFailure[] = [];
  for (const document of documents) {
    if (await objectExists(document.fileKey)) {
      readableDocuments.push(document);
    } else {
      failures.push({
        responseId: document.responseId,
        userId: document.userId,
        email: document.email,
        applicationId: document.applicationId,
        fieldKey: document.fieldKey,
      });
    }
  }
  return { readableDocuments, failures };
}

async function appendDocuments(
  archive: ZipArchive,
  documents: DocumentCandidate[],
  log: FastifyBaseLogger,
): Promise<void> {
  for (const document of documents) {
    try {
      const object = await getObject(document.fileKey);
      if (object.Body)
        // Uploads are already compressed formats (PDF, images): storing them
        // skips a pointless level-9 deflate that dominates large exports.
        archive.append(object.Body as Readable, { name: document.archivePath, store: true });
    } catch (error) {
      log.warn(
        { error, fileKey: document.fileKey, responseId: document.responseId },
        "application-batch-export: skipped a file that could not be read",
      );
    }
  }
}

/** H56: configurable multi-application export. The response CSV is selected
 *  column-by-column and the optional documents folder applies the same
 *  applicant-consent rule as the per-field file export. */
export function registerApplicationBatchExportRoutes(app: FastifyInstance): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/api/exports/applications/catalog",
    {
      preHandler: requireCapability(CAPABILITIES.EXPORTS_RUN),
      config: routeAccess({ kind: "capability", capability: CAPABILITIES.EXPORTS_RUN }),
      schema: {
        summary: "List fields available to the batch application export",
        description:
          "Returns profile fields (the university comes from the university form answer), response metadata, and fields from current and immutable historical form versions. Recorded renames share one column under the latest key. Pass application_id to list one form's columns. The endpoint is gated by exports:run because it exposes the export shape, including fields whose files may be shareable with sponsors (H54/H56).",
        querystring: applicationExportCatalogQuery,
      },
    },
    async (req, reply) => {
      const applicationIds = req.query.application_id ? [req.query.application_id] : undefined;
      const applications = await loadApplicationDefinitions(applicationIds);
      return reply.send({
        profile: PROFILE_FIELDS,
        metadata: METADATA_FIELDS,
        applications: applications.map((application) => ({
          id: application.id,
          name: application.name,
          fields: [...application.fields.values()]
            .filter((field) => !application.aliases.has(field.key))
            .map(catalogField),
        })),
      });
    },
  );

  typed.post(
    "/api/exports/applications.zip",
    {
      preHandler: requireCapability(CAPABILITIES.EXPORTS_RUN),
      config: routeAccess({
        kind: "capability",
        capability: CAPABILITIES.EXPORTS_RUN,
        edition: "global",
      }),
      schema: {
        summary: "Export selected application responses and documents",
        description:
          "Streams a ZIP containing applications.csv with the requested statuses and columns. CSV headers use field keys, with numeric suffixes for repeated keys in selection order. Library-backed university and degree answers are exported as their catalog names, not stored IDs. `response_ids` narrows the export to those responses (the review list's current selection or filter). `exclude_personal_data` refuses name, surname, email, DNI and note columns and names archived files by response id instead of email and original file name; free-text answers are still exported as written. `documents=all` includes every saved file from each response's immutable form snapshot. `documents=shared` includes only file fields marked shareable_with_sponsors where the applicant explicitly consented with the corresponding sponsor-share response value (H13/H14/H54/H56). Missing objects are omitted, audited per response, and reported in x-export-file-failures.",
        body: applicationExportBody,
      },
    },
    async (req, reply) => {
      const body = req.body as ApplicationExportRequest;
      const { uniqueStatuses, applicationIds, responseIds } = validateExportRequest(body);

      const applications = await loadApplicationDefinitions(applicationIds);
      const fields = normalizeFields(body.fields, applications);
      const rows = await loadApplicationRows(
        uniqueStatuses,
        body.language,
        applicationIds,
        responseIds,
      );
      // food_intolerances concatenates the free-text note, which is personal data.
      const exportRows = body.exclude_personal_data
        ? rows.map((row) => ({ ...row, food_intolerance_notes: null }))
        : rows;
      const csvRows = await buildRows(exportRows, fields, body.language, body.documents);
      const headers = fields.map((field) => field.header);

      const documents =
        body.documents === "none"
          ? []
          : documentsForRows(rows, body.documents, body.exclude_personal_data);
      const { readableDocuments, failures } = await partitionReadableDocuments(documents);

      await auditMany(
        pool,
        failures.map((failure) => ({
          actorId: req.userId,
          entityType: "application_response",
          entityId: failure.responseId,
          action: "export_file_unreadable",
          reason: `Field '${failure.fieldKey}' upload missing from storage during batch export`,
        })),
      );
      await audit(pool, {
        actorId: req.userId,
        entityType: "application_batch_export",
        entityId: "applications",
        action: "export",
        after: {
          statuses: uniqueStatuses,
          application_ids: applicationIds,
          fields: body.fields,
          documents: body.documents,
          response_ids: responseIds,
          exclude_personal_data: body.exclude_personal_data,
          response_count: rows.length,
          document_count: readableDocuments.length,
          failed_document_count: failures.length,
        },
      });

      reply.header("content-type", "application/zip");
      reply.header("content-disposition", contentDisposition("applications-export.zip"));
      reply.header("cache-control", "private, no-store");
      if (failures.length > 0) {
        reply.header(
          "x-export-file-failures",
          JSON.stringify({
            total: failures.length,
            items: failures.slice(0, MAX_FAILURES_IN_HEADER),
          }),
        );
      }

      const archive = new ZipArchive({ zlib: { level: 9 } });
      const sent = reply.send(archive);
      try {
        archive.append(toCsv(headers, csvRows), { name: "applications.csv" });
        await appendDocuments(archive, readableDocuments, req.log);
        await archive.finalize();
      } catch (error) {
        req.log.error({ error }, "application-batch-export: failed to finalize the zip");
      }
      return sent;
    },
  );
}
