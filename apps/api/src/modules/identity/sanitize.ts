import type pg from "pg";

import type { TemplateField } from "../applications/schemas.js";

import type { AnonymousAuditField, AnonymousAuditValue, UserRemovalRow } from "./types.js";

type AuditIdentity = Pick<UserRemovalRow, "email" | "name" | "surname" | "dni"> & {
  historicalEmails?: readonly string[];
};

function firstResponseValue(responses: Record<string, unknown>, key: string): unknown {
  if (Object.hasOwn(responses, key)) return responses[key];
  const wanted = key.toLowerCase();
  const found = Object.entries(responses).find(([candidate]) => candidate.toLowerCase() === wanted);
  return found?.[1];
}

function textValue(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value).trim();
  return text.length > 0 ? text.slice(0, maxLength) : null;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Application answers are user-controlled. Even when an administrator has
 * explicitly opted a field into anonymous audit retention, direct identity
 * tokens are rejected from string values. A false positive drops one optional
 * audit value; a false negative would create a new identity copy (H54).
 */
function safeDemographicText(
  value: unknown,
  maxLength: number,
  user: AuditIdentity,
): string | null {
  const text = textValue(value, maxLength);
  if (!text) return null;
  const folded = text.normalize("NFKC").toLocaleLowerCase();
  const directTokens = [user.email, user.dni, ...(user.historicalEmails ?? [])]
    .filter((token): token is string => typeof token === "string" && token.trim().length >= 3)
    .map((token) => token.normalize("NFKC").toLocaleLowerCase());
  if (directTokens.some((token) => folded.includes(token))) return null;

  const nameTokens = [user.name, user.surname]
    .filter((token): token is string => typeof token === "string" && token.trim().length >= 3)
    .map((token) => escapeRegExp(token.normalize("NFKC").toLocaleLowerCase().trim()));
  if (
    nameTokens.some((token) =>
      new RegExp(`(?:^|[^\\p{L}\\p{N}])${token}(?=$|[^\\p{L}\\p{N}])`, "u").test(folded),
    )
  ) {
    return null;
  }
  if (
    /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(text) ||
    /\b(?:https?:\/\/|www\.)\S+/i.test(text) ||
    /(?:^|[^\d])\+?\d[\d\s().-]{6,}\d(?:$|[^\d])/.test(text)
  ) {
    return null;
  }
  return text;
}

function numericValue(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "string" && /^\d{1,4}$/.test(value.trim())) return Number(value);
  return null;
}

