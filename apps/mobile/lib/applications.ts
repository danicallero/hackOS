import type { ApplicationDecision } from "@hackos/shared/application-workflow";
import type { FormSection, TemplateField } from "@hackos/shared/forms";
import { useCallback } from "react";
import { apiFetch } from "@/lib/api";
import { formatEventTime } from "@/lib/event-time";
import { jsonBody } from "@/lib/json-body";
import type { ProjectFile } from "@/lib/projects";
import { useFocusedRead } from "@/lib/use-focused-read";

/** `status` is masked: an unsent decision reads as "review" (H14). */
export interface MyApplicationSummary {
  id: number;
  application_id: number;
  application_name: string;
  status: string;
  submitted_at: string | null;
  closed: boolean;
}

interface ApplicantDetails {
  shirt_size: string | null;
  food_intolerances: number[];
  food_intolerance_notes: string | null;
}

export interface MyApplication extends ApplicantDetails {
  id: number;
  application_name: string;
  status: string;
  responses: Record<string, unknown>;
  submitted_at: string | null;
  close_at: string | null;
  confirmation_expires_at: string | null;
  rejection_reason: string | null;
  allow_resubmit_after_close: boolean;
  template: TemplateField[];
  sections: FormSection[];
}

export interface ApplicationFormSummary {
  id: number;
  name: string;
}

export interface PersonApplication {
  id: number;
  application_name: string;
  status: string;
  submitted_at: string | null;
}

/** H13 */
export interface MyReview {
  score: number | null;
  notes: string | null;
}

export interface AuthoredReview extends MyReview {
  author_id: number;
  author_name: string;
  photo_url?: string | null;
}

export interface ApplicationListEntry {
  id: number;
  user_id: number;
  photo_url: string | null;
  name: string | null;
  email: string;
  status: string;
  return_on_send: boolean;
  submitted_at: string | null;
  avg_score: number | string | null;
  reviews: AuthoredReview[];
}

export interface ApplicationReview {
  response: {
    id: number;
    user_id: number;
    status: string;
    return_on_send: boolean;
    rejection_reason: string | null;
    responses: Record<string, unknown>;
    submitted_at: string | null;
  };
  user: ApplicantDetails & { name: string | null; email: string; photo_url: string | null };
  application: {
    name: string;
    template: TemplateField[];
    sections: FormSection[];
    ask_shirt_size: boolean;
    ask_food_intolerances: boolean;
    review_hidden_fields: string[];
  };
  /** Everyone's for who manages applications; for the rest, only their own. */
  reviews: AuthoredReview[];
  avg_score: number | null;
}

/** H12: size and diet live in the profile, and the form shows them as two more answers. */
export function applicationAnswers(
  responses: Record<string, unknown>,
  details: ApplicantDetails,
): Record<string, unknown> {
  return {
    ...responses,
    shirt_size: details.shirt_size,
    food_intolerances: details.food_intolerances.map(String),
    food_intolerance_notes: details.food_intolerance_notes,
  };
}

const MIME_TYPES: Record<string, string> = {
  gif: "image/gif",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  pdf: "application/pdf",
  png: "image/png",
  webp: "image/webp",
};

/** H12: an uploaded answer is its storage key, which only the owner and reviewers can open. */
export function applicationFiles(
  template: TemplateField[],
  responses: Record<string, unknown>,
): ProjectFile[] {
  return template.flatMap((field) => {
    const key = responses[field.key];
    if (field.kind !== "file" || typeof key !== "string" || !key.startsWith("uploads/")) return [];
    const fileName = key.slice(key.lastIndexOf("/") + 1);
    const extension = fileName.slice(fileName.lastIndexOf(".") + 1).toLowerCase();
    return [
      {
        objectKey: key,
        url: `/api/files/download?key=${encodeURIComponent(key)}`,
        fileName,
        mimeType: MIME_TYPES[extension] ?? "application/octet-stream",
      },
    ];
  });
}

export const applicationDate = (value: string, language: string) =>
  formatEventTime(value, language, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

/** The mean of the reviews to one decimal, or null while nobody has scored it. */
export function reviewScore(average: number | string | null): string | null {
  const score = average === null ? Number.NaN : Number(average);
  return Number.isFinite(score) ? score.toFixed(1) : null;
}

/** H14, H15: the web also sends a draft back for changes, which has options of its own to ask. */
export type PhoneDecision = Exclude<ApplicationDecision, "toggleResubmit" | "returnToDraft">;

const DECISION_REQUESTS: Record<PhoneDecision, { path: string; body?: object }> = {
  accept: { path: "decide", body: { decision: "accepted" } },
  reject: { path: "decide", body: { decision: "rejected" } },
  rejectResubmit: { path: "decide", body: { decision: "rejected", return_to_draft: true } },
  waitlist: { path: "waitlist", body: {} },
  send: { path: "send-decision" },
  review: { path: "revert-decision", body: { decision: "review" } },
  resend: { path: "resend-decision" },
  reaccept: { path: "re-accept" },
  confirmOverride: { path: "confirm" },
  revoke: { path: "revoke-spot" },
  declineOverride: { path: "decline" },
};

export const isPhoneDecision = (decision: ApplicationDecision): decision is PhoneDecision =>
  decision in DECISION_REQUESTS;

export async function decideApplication(responseId: number, decision: PhoneDecision) {
  const { path, body } = DECISION_REQUESTS[decision];
  await apiFetch(`/api/responses/${responseId}/${path}`, { method: "POST", ...jsonBody(body) });
}

/** `editSessionId` makes one entry in the audit trail of all the saves of a visit (H53). */
export const saveMyReview = (
  responseId: number,
  { score, notes }: MyReview,
  editSessionId: string,
) =>
  apiFetch(`/api/responses/${responseId}/my-review`, {
    method: "PUT",
    ...jsonBody({ score, notes, edit_session_id: editSessionId }),
  });

export const useApplicationsRead = <T>(path: string) =>
  useFocusedRead(useCallback(() => apiFetch<T>(path), [path]));
