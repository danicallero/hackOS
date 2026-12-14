import { sponsorShareKey } from "@hackos/shared/applications";
import { FIELD_ERROR_REASONS } from "@hackos/shared/error-reasons";
import {
  isSimpleEmail,
  isSimpleUrl,
  MAX_IMAGES_PER_FIELD,
  type TemplateField,
} from "@hackos/shared/forms";
import { normalizePhone } from "@hackos/shared/phone";
import { canonicalCityAnswer } from "@hackos/shared/places";
import { BadRequestError } from "./errors.js";

/**
 * Form-answer validation (H11, H12, H19, H56), shared by applications and
 * projects. Pure: no database, workflow or worker imports, so any domain can
 * validate against a form template without loading another domain's service.
 */

function isEmpty(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

/** Birth years describe living applicants; keep the accepted age range realistic. */
const MAXIMUM_BIRTH_AGE = 120;

function minimumBirthYear(now = new Date()): number {
  return now.getFullYear() - MAXIMUM_BIRTH_AGE;
}

// Legacy `details.fields` messages → stable `details.fieldReasons` (#996).
const FIELD_ERROR_REASON_BY_MESSAGE = {
  required: FIELD_ERROR_REASONS.REQUIRED,
  "invalid option": FIELD_ERROR_REASONS.INVALID_OPTION,
  "must be a number": FIELD_ERROR_REASONS.MUST_BE_NUMBER,
  "must be a birth year": FIELD_ERROR_REASONS.MUST_BE_BIRTH_YEAR,
  "too young": FIELD_ERROR_REASONS.BIRTH_YEAR_TOO_RECENT,
  "must be a phone number": FIELD_ERROR_REASONS.MUST_BE_PHONE,
  "must be a boolean": FIELD_ERROR_REASONS.MUST_BE_BOOLEAN,
  "must be an array": FIELD_ERROR_REASONS.MUST_BE_ARRAY,
  "must be a string": FIELD_ERROR_REASONS.MUST_BE_STRING,
  "must be a university id": FIELD_ERROR_REASONS.MUST_BE_UNIVERSITY_ID,
  "must be a degree id": FIELD_ERROR_REASONS.MUST_BE_DEGREE_ID,
  "must include city, province, and country": FIELD_ERROR_REASONS.MUST_BE_CITY,
  "too short": FIELD_ERROR_REASONS.TOO_SHORT,
  "too long": FIELD_ERROR_REASONS.TOO_LONG,
  "invalid format": FIELD_ERROR_REASONS.INVALID_FORMAT,
  "too small": FIELD_ERROR_REASONS.TOO_SMALL,
  "too large": FIELD_ERROR_REASONS.TOO_LARGE,
  "too few selected": FIELD_ERROR_REASONS.TOO_FEW_SELECTED,
  "too many selected": FIELD_ERROR_REASONS.TOO_MANY_SELECTED,
  "must contain text": FIELD_ERROR_REASONS.MUST_CONTAIN_TEXT,
  "must not contain text": FIELD_ERROR_REASONS.MUST_NOT_CONTAIN_TEXT,
  "invalid email": FIELD_ERROR_REASONS.INVALID_EMAIL,
  "invalid url": FIELD_ERROR_REASONS.INVALID_URL,
  "must be a list of images": FIELD_ERROR_REASONS.MUST_BE_IMAGE_LIST,
  "too many images": FIELD_ERROR_REASONS.TOO_MANY_IMAGES,
} as const;

type FieldErrorMessage = keyof typeof FIELD_ERROR_REASON_BY_MESSAGE;

/** Templates saved before the pattern was checked may hold one that does not compile. */
function matchesPattern(pattern: string, value: string): boolean {
  try {
    return new RegExp(pattern).test(value);
  } catch (error) {
    if (error instanceof SyntaxError) return false;
    throw error;
  }
}

type FieldValidation = NonNullable<TemplateField["validation"]>;
type ValueCheck = (v: FieldValidation, value: string) => FieldErrorMessage | null;

function textLengthError(v: FieldValidation, value: string): FieldErrorMessage | null {
  if (v.min_length !== undefined && value.length < v.min_length) return "too short";
  if (v.max_length !== undefined && value.length > v.max_length) return "too long";
  return null;
}

const TEXT_CONDITION_CHECKS: Record<string, ValueCheck> = {
  contains: (v, value) =>
    v.text_value && !value.includes(v.text_value) ? "must contain text" : null,
  not_contains: (v, value) =>
    v.text_value && value.includes(v.text_value) ? "must not contain text" : null,
  email: (_v, value) => (isSimpleEmail(value) ? null : "invalid email"),
  url: (_v, value) => (isSimpleUrl(value) ? null : "invalid url"),
};

function textRuleError(v: FieldValidation, value: string): FieldErrorMessage | null {
  const lengthError = textLengthError(v, value);
  if (lengthError) return lengthError;
  const conditionError = v.text_condition
    ? (TEXT_CONDITION_CHECKS[v.text_condition]?.(v, value) ?? null)
    : null;
  if (conditionError) return conditionError;
  if (v.pattern !== undefined && !matchesPattern(v.pattern, value)) return "invalid format";
  return null;
}

function numberRuleError(v: FieldValidation, value: number): FieldErrorMessage | null {
  if (v.min !== undefined && value < v.min) return "too small";
  if (v.max !== undefined && value > v.max) return "too large";
  return null;
}

function birthYearRuleError(v: FieldValidation, value: number): FieldErrorMessage | null {
  if (v.min_age !== undefined && value > new Date().getFullYear() - v.min_age) return "too young";
  return null;
}

function selectionCountError(v: FieldValidation, value: unknown[]): FieldErrorMessage | null {
  if (v.min_selected !== undefined && value.length < v.min_selected) return "too few selected";
  if (v.max_selected !== undefined && value.length > v.max_selected) return "too many selected";
  return null;
}

/**
 * Builder-defined validation rules (H11) on top of the kind-shape check —
 * length/pattern for text, min/max for number, selection count for
 * multiselect. `field.validation`'s sub-fields not relevant to `field.kind`
 * are ignored rather than erroring, so switching kind mid-edit is harmless.
 * Only called once the value has already passed its kind-shape check, so the
 * type narrowing below (string/number/array) is safe.
 */
function checkFieldValidation(field: TemplateField, value: unknown): FieldErrorMessage | null {
  const v = field.validation;
  if (!v) return null;
  if ((field.kind === "text" || field.kind === "textarea") && typeof value === "string") {
    return textRuleError(v, value);
  }
  if (typeof value === "number") {
    if (field.kind === "number") return numberRuleError(v, value);
    if (field.kind === "birth_year") return birthYearRuleError(v, value);
  }
  if (field.kind === "multiselect" && Array.isArray(value)) return selectionCountError(v, value);
  return null;
}

type KindCheck = (field: TemplateField, value: unknown) => FieldErrorMessage | null;

function isNumericId(value: unknown): boolean {
  return typeof value === "number" || (typeof value === "string" && /^\d+$/.test(value));
}

function hasText(value: unknown): boolean {
  return typeof value === "string" && value.trim() !== "";
}

function isValidBirthYear(value: unknown): boolean {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= minimumBirthYear() &&
    value <= new Date().getFullYear()
  );
}

