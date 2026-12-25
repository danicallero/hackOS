// H12-H15: applicant view only; it calls the applicant endpoints, never the admin ones.

import { ApiError } from "@/lib/api";
import type { FormSection, TemplateField } from "@/lib/applications";
import type { Translate } from "@/lib/i18n";

export interface PublicForm {
  id: number;
  /** H10: the caller holds a permit to submit outside the window. */
  late_grant?: boolean;
  name: string;
  /** H8: the form's highest-position granted role. */
  granted_role_name: string | null;
  template: TemplateField[];
  sections: FormSection[];
  description: string | null;
  open_at: string | null;
  close_at: string | null;
  capacity: number | null;
  confirmation_window_hours: number;
  ask_shirt_size: boolean;
  ask_food_intolerances: boolean;
  /** H11 */
  waitlist_enabled: boolean;
  created_at: string;
}

export interface MyResponseSummary {
  id: number;
  application_id: number;
  application_name: string;
  status: string;
  submitted_at: string | null;
  can_delete_draft: boolean;
  /** H12: a draft whose window ended, so it can no longer be submitted. */
  closed?: boolean;
}

/** `status` is masked: accepted/rejected read as "review" until the decision is sent. */
export interface MyResponseDetail {
  can_delete_draft?: boolean;
  id: number;
  user_id: number;
  application_id: number;
  status: string;
  responses: Record<string, unknown>;
  decision_sent_at: string | null;
  /** Only present once a rejection has been sent. */
  rejection_reason?: string | null;
  confirmation_expires_at: string | null;
  confirmed_at: string | null;
  declined_at: string | null;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
  application_name?: string;
  application_description?: string | null;
  open_at?: string | null;
  close_at?: string | null;
  ask_shirt_size?: boolean;
  ask_food_intolerances?: boolean;
  shirt_size?: string | null;
  food_intolerances?: number[];
  food_intolerance_notes?: string | null;
  allow_resubmit_after_close?: boolean;
  auto_accept_on_resubmit?: boolean;
  /** Immutable form snapshot the response is validated against. */
  template?: TemplateField[];
  sections?: FormSection[];
}

/** Profile data seeds only open forms. */
export function seedApplicationValues(
  response: MyResponseDetail | null,
  form: Pick<PublicForm, "ask_shirt_size" | "ask_food_intolerances" | "template"> | null,
  profile: {
    shirtSize?: string | null;
    foodIntolerances?: number[];
    foodIntoleranceNotes?: string | null;
    dni?: string | null;
  } | null,
): Record<string, unknown> {
  const values: Record<string, unknown> = { ...(response?.responses ?? {}) };
  if (values.shirt_size == null) {
    const responseSize = response?.ask_shirt_size ? response.shirt_size : null;
    const profileSize = form?.ask_shirt_size ? profile?.shirtSize : null;
    if (responseSize != null) values.shirt_size = responseSize;
    else if (profileSize) values.shirt_size = profileSize;
  }
  if (values.food_intolerances == null) {
    const responseIntolerances = response?.ask_food_intolerances
      ? response.food_intolerances
      : null;
    if (responseIntolerances != null) {
      values.food_intolerances = responseIntolerances.map(String);
    } else if (form?.ask_food_intolerances && profile?.foodIntolerances?.length) {
      values.food_intolerances = profile.foodIntolerances.map(String);
    }
  }
  if (values.food_intolerance_notes == null) {
    const responseNotes = response?.ask_food_intolerances ? response.food_intolerance_notes : null;
    if (responseNotes != null) values.food_intolerance_notes = responseNotes;
    else if (form?.ask_food_intolerances && profile?.foodIntoleranceNotes) {
      values.food_intolerance_notes = profile.foodIntoleranceNotes;
    }
  }
  const dniField = form?.template.find((field) => field.key.trim().toLowerCase() === "dni");
  if (dniField && values[dniField.key] == null && profile?.dni) {
    values[dniField.key] = profile.dni;
  }
  return values;
}

export type FieldValue =
  | string
  | number
  | boolean
  | string[]
  | { city: string; province: string; country: string }
  | null
  | undefined;

export function isConfirmationExpiredError(error: unknown): boolean {
  if (!(error instanceof ApiError) || !error.details || typeof error.details !== "object") {
    return false;
  }
  const details = error.details as { code?: unknown; expired?: unknown };
  return details.code === "confirmation_expired" || details.expired === true;
}

export type ActionError = {
  message: string;
  cause: unknown;
  action: "save" | "submit" | "confirm" | "decline" | "withdraw";
};

export type MutationKey = { responseId: number; status: string; key: string };

/** H12: the API re-validates and stays the source of truth. */
export function missingRequiredFields(
  template: TemplateField[],
  values: Record<string, unknown>,
): string[] {
  return template
    .filter((f) => f.required)
    .filter((f) => {
      const v = values[f.key];
      return (
        v === undefined ||
        v === null ||
        (typeof v === "string" && v.trim() === "") ||
        (Array.isArray(v) && v.length === 0) ||
        (f.kind === "checkbox" && v !== true)
      );
    })
    .map((f) => f.key);
}

export function statusLabel(status: string, t: Translate): string {
  const map: Record<string, string> = {
    draft: t("dataStatusDraft"),
    review: t("dataStatusReview"),
    waitlist: t("waitlist"),
    accepted: t("statusAccepted"),
    confirmed: t("confirmed"),
    rejected: t("statusNotSelected"),
    declined: t("declined"),
    expired: t("dataStatusExpired"),
  };
  return map[status] ?? t("unknownStatus");
}
