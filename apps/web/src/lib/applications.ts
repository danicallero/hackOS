"use client";

// Applications module — shared types & helpers (H11–H14).
//
// The application `template` is a form schema validated server-side by
// `templateFieldSchema` (apps/api/src/modules/applications/schemas.ts): an
// ordered array of fields the client renders dynamically. This is DISTINCT
// from the judging panel `questionSchema` in @hackos/shared/questions — the
// applications form uses FIELD_KINDS below and i18n labels {en,es,gl}
// (plan/07 §2).

import type { StatisticsVisualization } from "@hackos/shared/forms";
import type { InternalDecisionWaveCount } from "@hackos/shared/statistics";
import { fromDatetimeLocal, toDatetimeLocal } from "@/lib/datetime";
import type { Translate } from "@/lib/i18n";
import type { Tone } from "@/lib/tones";
import type { I18nText } from "@/lib/types";

export type { I18nText };

export const FIELD_KINDS = [
  "text",
  "textarea",
  "select",
  "multiselect",
  "checkbox",
  "birth_year",
  "date",
  "number",
  "phone",
  "file",
  "university",
  "degree",
  "city",
  "images",
  "library",
] as const;
export type FieldKind = (typeof FIELD_KINDS)[number];

/** Date fields remain renderable for historical templates, but collecting an
 * exact date of birth is no longer offered when authoring a form. */
export const BUILDER_FIELD_KINDS = [
  "text",
  "textarea",
  "select",
  "multiselect",
  "checkbox",
  "birth_year",
  "number",
  "phone",
  "file",
  "university",
  "degree",
  "city",
  "library",
] as const satisfies FieldKind[];

/** H16: the project form adds photo lists, which only project storage accepts. */
export const PROJECT_BUILDER_FIELD_KINDS = [
  ...BUILDER_FIELD_KINDS,
  "images",
] as const satisfies FieldKind[];

/** Kinds that require a non-empty options array (server refine). */
export const OPTION_KINDS: FieldKind[] = ["select", "multiselect"];

/** Kind that carries upload restrictions (allowed_file_types, max_file_size_mb). */
export const FILE_KIND: FieldKind = "file";

export interface FieldOption {
  value: string;
  label: I18nText;
}

interface StatisticsConfig {
  enabled: boolean;
  label?: I18nText;
  visualization?: StatisticsVisualization;
  aggregation?: "count" | "sum" | "average";
  transformation?: "none" | "age" | "study_level";
  program_years?: number;
}

export interface TemplateField {
  key: string;
  label: I18nText;
  kind: FieldKind;
  required: boolean;
  options?: FieldOption[];
  /** For kind "file": allowed extensions (".pdf") and size cap in MB (H12). */
  allowed_file_types?: string[];
  max_file_size_mb?: number;
  /** For kind "file": lets the applicant consent to sharing this upload with
   *  sponsors (H56); see sponsorShareKey for the response-key convention. */
  shareable_with_sponsors?: boolean;
  /** #935: this file is the applicant's public-profile CV; at most one per form. */
  profile_cv?: boolean;
  /** Project form only (H16): this answer is the project's description. */
  project_description?: boolean;
  project_video?: boolean;
  /** Project form only: shown as an action link in the judging panel. */
  judging_link?: boolean;
  library_id?: string;
  /** Groups this field under a `FormSection.key` (H11 form builder sections). */
  section_key?: string;
  /** Ungrouped question placed after this section (H11). */
  after_section_key?: string;
  /** Small helper text shown under the field (H11), e.g. a privacy note or
   *  formatting hint. Plain text; URLs are auto-linked on render. */
  help_text?: I18nText;
  /** Placeholder shown inside the empty input, for kinds the applicant types
   *  into (text/textarea/number). Falls back to a generic string. */
  placeholder?: I18nText;
  validation?: FieldValidation;
  /** Explicit permanent-retention policy; missing means no retention. */
  retention_mode?: "none" | "anonymous_audit";
  /** Optional open semantic slug for anonymous-audit reporting. */
  anonymous_audit_dimension?: string | null;
  /** Configuration for this question's aggregate statistics panel. */
  statistics?: StatisticsConfig;
}

/** Response-validation rules (H11) — which sub-fields apply depends on the
 *  field's kind (text/textarea: length + pattern; number: min/max;
 *  multiselect: selection count). See `apps/api/.../schemas.ts` for the
 *  matching server-side enforcement. */
const TEXT_VALIDATION_CONDITIONS = ["contains", "not_contains", "email", "url"] as const;
type TextValidationCondition = (typeof TEXT_VALIDATION_CONDITIONS)[number];

export interface FieldValidation {
  min_length?: number;
  max_length?: number;
  pattern?: string;
  /** text/textarea only: needs `text_value` for contains/not_contains;
   *  email/url check the value's own shape instead. */
  text_condition?: TextValidationCondition;
  text_value?: string;
  min?: number;
  max?: number;
  min_selected?: number;
  max_selected?: number;
  /** birth_year only: reject applicants younger than this many years. */
  min_age?: number;
  error_message?: I18nText;
}

/** A named group of template fields (H11): title + optional description,
 *  rendered as a header above its member fields in the builder/applicant form. */