function isCityAnswer(value: unknown): boolean {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const location = value as Record<string, unknown>;
  return hasText(location.city) && hasText(location.province) && hasText(location.country);
}

function allowedOptionError(field: TemplateField, values: unknown[]): FieldErrorMessage | null {
  const allowed = new Set((field.options ?? []).map((o) => o.value));
  return values.some((v) => !allowed.has(String(v))) ? "invalid option" : null;
}

function checkboxError(field: TemplateField, value: unknown): FieldErrorMessage | null {
  if (typeof value !== "boolean") return "must be a boolean";
  return field.required && value !== true ? "required" : null;
}

function imagesError(value: unknown): FieldErrorMessage | null {
  if (!Array.isArray(value) || value.some((key) => typeof key !== "string")) {
    return "must be a list of images";
  }
  return value.length > MAX_IMAGES_PER_FIELD ? "too many images" : null;
}

function isLibraryList(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.every((item) => typeof item === "string" && item.trim() && item.length <= 200)
  );
}

const KIND_CHECKS = new Map<string, KindCheck>([
  ["number", (_f, value) => (typeof value === "number" ? null : "must be a number")],
  [
    "phone",
    (_f, value) =>
      typeof value === "string" && normalizePhone(value) !== null ? null : "must be a phone number",
  ],
  ["birth_year", (_f, value) => (isValidBirthYear(value) ? null : "must be a birth year")],
  ["checkbox", checkboxError],
  ["library", (_f, value) => (isLibraryList(value) ? null : "must be an array")],
  [
    "multiselect",
    (f, value) => (Array.isArray(value) ? allowedOptionError(f, value) : "must be an array"),
  ],
  ["select", (f, value) => allowedOptionError(f, [value])],
  ["file", (_f, value) => (typeof value === "string" ? null : "must be a string")],
  ["images", (_f, value) => imagesError(value)],
  // The value is a shared-library id. The picker sends a number, but accept a
  // numeric string too (legacy rows / staff edits) so a valid id is never
  // rejected on a type technicality.
  ["university", (_f, value) => (isNumericId(value) ? null : "must be a university id")],
  ["degree", (_f, value) => (isNumericId(value) ? null : "must be a degree id")],
  // A city answer is deliberately structured so city/province/country survive
  // separately for exports and application review.
  [
    "city",
    (_f, value) => (isCityAnswer(value) ? null : "must include city, province, and country"),
  ],
]);

