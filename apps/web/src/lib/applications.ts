"use client";

// H11-H14. The template is validated by `templateFieldSchema` in the API's
// applications/schemas.ts and is distinct from the judging `questionSchema`
// (docs/product/rules.md §2).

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

/**
 * `date` stays renderable for historical templates; authoring it would collect an
 * exact date of birth.
 */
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

/** H16: only project storage accepts photo lists. */
export const PROJECT_BUILDER_FIELD_KINDS = [
  ...BUILDER_FIELD_KINDS,
  "images",
] as const satisfies FieldKind[];

/** The server requires options for these. */
export const OPTION_KINDS: FieldKind[] = ["select", "multiselect"];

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
  /** H12. */
  allowed_file_types?: string[];
  max_file_size_mb?: number;
  /** H56; see sponsorShareKey for the response-key convention. */
  shareable_with_sponsors?: boolean;
  /** #935: at most one per form. */
  profile_cv?: boolean;
  /** H16. */
  project_description?: boolean;
  project_video?: boolean;
  /** Shown as an action link in the judging panel. */
  judging_link?: boolean;
  library_id?: string;
  /** H11: a `FormSection.key`. */
  section_key?: string;
  /** H11: places an ungrouped question. */
  after_section_key?: string;
  /** H11. URLs are auto-linked. */
  help_text?: I18nText;
  placeholder?: I18nText;
  validation?: FieldValidation;
  /** Missing means no retention. */
  retention_mode?: "none" | "anonymous_audit";
  anonymous_audit_dimension?: string | null;
  statistics?: StatisticsConfig;
}

/** H11: enforced server side by the API's applications/schemas.ts. */
const TEXT_VALIDATION_CONDITIONS = ["contains", "not_contains", "email", "url"] as const;
type TextValidationCondition = (typeof TEXT_VALIDATION_CONDITIONS)[number];

export interface FieldValidation {
  min_length?: number;
  max_length?: number;
  pattern?: string;
  /** `contains`/`not_contains` need `text_value`. */
  text_condition?: TextValidationCondition;
  text_value?: string;
  min?: number;
  max?: number;
  min_selected?: number;
  max_selected?: number;
  /** birth_year only. */
  min_age?: number;
  error_message?: I18nText;
}

/** H11. */
export interface FormSection {
  key: string;
  title: I18nText;
  description?: I18nText;
}

export interface ApplicationForm {
  id: number;
  name: string;
  /** H8: derived from `grants_role_ids`, so it cannot drift from what the form grants. */
  granted_role_name: string | null;
  template: TemplateField[];
  sections: FormSection[];
  current_form_version: number;
  description: string | null;
  open_at: string | null;
  close_at: string | null;
  capacity: number | null;
  confirmation_window_hours: number;
  /** H12. */
  ask_shirt_size: boolean;
  ask_food_intolerances: boolean;
  /** H11: a waitlist form has no place to apply for. */
  waitlist_enabled: boolean;
  /** H13: every answer stays reachable. */
  review_hidden_fields?: string[];
  /** H8: granted with the ticket on confirmation. */
  grants_role_ids: number[];
  /** H8: editing grants_role_ids is not retroactive for confirmed responses. */
  has_confirmed_responses: boolean;
  /** H8: only on `GET /api/applications/:id`. */
  roles_kept_on_delete?: { id: number; name: string; people: number }[];
  created_at: string;
}

export interface ResponseRow {
  decision_wave?: number | null;
  id: number;
  user_id: number;
  name: string | null;
  first_name?: string | null;
  last_name?: string | null;
  email: string;
  /** H12. */
  shirt_size: string | null;
  food_intolerances: number[];
  food_intolerance_notes: string | null;
  status: string;
  waitlist_origin?: "direct" | "staff" | null;
  responses: Record<string, unknown>;
  staff_notes: string | null;
  /** H14. */
  rejection_reason?: string | null;
  /** H14: sending returns the response as a draft. */
  return_on_send?: boolean;
  /** H13: newest first. */
  previous_rejections?: PreviousRejection[];
  /** The rejection reason is written in this language. */
  user_language?: string | null;
  submitted_at: string | null;
  decision_sent_at: string | null;
  confirmation_expires_at: string | null;
  confirmed_at: string | null;
  declined_at: string | null;
  /** pg avg() arrives as a numeric string. */
  avg_score: number | string | null;
  review_count: number;
  /** H13: only the caller's own review, unless a manager explicitly reveals all. Newest first. */
  reviews: ReviewEntry[];
}

export interface PreviousRejection {
  reason: string | null;
  notified: boolean;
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

export function grantedRoleNameLabel(roleName: string | null | undefined, t: Translate): string {
  return roleName ?? t("roleUnassigned");
}

/** H45/H47: event zone. */
export const toLocalInput = (iso: string | null | undefined): string =>
  toDatetimeLocal(iso ?? null);

export const fromLocalInput = fromDatetimeLocal;

export function fmtScore(avg: number | string | null): string {
  if (avg === null || avg === undefined || avg === "") return "";
  const n = Number(avg);
  return Number.isFinite(n) ? n.toFixed(1) : "";
}

// Mirrors the API's isWindowOpen for display only.

export function windowState(
  form: ApplicationForm,
  t: Translate,
  now = new Date(),
): { label: string; tone: Tone; exception: boolean } {
  if (form.open_at && new Date(form.open_at) > now)
    return { label: t("dataStatusScheduled"), tone: "info", exception: true };
  if (form.close_at && new Date(form.close_at) <= now)
    return { label: t("windowClosed"), tone: "neutral", exception: false };
  // H11: an open form in waitlist mode holds no places.
  if (form.waitlist_enabled) return { label: t("windowWaitlist"), tone: "info", exception: true };
  return { label: t("windowOpen"), tone: "success", exception: false };
}