export interface FormSection {
  key: string;
  title: I18nText;
  description?: I18nText;
}

export interface ApplicationForm {
  id: number;
  name: string;
  /** H8: name of the form's highest-position granted role, or null
   *  if it grants none — derived live from `grants_role_ids` so it can never
   *  drift from what the form actually grants. Replaces the retired static
   *  `type` field. */
  granted_role_name: string | null;
  template: TemplateField[];
  sections: FormSection[];
  /** Immutable snapshot used by newly-created drafts/submissions. */
  current_form_version: number;
  description: string | null;
  open_at: string | null;
  close_at: string | null;
  capacity: number | null;
  confirmation_window_hours: number;
  /** Whether this form asks for shirt size / dietary restrictions (H12). */
  ask_shirt_size: boolean;
  ask_food_intolerances: boolean;
  /** H11: staff turned the form into a waitlist: there is no place to apply for. */
  waitlist_enabled: boolean;
  /** Answer keys hidden in the standard review view; every answer stays reachable (H13). */
  review_hidden_fields?: string[];
  /** Roles granted alongside ticket issuance when a response is confirmed (H8). */
  grants_role_ids: number[];
  /** Whether any response to this form has ever reached "confirmed" (H8) —
   *  editing grants_role_ids is not retroactive for those responses. */
  has_confirmed_responses: boolean;
  created_at: string;
}

/** A response as returned by GET /api/applications/:id/responses (review list). */
export interface ResponseRow {
  decision_wave?: number | null;
  id: number;
  user_id: number;
  name: string | null;
  first_name?: string | null;
  last_name?: string | null;
  email: string;
  /** Logistics shirt size, from the user row (H12). */
  shirt_size: string | null;
  /** Food intolerance ids, from the user row. */
  food_intolerances: number[];
  /** Free-text dietary notes, from the user row. */
  food_intolerance_notes: string | null;
  status: string;
  waitlist_origin?: "direct" | "staff" | null;
  responses: Record<string, unknown>;
  staff_notes: string | null;
  /** Reason recorded with a rejection (H14); visible to reviewers. */
  rejection_reason?: string | null;
  /** H14: this unsent rejection returns the response as a draft when sent. */
  return_on_send?: boolean;
  /** H13: rejections it went through before coming back as a draft, newest first. */
  previous_rejections?: PreviousRejection[];
  /** Applicant language; the rejection reason is written in it. */
  user_language?: string | null;
  submitted_at: string | null;
  decision_sent_at: string | null;
  confirmation_expires_at: string | null;
  confirmed_at: string | null;
  declined_at: string | null;
  /** pg avg() arrives as a numeric string or null. */
  avg_score: number | string | null;
  review_count: number;
  /** The caller's own score/notes (H13), or every reviewer's rows for a
   *  manager's explicit reveal; newest first. */
  reviews: ReviewEntry[];
}

export interface PreviousRejection {
  reason: string | null;
  /** The applicant was told about it. */
  notified: boolean;
  /** It invited the applicant to resubmit (reject-and-return). */
  returned: boolean;
  rejected_by_name: string | null;
  rejected_at: string;
}

export interface ReviewEntry {
  author_id: number;
  author_name: string | null;
  score: number | null;
  notes: string | null;
  updated_at: string;
}

/** Application overview from POST /api/statistics/query (subset we render). */
export interface ApplicationStats {
  application: {
    id: number;
    name: string;
    granted_role_name: string | null;
    capacity: number | null;
  };
  counts_by_status?: Record<string, number>;
  internal_decisions_by_wave?: InternalDecisionWaveCount[];
  draft_count?: number;
}

// ── granted-role display (H8) ─────────────────────────────────────────────────

/** Label for a form's `granted_role_name` (see ApplicationForm doc). Replaces the retired static `type` field's display. */
export function grantedRoleNameLabel(roleName: string | null | undefined, t: Translate): string {
  return roleName ?? t("roleUnassigned");
}

// ── datetime-local <-> ISO helpers ────────────────────────────────────────────

/** ISO string (from the API) -> event-zone value for a datetime input (H45/H47). */
export const toLocalInput = (iso: string | null | undefined): string =>
  toDatetimeLocal(iso ?? null);

/** Event-zone datetime input value -> ISO string (UTC) or null when blank. */
export const fromLocalInput = fromDatetimeLocal;

/** avg_score may be a numeric string; render to 1 decimal or a dash. */
export function fmtScore(avg: number | string | null): string {
  if (avg === null || avg === undefined || avg === "") return "—";
  const n = Number(avg);
  return Number.isFinite(n) ? n.toFixed(1) : "—";
}

// ── window state (mirrors service.isWindowOpen for display only) ──────────────

export function windowState(
  form: ApplicationForm,
  t: Translate,
  now = new Date(),
): { label: string; tone: Tone } {
  if (form.open_at && new Date(form.open_at) > now)
    return { label: t("dataStatusScheduled"), tone: "info" };
  if (form.close_at && new Date(form.close_at) <= now)
    return { label: t("windowClosed"), tone: "neutral" };
  // H11: an open form in waitlist mode holds no places, so it reads as a waitlist.
  if (form.waitlist_enabled) return { label: t("windowWaitlist"), tone: "info" };
  return { label: t("windowOpen"), tone: "success" };
}