const checkStringKind: KindCheck = (_f, value) =>
  typeof value === "string" ? null : "must be a string";

/** First failure for one non-empty answer: kind shape (H11), then builder rules. */
function fieldAnswerError(field: TemplateField, value: unknown): FieldErrorMessage | null {
  const shapeError = (KIND_CHECKS.get(field.kind) ?? checkStringKind)(field, value);
  return shapeError ?? checkFieldValidation(field, value);
}

/**
 * H56: an applicant's consent to share a file with sponsors is optional,
 * never required, and only meaningful on a field the organizer marked so.
 */
function sponsorShareError(
  field: TemplateField,
  responses: Record<string, unknown>,
): FieldErrorMessage | null {
  if (field.kind !== "file" || !field.shareable_with_sponsors) return null;
  const shared = responses[sponsorShareKey(field.key)];
  return shared !== undefined && typeof shared !== "boolean" ? "must be a boolean" : null;
}

function collectResponseErrors(
  template: TemplateField[],
  responses: Record<string, unknown>,
): Record<string, FieldErrorMessage> {
  const errors: Record<string, FieldErrorMessage> = {};
  for (const field of template) {
    const value = responses[field.key];
    if (isEmpty(value)) {
      if (field.required) errors[field.key] = "required";
      continue;
    }
    const answerError = fieldAnswerError(field, value);
    if (answerError) errors[field.key] = answerError;
    const shareError = sponsorShareError(field, responses);
    if (shareError) errors[sponsorShareKey(field.key)] = shareError;
  }
  return errors;
}

/**
 * Validate a response object against the form template. Required fields are
 * only enforced here (called at submit, never while drafting — H12). Also
 * type-checks each provided value against its field kind.
 */
export function validateResponses(
  template: TemplateField[],
  responses: Record<string, unknown>,
): void {
  const errors = collectResponseErrors(template, responses);
  if (Object.keys(errors).length === 0) return;
  throw new BadRequestError("Response fails template validation", {
    fields: errors,
    fieldReasons: Object.fromEntries(
      Object.entries(errors).map(([key, message]) => [key, FIELD_ERROR_REASON_BY_MESSAGE[message]]),
    ),
  });
}

/**
 * H11/H27: city answers are stored in one canonical spelling ("España", not
 * "Spain"; "Cataluña", not "Catalonia"), whatever language the picker or its
 * geocoder answered in, so review, exports and statistics group them together.
 * Any {city, province, country} answer is a city answer; nothing else changes.
 */
export function canonicalCityAnswers(responses: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(responses).map(([key, value]) => {
      const answer = value as Record<string, unknown> | null;
      return typeof answer === "object" &&
        answer !== null &&
        !Array.isArray(answer) &&
        typeof answer.city === "string" &&
        typeof answer.province === "string" &&
        typeof answer.country === "string"
        ? [
            key,
            {
              ...answer,
              ...canonicalCityAnswer({
                city: answer.city,
                province: answer.province,
                country: answer.country,
              }),
            },
          ]
        : [key, value];
    }),
  );
}
