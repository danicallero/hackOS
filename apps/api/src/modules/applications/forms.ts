import { LOGISTICS_SECTION_KEY } from "@hackos/shared/applications";
import type pg from "pg";

import type { Queryable } from "../../db/pool.js";

import { pool } from "../../db/pool.js";

import { NotFoundError } from "../../runtime/errors.js";

import type { FormSection, TemplateField } from "./schemas.js";

import type { ApplicationRow } from "./types.js";

/** Only values whose submitted definition says `anonymous_audit` are retained. */
export function normalizeTemplateForStorage(template: TemplateField[]): TemplateField[] {
  return template.map((field) => ({
    ...field,
    retention_mode: field.retention_mode ?? "none",
  }));
}

/** Never includes response values. */
export function anonymousRetentionConfiguration(template: TemplateField[]) {
  return normalizeTemplateForStorage(template)
    .filter((field) => field.retention_mode === "anonymous_audit")
    .map((field) => ({
      key: field.key,
      kind: field.kind,
      dimension: field.anonymous_audit_dimension ?? null,
    }));
}

export interface ApplicationFormVersion {
  id: number | string;
  application_id: number;
  version: number;
  template: TemplateField[];
  sections: FormSection[];
}

/**
 * Responses point at their own immutable version; callers never repair one against the mutable form.
 */
export async function ensureApplicationFormVersion(
  client: pg.PoolClient,
  app: Pick<ApplicationRow, "id" | "template" | "sections" | "current_form_version">,
  createdBy: number | null = null,
): Promise<ApplicationFormVersion> {
  const version = Number(app.current_form_version ?? 1);
  const existing = await client.query<ApplicationFormVersion>(
    `SELECT id, application_id, version, template, sections
       FROM application_form_versions
      WHERE application_id = $1 AND version = $2`,
    [app.id, version],
  );
  if (existing.rows[0]) return existing.rows[0];

  await client.query(
    `INSERT INTO application_form_versions
       (application_id, version, template, sections, created_by)
     VALUES ($1, $2, $3::jsonb, $4::jsonb, $5)
     ON CONFLICT (application_id, version) DO NOTHING`,
    [
      app.id,
      version,
      JSON.stringify(normalizeTemplateForStorage(app.template ?? [])),
      JSON.stringify(app.sections ?? []),
      createdBy,
    ],
  );
  const { rows } = await client.query<ApplicationFormVersion>(
    `SELECT id, application_id, version, template, sections
       FROM application_form_versions
      WHERE application_id = $1 AND version = $2`,
    [app.id, version],
  );
  if (!rows[0]) throw new Error("Application form version could not be created");
  return rows[0];
}

async function getApplication(db: Queryable, id: number): Promise<ApplicationRow | undefined> {
  const { rows } = await db.query(
    `SELECT * FROM applications WHERE id = $1 AND event_key = current_edition()`,
    [id],
  );
  return rows[0];
}

export async function requireApplication(db: Queryable, id: number): Promise<ApplicationRow> {
  const app = await getApplication(db, id);
  if (!app) throw new NotFoundError("Application not found");
  return app;
}

/** H11: applies to a new draft. */
export function isWindowOpen(app: ApplicationRow, now = new Date()): boolean {
  if (app.open_at && app.open_at > now) return false;
  if (app.close_at && app.close_at <= now) return false;
  return true;
}

// H12