function ageFromDate(value: unknown, asOf: Date): number | null {
  const text = textValue(value, 40);
  if (!text) return null;
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return null;
  let age = asOf.getUTCFullYear() - date.getUTCFullYear();
  const beforeBirthday =
    asOf.getUTCMonth() < date.getUTCMonth() ||
    (asOf.getUTCMonth() === date.getUTCMonth() && asOf.getUTCDate() < date.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age >= 0 && age <= 150 ? age : null;
}

/** A birth year intentionally has no day/month precision. Age therefore uses
 * the event year, matching the aggregate application-statistics transform. */
function ageFromBirthYear(value: unknown, asOf: Date): number | null {
  const year = numericValue(value);
  if (year == null) return null;
  const age = asOf.getUTCFullYear() - year;
  return age >= 0 && age <= 150 ? age : null;
}

async function applicationUniversityValue(
  client: pg.PoolClient,
  value: unknown,
  identity: AuditIdentity,
  cachedNames: Map<number, string | null>,
): Promise<string | null> {
  const id = numericValue(value);
  if (id != null) {
    if (!cachedNames.has(id)) {
      const { rows } = await client.query<{ name: string }>(
        `SELECT name FROM universities WHERE id = $1`,
        [id],
      );
      cachedNames.set(id, rows[0]?.name ?? null);
    }
    // Do not retain an unresolved directory key as if it were the required
    // university value. It is an internal identifier, not an audit label.
    return safeDemographicText(cachedNames.get(id), 200, identity);
  }
  return safeDemographicText(value, 200, identity);
}

/** Plausible integer ranges for numeric answers that feed a demographic dimension. */
const NUMBER_RANGES: Record<string, { min: number; max: number }> = {
  age: { min: 0, max: 150 },
  graduation_year: { min: 1900, max: 2200 },
};

function inDimensionRange(value: number, dimension: string | null): boolean {
  const range = dimension ? NUMBER_RANGES[dimension] : undefined;
  if (!range) return true;
  return Number.isInteger(value) && value >= range.min && value <= range.max;
}

function sanitizeNumber(value: number, dimension: string | null): number | null {
  if (!Number.isFinite(value)) return null;
  return inDimensionRange(value, dimension) ? value : null;
}

function sanitizeNumberText(value: string, dimension: string | null): number | null {
  const number = numericValue(value);
  return number != null && inDimensionRange(number, dimension) ? number : null;
}

const MAX_LIST_ITEMS = 100;

function sanitizeListItem(
  item: unknown,
  identity: AuditIdentity,
): string | number | boolean | null {
  if (typeof item === "boolean") return item;
  if (typeof item === "number") return Number.isFinite(item) ? item : null;
  if (typeof item === "string") return safeDemographicText(item, 200, identity);
  return null;
}

function sanitizeList(
  items: unknown[],
  identity: AuditIdentity,
): Array<string | number | boolean> | null {
  const sanitized = items
    .slice(0, MAX_LIST_ITEMS)
    .map((item) => sanitizeListItem(item, identity))
    .filter((item): item is string | number | boolean => item != null);
  return sanitized.length > 0 ? sanitized : null;
}

function sanitizeText(
  field: TemplateField,
  value: string,
  dimension: string | null,
  identity: AuditIdentity,
): AnonymousAuditValue | null {
  if (field.kind === "number") return sanitizeNumberText(value, dimension);
  return safeDemographicText(value, field.kind === "textarea" ? 4000 : 500, identity);
}

async function sanitizeAnonymousAuditValue(
  client: pg.PoolClient,
  field: TemplateField,
  value: unknown,
  identity: AuditIdentity,
  universityNames: Map<number, string | null>,
  asOf: Date,
): Promise<AnonymousAuditValue | null> {
  // Personal files are never copied into the permanent anonymous dataset,
  // even if a future admin accidentally enables retention on a file field.
  if (field.kind === "file" || field.kind === "images") return null;

  if (field.kind === "university") {
    return applicationUniversityValue(client, value, identity, universityNames);
  }
  return sanitizeScalarOrList(field, value, identity, asOf);
}

function sanitizeScalarOrList(
  field: TemplateField,
  value: unknown,
  identity: AuditIdentity,
  asOf: Date,
): AnonymousAuditValue | null {
  const dimension = field.anonymous_audit_dimension ?? null;
  if (dimension === "age" && field.kind === "date") return ageFromDate(value, asOf);
  if (dimension === "age" && field.kind === "birth_year") return ageFromBirthYear(value, asOf);

  if (typeof value === "number") return sanitizeNumber(value, dimension);
  if (typeof value === "boolean") return value;
  if (typeof value === "string") return sanitizeText(field, value, dimension, identity);
  if (Array.isArray(value)) return sanitizeList(value, identity);
  return null;
}

/** The snapshot's fields an administrator explicitly opted into anonymous audit retention. */
function retainedTemplateFields(template: unknown): TemplateField[] {
  if (!Array.isArray(template)) return [];
  return template.filter(
    (candidate): candidate is TemplateField =>
      candidate != null &&
      typeof candidate === "object" &&
      typeof candidate.key === "string" &&
      candidate.key !== "" &&
      candidate.retention_mode === "anonymous_audit",
  );
}

/**
 * Copy only explicitly retained fields from the immutable form snapshot tied
 * to each submitted response. Missing answers are skipped; no current mutable
 * form, label, or hardcoded demographic list participates in this decision.
 */
export async function extractAnonymousAuditFields(
  client: pg.PoolClient,
  user: UserRemovalRow,
): Promise<AnonymousAuditField[]> {
  // Email changes are intentionally retained only in this transient table so
  // cleanup can find legacy denormalized copies. They are also identity
  // tokens: an old address must not be copied into a supposedly anonymous
  // demographic answer after the current users.email has changed (H54).
  const { rows: historicalEmailRows } = await client.query<{ email: string }>(
    `SELECT email FROM user_email_history WHERE user_id = $1`,
    [user.id],
  );
  const identity = {
    ...user,
    historicalEmails: historicalEmailRows.map((row) => row.email),
  };
  const universityNames = new Map<number, string | null>();

  const { rows } = await client.query<{
    responses: Record<string, unknown>;
    application_id: number;
    form_version: number;
    template: unknown;
  }>(
    `SELECT ar.responses, ar.application_id, fv.version AS form_version, fv.template
       FROM application_responses ar
       JOIN application_form_versions fv ON fv.id = ar.application_form_version_id
      WHERE ar.user_id = $1
        AND ar.status <> 'draft'
      ORDER BY ar.id`,
    [user.id],
  );
  const asOf = new Date();
  const retained: AnonymousAuditField[] = [];
  for (const row of rows) {
    for (const field of retainedTemplateFields(row.template)) {
      const value = firstResponseValue(row.responses ?? {}, field.key);
      if (value === undefined || value === null) continue;
      const sanitized = await sanitizeAnonymousAuditValue(
        client,
        field,
        value,
        identity,
        universityNames,
        asOf,
      );
      if (sanitized == null) continue;
      retained.push({
        applicationId: row.application_id,
        applicationFormVersion: row.form_version,
        fieldKey: field.key,
        dimension:
          typeof field.anonymous_audit_dimension === "string"
            ? field.anonymous_audit_dimension
            : null,
        fieldKind: field.kind,
        value: sanitized,
      });
    }
  }
  return retained;
}