/** Templates differ in key casing; null keeps the prior value through COALESCE. */
export function extractDni(responses: Record<string, unknown>): string | null {
  for (const [key, value] of Object.entries(responses)) {
    if (key.toLowerCase() !== "dni") continue;
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return null;
}

/**
 * Drafts may hold dietary answers so applicants can resume, but no submitted or staff-edited
 * response JSON may keep a copy: they live on the user row.
 */
export function stripDietaryResponses(responses: Record<string, unknown>): Record<string, unknown> {
  const sanitized = { ...responses };
  delete sanitized.food_intolerances;
  delete sanitized.food_intolerance_notes;
  return sanitized;
}

/** H12 */
async function readShirtSizes(): Promise<string[]> {
  const { rows } = await pool.query(`SELECT shirt_sizes FROM event_config WHERE id = 1`);
  return rows[0]?.shirt_sizes ?? ["XS", "S", "M", "L", "XL", "XXL"];
}

function shirtSizeField(sizes: string[]): TemplateField {
  return {
    key: "shirt_size",
    label: { en: "T-shirt size", es: "Talla de camiseta", gl: "Talla de camiseta" },
    kind: "select",
    required: true,
    options: sizes.map((s) => ({ value: s, label: { en: s, es: s, gl: s } })),
    section_key: LOGISTICS_SECTION_KEY,
  };
}

async function augmentTemplate(
  askShirtSize: boolean,
  template: TemplateField[],
): Promise<TemplateField[]> {
  if (!askShirtSize) return template;
  if (template.some((f) => f.key === "shirt_size")) return template;
  return [...template, shirtSizeField(await readShirtSizes())];
}

const FOOD_NOTES_FIELD: TemplateField = {
  key: "food_intolerance_notes",
  label: { en: "Dietary notes", es: "Notas dietéticas", gl: "Notas dietéticas" },
  kind: "textarea",
  required: false,
  section_key: LOGISTICS_SECTION_KEY,
};

export async function enrichTemplate(
  app: Pick<ApplicationRow, "ask_shirt_size" | "ask_food_intolerances">,
  template: TemplateField[],
): Promise<TemplateField[]> {
  let enriched = await augmentTemplate(app.ask_shirt_size, template);
  if (app.ask_food_intolerances && !enriched.some((f) => f.key === "food_intolerances")) {
    const { rows } = await pool.query(`SELECT id, label FROM food_intolerances ORDER BY id`);
    const intolerances: TemplateField = {
      key: "food_intolerances",
      label: {
        en: "Dietary restrictions",
        es: "Restricciones dietéticas",
        gl: "Restricións dietéticas",
      },
      kind: "multiselect",
      required: false,
      options: rows.map((r: { id: number; label: { en: string; es?: string; gl?: string } }) => ({
        value: String(r.id),
        label: {
          en: r.label.en,
          es: r.label.es || r.label.en,
          gl: r.label.gl || r.label.es || r.label.en,
        },
      })),
      section_key: LOGISTICS_SECTION_KEY,
    };
    enriched = [...enriched, intolerances, FOOD_NOTES_FIELD];
  }
  return enriched;
}

// H12

const PRIVACY_NOTICE_EN =
  "Your dietary restrictions are stored only to plan meals for participants who confirm their spot.";

const PRIVACY_NOTICE: Record<string, string> = {
  en: PRIVACY_NOTICE_EN,
  es: "Tus restricciones alimenticias se guardan solo para planificar las comidas de quienes confirman su plaza.",
  gl: "As túas restricións alimenticias gárdanse só para planificar as comidas de quen confirma a súa praza.",
};

export function privacyNotice(language: string | null | undefined): string {
  return PRIVACY_NOTICE[language ?? "en"] ?? PRIVACY_NOTICE_EN;
}

/**
 * Invited participants bypass the application window, to write (H10) and to read a closed form, and
 * auto-confirm on submit. An invite counts only for `eventKey`, so a past edition's invitee goes
 * through review in the next one. The claim token carries no edition: it is attributed by the
 * invite-sourced role assigned in that edition or, for a roleless invite, by being redeemed while
 * that edition existed and was not closed.
 */
export async function isInvitedParticipant(
  client: Queryable,
  userId: number,
  eventKey?: string,
): Promise<boolean> {
  const { rows } = await client.query(
    `WITH ed AS (SELECT event_key, created_at, closed_at FROM editions
                  WHERE event_key = COALESCE($2::text, current_edition()))
     SELECT 1 FROM email_verification_tokens t, ed
      WHERE t.user_id = $1 AND t.type = 'account_claim' AND t.kind = 'participant'
        AND t.used_at IS NOT NULL
        AND (
          EXISTS (SELECT 1 FROM user_roles ur
                   WHERE ur.user_id = $1 AND ur.source = 'invite' AND ur.event_key = ed.event_key)
          OR (t.used_at >= ed.created_at AND (ed.closed_at IS NULL OR t.used_at <= ed.closed_at))
        )
      LIMIT 1`,
    [userId, eventKey ?? null],
  );
  return rows.length > 0;
}
